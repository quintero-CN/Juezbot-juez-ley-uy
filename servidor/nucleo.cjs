// nucleo.cjs — Corazón del servidor: sirve la app, busca en el corpus y hace
// de puente con los proveedores de IA.
//
// Lo comparten las dos formas de arrancar:
//   server.js          → desarrollo (node server.js, puerto 4100)
//   exe/servidor.cjs   → el .exe de Windows (mismo código, empaquetado)
//
// Por qué el servidor también busca: el navegador descargaba 44 MB de índice
// para responder una pregunta. Aquí el índice ya está en disco, se carga una
// vez y cada consulta tarda milisegundos. El buscador del navegador queda como
// respaldo para cuando la app se abre sin servidor (por ejemplo, en :3500).

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const proveedores = require('./proveedores.cjs');
const adjuntos = require('./adjuntos.cjs');
const ocr = require('./ocr.cjs');

const STOPWORDS = new Set(
    ('de la el los las un una unos unas y o u que en con por para del al se su sus es son ' +
        'como lo le le les mas pero si no ya este esta estos estas ese esa a ante bajo contra ' +
        'desde durante entre hacia hasta mediante segun sin sobre tras ser fue han hay tiene ' +
        'todo toda todos todas').split(/\s+/)
);

function normalizar(texto) {
    return String(texto)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9ñ\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 2 && !STOPWORDS.has(t));
}

const MAX_CANDIDATOS = 6000;

/** Índice BM25 en memoria, cargado desde leyes/busqueda.json + textos.json. */
function crearBuscador(dirLeyes) {
    let indice = null;
    let textos = null;
    let cargando = null;
    let error = null;
    let msCarga = 0;

    function cargar() {
        if (indice) return Promise.resolve(indice);
        if (cargando) return cargando;
        cargando = new Promise((resolve, reject) => {
            const t0 = Date.now();
            try {
                const rutaIdx = path.join(dirLeyes, 'busqueda.json');
                if (!fs.existsSync(rutaIdx)) {
                    throw new Error('Falta leyes/busqueda.json. Ejecutá: npm run indices');
                }
                const crudo = JSON.parse(fs.readFileSync(rutaIdx, 'utf8'));
                if (!crudo || !Array.isArray(crudo.docs) || !crudo.terminos) {
                    throw new Error('leyes/busqueda.json no tiene el formato esperado. Ejecutá: npm run indices');
                }
                // Formato nuevo (esquema 2): `terminos` va por PALABRA y hay
                // vocabulario + idDeTermino + frecuencias. El formato viejo
                // guardaba `terminos` con claves de ID: la búsqueda devolvía
                // cero resultados en silencio, así que se rechaza aquí.
                const nuevo = crudo.esquema === 2 || (crudo.vocabulario && crudo.idDeTermino && crudo.frecuencias);
                if (!nuevo) {
                    const muestra = Object.keys(crudo.terminos).slice(0, 50);
                    if (muestra.length && muestra.every((k) => /^\d+$/.test(k))) {
                        throw new Error('Índice viejo (términos numéricos). Ejecutá: npm run indices');
                    }
                }
                indice = crudo;
                const claves = new Set();
                for (const d of indice.docs) if (d && d.l) claves.add(d.l);
                indice.totalLeyes = claves.size;
                // Títulos normalizados: sirven para que «hurto» devuelva el
                // artículo del Código Penal antes que una mención de pasada.
                indice.titulosNorm = indice.docs.map((d) => new Set(d && d.t ? normalizar(d.t) : []));
                msCarga = Date.now() - t0;
                error = null;

                const rutaTxt = path.join(dirLeyes, 'textos.json');
                if (fs.existsSync(rutaTxt)) {
                    try {
                        textos = JSON.parse(fs.readFileSync(rutaTxt, 'utf8'));
                    } catch (e) {
                        textos = null;
                    }
                }
                resolve(indice);
            } catch (e) {
                error = e;
                cargando = null;
                reject(e);
            }
        });
        return cargando;
    }

    function textoDe(i) {
        if (textos && typeof textos[i] === 'string') return textos[i];
        if (textos && textos[String(i)] !== undefined) return String(textos[String(i)]);
        return '';
    }

    function buscar(consulta, limite) {
        if (!indice) throw new Error('El índice todavía no está cargado.');
        const terminosConsulta = normalizar(consulta);
        if (!terminosConsulta.length) return [];

        const candidatos = new Set();
        for (const t of terminosConsulta) {
            const lista = indice.terminos[t];
            if (!lista) continue;
            for (const i of lista) {
                candidatos.add(i);
                if (candidatos.size >= MAX_CANDIDATOS) break;
            }
            if (candidatos.size >= MAX_CANDIDATOS) break;
        }
        if (!candidatos.size) return [];

        const N = indice.totalDocs;
        const largoMedio = indice.longitudMedia || 1;
        const k1 = 1.5;
        const b = 0.75;
        const idDeTermino = indice.idDeTermino || {};
        const puntajes = [];

        for (const i of candidatos) {
            const plano = indice.frecuencias ? indice.frecuencias[i] : null;
            let score = 0;
            let aciertos = 0;
            const tf = plano ? new Map() : null;
            if (plano) {
                for (let p = 0; p < plano.length; p += 2) tf.set(plano[p], plano[p + 1]);
            }

            for (const t of terminosConsulta) {
                const lista = indice.terminos[t];
                if (!lista) continue;
                let f = 1;
                if (tf) {
                    const id = idDeTermino[t];
                    f = id === undefined ? 0 : (tf.get(id) || 0);
                    if (!f) continue;
                }
                aciertos++;
                const n = lista.length;
                const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
                const lon = Math.max(indice.longitudes[i] || 1, 40);
                const denom = f + k1 * (1 - b + b * (lon / largoMedio));
                score += idf * ((f * (k1 + 1)) / denom);
            }

            if (score > 0) {
                // Empuje por título y por encabezado del artículo: la norma que
                // se llama como la consulta gana a una mención incidental.
                const titulo = indice.titulosNorm ? indice.titulosNorm[i] : null;
                const crudo = textoDe(i) || '';
                const cabeza = crudo.slice(0, 200).toLowerCase();
                for (const t of terminosConsulta) {
                    if (titulo && titulo.has(t)) score += 1.2;
                    if (cabeza.includes(t)) score += 0.6;
                }
                // El paréntesis del encabezado es el nombre del artículo:
                // «Artículo 340 (Hurto)» debe ganar a «(Hurto de energía eléctrica)».
                const parentesis = (crudo.slice(0, 120).match(/\(([^)]{1,70})\)/) || [])[1] || '';
                const parNorm = normalizar(parentesis).join(' ');
                const qn = terminosConsulta.join(' ');
                if (parNorm) {
                    if (parNorm === qn) score += 6;
                    else if (parNorm.startsWith(qn + ' ')) score += 3;
                    else if (parNorm.includes(qn)) score += 1;
                }
                puntajes.push({ i, score, aciertos });
            }
        }

        puntajes.sort((a, c) => c.aciertos - a.aciertos || c.score - a.score);

        // Dos archivos pueden contener la misma norma (ley-19978-2021 y
        // leyes-19978-2021). Se muestra una vez, la de mejor puntaje.
        const vistos = new Set();
        const salida = [];
        for (const p of puntajes) {
            const d = indice.docs[p.i] || {};
            const texto = textoDe(p.i);
            const clave = (d.t || '') + '|' + (d.a === null || d.a === undefined ? '' : d.a) + '|' + normalizar(texto).slice(0, 10).join(' ');
            if (vistos.has(clave)) continue;
            vistos.add(clave);
            salida.push({
                ley: d.l || '',
                titulo: d.t || d.l || 'Norma',
                articulo: d.a === null || d.a === undefined ? '' : d.a,
                texto,
                puntaje: Math.round(p.score * 100) / 100
            });
            if (salida.length >= limite) break;
        }
        return salida;
    }

    return {
        cargar,
        buscar,
        estado() {
            return {
                cargado: !!indice,
                error: error ? error.message : null,
                fragmentos: indice ? indice.totalDocs : 0,
                leyes: indice ? indice.totalLeyes || 0 : 0,
                terminos: indice ? Object.keys(indice.terminos).length : 0,
                textos: !!textos,
                msCarga
            };
        }
    };
}

/** Crea la aplicación express completa apuntando a una carpeta con index.html. */
function crearApp(opciones = {}) {
    const raiz = opciones.raiz || path.resolve(__dirname, '..');
    const dirLeyes = path.join(raiz, 'leyes');
    const version = opciones.version || '0.0.0';
    const buscador = crearBuscador(dirLeyes);

    const app = express();
    app.disable('x-powered-by');
    app.use((req, res, next) => {
        // Sólo se permite el uso local: la app escucha en 127.0.0.1.
        res.setHeader('X-Content-Type-Options', 'nosniff');
        next();
    });

    // CORS para orígenes LOCALES en /api: la app abierta desde el
    // previsualizador (http://localhost:3500), desde otro puerto local o como
    // archivo suelto (Origin: null) tiene que poder hablar con este servidor,
    // porque es él quien llama a Z.ai / Anthropic (sus API no permiten CORS).
    // Cualquier otro origen queda sin cabeceras y el navegador lo bloquea.
    app.use('/api', (req, res, next) => {
        const origen = req.headers.origin;
        const esLocal =
            !origen ||
            origen === 'null' ||
            /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(origen);
        if (esLocal) {
            res.setHeader('Access-Control-Allow-Origin', origen || '*');
            res.setHeader('Vary', 'Origin');
            res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
            res.setHeader('Access-Control-Max-Age', '600');
        }
        if (req.method === 'OPTIONS') return res.sendStatus(204);
        next();
    });
    // 16 MB: un adjunto de 8 MB en base64 ocupa ~10,7 MB más el JSON.
    app.use(express.json({ limit: '16mb' }));

    // Arranque: se deja el índice cargando en segundo plano para que la primera
    // pregunta no espere la lectura completa. Un fallo no tumba el servidor:
    // /api/salud lo informa y la búsqueda del navegador sigue disponible.
    buscador.cargar().catch(() => {});

    app.get('/api/salud', (req, res) => {
        const e = buscador.estado();
        res.json({
            estado: e.error ? 'error' : e.cargado ? 'ok' : 'cargando',
            version,
            puerto: opciones.puerto || null,
            fragmentos: e.fragmentos,
            leyes: e.leyes,
            terminos: e.terminos,
            textos: e.textos,
            msCarga: e.msCarga,
            error: e.error,
            proveedores: proveedores.PROVEEDORES.length,
            ocr: ocr.estado()
        });
    });

    // Estado del motor OCR (lectura de imágenes): dice si está listo y, si no, qué falta.
    app.get('/api/ocr/estado', (req, res) => {
        res.json(ocr.estado());
    });

    app.get('/api/buscar', async (req, res) => {
        const q = String(req.query.q || '').trim();
        const limite = Math.min(Math.max(Number(req.query.limite) || 5, 1), 30);
        if (!q) return res.status(400).json({ error: 'Falta el parámetro q' });
        try {
            await buscador.cargar();
            const resultados = buscador.buscar(q, limite);
            res.json({ consulta: q, total: resultados.length, resultados });
        } catch (e) {
            res.status(503).json({ error: e.message });
        }
    });

    app.get('/api/cobertura', (req, res) => {
        const ruta = path.join(dirLeyes, 'cobertura.json');
        if (!fs.existsSync(ruta)) {
            return res.status(404).json({ error: 'Falta leyes/cobertura.json. Ejecutá: npm run indices' });
        }
        res.sendFile(ruta);
    });

    // El catálogo es de sólo lectura, pero se acepta también POST: algunos
    // clientes lo piden así y antes devolvía 404.
    const responderCatalogo = (req, res) => {
        res.json({ proveedores: proveedores.catalogo() });
    };
    app.get('/api/llm/proveedores', responderCatalogo);
    app.post('/api/llm/proveedores', responderCatalogo);

    app.post('/api/llm/modelos', async (req, res) => {
        const b = req.body || {};
        try {
            const r = await proveedores.listarModelos({
                proveedor: String(b.proveedor || ''),
                clave: b.clave,
                baseUrl: b.baseUrl
            });
            res.json(r);
        } catch (e) {
            res.status(400).json({ error: e.message, modelos: [] });
        }
    });

    app.post('/api/llm/chat', async (req, res) => {
        const b = req.body || {};
        const pregunta = String(b.pregunta || '').trim();
        if (!pregunta) return res.status(400).json({ error: 'Falta la pregunta.' });
        try {
            const r = await proveedores.consultar({
                proveedor: String(b.proveedor || ''),
                modelo: b.modelo,
                clave: b.clave,
                baseUrl: b.baseUrl,
                pregunta,
                contexto: b.contexto,
                maxTokens: b.maxTokens
            });
            res.json(r);
        } catch (e) {
            // Nunca se devuelve la clave ni se escribe en disco.
            res.status(400).json({ error: e.message });
        }
    });

    // Extracción de texto de un adjunto: el navegador manda { nombre, base64 }
    // y recibe { nombre, tipo, bytes, caracteres, texto, avisos }. Es el respaldo
    // de js/adjuntos.js cuando el navegador no puede descomprimir, y usa
    // jszip/mammoth del servidor. Nada se escribe en disco.
    app.post('/api/adjunto/extraer', async (req, res) => {
        const b = req.body || {};
        try {
            if (!b.nombre) return res.status(400).json({ error: 'Falta el nombre del archivo.' });
            if (!b.base64) return res.status(400).json({ error: 'Falta el contenido del archivo (base64).' });
            const r = await adjuntos.extraer({ nombre: String(b.nombre), base64: String(b.base64), tipo: b.tipo });
            res.json(r);
        } catch (e) {
            res.status(400).json({ error: e.message || 'No se pudo leer el archivo.' });
        }
    });

    app.use(express.static(raiz, { extensions: ['html'], maxAge: 0, etag: true }));

    app.get('/', (req, res) => {
        res.sendFile(path.join(raiz, 'index.html'));
    });

    return { app, buscador };
}

/** Arranca en 127.0.0.1: si el puerto está ocupado, prueba los siguientes. */
function iniciar(opciones = {}) {
    const { app } = crearApp(opciones);
    const base = Number(opciones.puerto || 4100);
    const maximo = base + 9;

    return new Promise((resolve, reject) => {
        let puerto = base;
        const intento = () => {
            const servidor = app.listen(puerto, '127.0.0.1', () => resolve({ servidor, puerto }));
            servidor.on('error', (e) => {
                if (e.code === 'EADDRINUSE' && puerto < maximo) {
                    puerto++;
                    intento();
                } else {
                    reject(e);
                }
            });
        };
        intento();
    });
}

module.exports = { crearApp, crearBuscador, iniciar, normalizar };
