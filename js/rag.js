/**
 * rag.js — Recuperación de artículos desde el índice local de IMPO.
 *
 * El índice completo son ~82.000 fragmentos y pesa ~32 MB: parsearlo en el
 * hilo principal congela la interfaz varios segundos. Por eso la búsqueda vive
 * en un Web Worker (js/rag-worker.js) y aquí sólo queda el puente.
 *
 * Si el navegador no soporta workers (o el worker falla), se cae al modo
 * directo: carga el índice en el hilo principal. Más lento, pero funciona.
 *
 * Archivos que consume:
 *   leyes/busqueda.json  índice invertido + frecuencias + metadatos
 *   leyes/textos.json    textos de los artículos, cargados aparte
 */

import { baseServidor } from './servidor.js';

let worker = null;
let workerListo = false;
let workerFalló = false;
let pendientes = new Map();
let siguienteId = 1;

// Modo directo (reserva sin worker)
let indiceDirecto = null;
let textosDirecto = null;
let estadoDirecto = 'sin-cargar';

const STOPWORDS = new Set([
    'de', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'o', 'u',
    'que', 'en', 'con', 'por', 'para', 'del', 'al', 'se', 'su', 'sus', 'es', 'son',
    'como', 'lo', 'le', 'les', 'mas', 'pero', 'si', 'no', 'ya', 'este', 'esta',
    'estos', 'estas', 'ese', 'esa', 'a', 'ante', 'bajo', 'cabe', 'contra', 'desde',
    'durante', 'entre', 'hacia', 'hasta', 'mediante', 'segun', 'sin', 'sobre', 'tras',
    'ser', 'fue', 'han', 'hay', 'tiene', 'todo', 'toda', 'todos', 'todas'
]);

const MAX_EVALUAR = 4000;

function normalizar(texto) {
    return String(texto)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9ñ\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 2 && !STOPWORDS.has(t));
}

/** Arranca el worker una sola vez. Devuelve true si quedó operativo. */
function arrancarWorker() {
    if (workerListo) return true;
    if (workerFalló) return false;
    if (worker) return false;

    if (typeof Worker === 'undefined') {
        workerFalló = true;
        return false;
    }

    try {
        worker = new Worker('js/rag-worker.js');

        worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.tipo === 'listo') {
                workerListo = true;
                return;
            }
            if (msg.tipo === 'error') {
                console.warn('RAG worker:', msg.mensaje);
                return;
            }
            if (msg.tipo === 'resultado') {
                const resolver = pendientes.get(msg.id);
                if (resolver) {
                    pendientes.delete(msg.id);
                    resolver(msg.hallados || []);
                }
            }
        };

        worker.onerror = () => {
            workerFalló = true;
            workerListo = false;
            for (const [, resolver] of pendientes) resolver([]);
            pendientes.clear();
        };

        worker.postMessage({ tipo: 'cargar' });
        return true;
    } catch {
        workerFalló = true;
        return false;
    }
}

/** Búsqueda por el worker. Devuelve null si no está disponible. */
function buscarEnWorker(consulta, k) {
    if (!arrancarWorker()) return null;
    if (!workerListo) return null;

    const id = siguienteId++;
    return new Promise((resolver) => {
        pendientes.set(id, resolver);
        worker.postMessage({ tipo: 'buscar', id, consulta, k });
        setTimeout(() => {
            if (pendientes.has(id)) {
                pendientes.delete(id);
                resolver([]);
            }
        }, 15000);
    });
}

/** Carga el índice en el hilo principal (modo reserva). */
async function cargarDirecto() {
    if (estadoDirecto === 'listo') return indiceDirecto;
    if (estadoDirecto === 'cargando') {
        for (let i = 0; i < 200 && estadoDirecto === 'cargando'; i++) {
            await new Promise((r) => setTimeout(r, 100));
        }
        return indiceDirecto;
    }

    estadoDirecto = 'cargando';
    try {
        let res = await fetch('leyes/busqueda.json', { cache: 'no-store' });
        if (!res.ok) {
            // Reserva: reindexar-todo.mjs deja indice.json aunque no se haya
            // podido construir el invertido. Se invierte aquí, una sola vez.
            res = await fetch('leyes/indice.json', { cache: 'no-store' });
            if (!res.ok) { estadoDirecto = 'ausente'; return null; }
            indiceDirecto = invertirEnHilo(await res.json());
            estadoDirecto = 'listo';
            return indiceDirecto;
        }
        indiceDirecto = await res.json();
        estadoDirecto = 'listo';

        fetch('leyes/textos.json', { cache: 'no-store' })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => { textosDirecto = d || null; })
            .catch(() => { textosDirecto = null; });

        return indiceDirecto;
    } catch {
        estadoDirecto = 'error';
        return null;
    }
}

/** Invierte leyes/indice.json al esquema del buscador (reserva sin worker). */
function invertirEnHilo(crudo) {
    const entradas = (crudo && crudo.entradas) || [];
    const docs = [];
    const textosArr = {};
    const invertido = new Map();
    const longitudes = [];
    let sumaLon = 0;

    entradas.forEach((e, i) => {
        const tokens = normalizar(e.texto || '');
        longitudes.push(tokens.length);
        sumaLon += tokens.length;
        docs.push({ l: e.ley, t: e.titulo, a: e.articulo ?? null });
        textosArr[i] = e.texto || '';
        for (const t of new Set(tokens)) {
            let lista = invertido.get(t);
            if (!lista) { lista = []; invertido.set(t, lista); }
            lista.push(i);
        }
    });

    const terminos = Object.create(null);
    for (const [t, lista] of invertido) terminos[t] = lista;
    textosDirecto = textosArr;

    return {
        totalDocs: docs.length,
        longitudMedia: sumaLon / docs.length || 1,
        terminos,
        longitudes,
        frecuencias: null,
        docs
    };
}

/** Carga los textos en segundo plano (compatibilidad con llamadas previas). */
export function cargarTextos() {
    if (textosDirecto) return;
    fetch('leyes/textos.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { textosDirecto = d || null; })
        .catch(() => { textosDirecto = null; });
}

/** Búsqueda directa en el hilo principal (reserva). */
async function buscarDirecto(consulta, k) {
    const idx = await cargarDirecto();
    if (!idx) return [];

    const terminos = normalizar(consulta);
    if (!terminos.length) return [];

    const k1 = 1.5;
    const b = 0.75;
    const N = idx.totalDocs;

    const candidatos = new Set();
    for (const t of terminos) {
        const lista = idx.terminos[t];
        if (!lista) continue;
        for (const i of lista) {
            candidatos.add(i);
            if (candidatos.size >= MAX_EVALUAR) break;
        }
        if (candidatos.size >= MAX_EVALUAR) break;
    }
    if (!candidatos.size) return [];

    const puntajes = [];
    for (const i of candidatos) {
        const plano = idx.frecuencias ? idx.frecuencias[i] : null;
        let score = 0;

        for (const termino of terminos) {
            const lista = idx.terminos[termino];
            if (!lista) continue;

            let f = 1;
            if (plano) {
                f = 0;
                const idBuscado = idx.idDeTermino ? idx.idDeTermino[termino] : undefined;
                if (idBuscado !== undefined) {
                    for (let p = 0; p < plano.length; p += 2) {
                        if (plano[p] === idBuscado) { f = plano[p + 1]; break; }
                    }
                }
                if (!f) continue;
            }

            const n = lista.length;
            const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
            const lon = idx.longitudes[i] || 1;
            const denom = f + k1 * (1 - b + b * (lon / idx.longitudMedia));
            score += idf * ((f * (k1 + 1)) / denom);
        }

        if (score > 0) puntajes.push({ i, score });
    }

    puntajes.sort((a, b2) => b2.score - a.score);

    return puntajes.slice(0, k).map(({ i, score }) => {
        const doc = idx.docs[i];
        const texto = textosDirecto && typeof textosDirecto[i] === 'string' ? textosDirecto[i] : '';
        return normalizarHallado({
            ley: doc.l,
            titulo: doc.t,
            articulo: doc.a,
            texto,
            puntaje: Math.round(score * 100) / 100
        });
    });
}

/**
 * Une los dos esquemas de índice que existen en disco:
 *   busqueda.json → {ley, titulo, articulo, texto}
 *   indice.json   → {ley, titulo, articulo, texto}   (idéntico, sin invertido)
 * Si un índice viejo trae otros nombres de campo, aquí se normalizan, para que
 * el motor extractivo nunca reciba undefined y responda "(texto no disponible)".
 */
function normalizarHallado(h) {
    if (!h) return h;
    return {
        ley: h.ley || h.titulo || 'Norma',
        titulo: h.titulo || h.ley || 'Norma',
        articulo: h.articulo ?? h.art ?? h.numero ?? '',
        texto: h.texto || h.text || '',
        puntaje: h.puntaje ?? h.score ?? 0
    };
}

/**
 * Búsqueda en el servidor local (la vía normal). Devuelve null si no hay
 * servidor; [] si el servidor respondió que no hay coincidencias.
 */
async function buscarEnServidor(consulta, k) {
    try {
        const control = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const reloj = control ? setTimeout(() => control.abort(), 8000) : null;
        const base = await baseServidor();
        if (base === null) return null;
        const res = await fetch(base + '/api/buscar?q=' + encodeURIComponent(consulta) + '&limite=' + encodeURIComponent(k), {
            cache: 'no-store',
            signal: control ? control.signal : undefined
        });
        if (reloj) clearTimeout(reloj);
        const tipo = res.headers.get('content-type') || '';
        if (!res.ok || !tipo.includes('json')) return null;
        const data = await res.json();
        if (data && data.error) return null;
        if (!Array.isArray(data.resultados)) return null;
        modoActual = 'servidor';
        return data.resultados.map(normalizarHallado);
    } catch (e) {
        return null;
    }
}

let modoActual = 'iniciando';

/** Carga el índice. Con worker es instantáneo; sin él, bloquea. */
export async function cargarIndice() {
    try {
        const base = await baseServidor();
        if (base !== null) {
            const res = await fetch(base + '/api/salud', { cache: 'no-store' });
            const tipo = res.headers.get('content-type') || '';
            if (res.ok && tipo.includes('json')) {
                const d = await res.json();
                if (d && (d.estado === 'ok' || d.estado === 'cargando')) {
                    modoActual = 'servidor';
                    return { modo: 'servidor', ...d };
                }
            }
        }
    } catch (e) {
        // sin servidor: se usa el índice del navegador
    }

    if (arrancarWorker()) {
        for (let i = 0; i < 300 && !workerListo && !workerFalló; i++) {
            await new Promise((r) => setTimeout(r, 100));
        }
        if (workerListo) return { modo: 'worker' };
    }
    return cargarDirecto();
}

export function estadoRag() {
    return {
        modo: modoActual === 'servidor' ? 'servidor' : workerListo ? 'worker' : (workerFalló ? 'directo' : 'iniciando'),
        listo: modoActual === 'servidor' || workerListo || estadoDirecto === 'listo'
    };
}

export function resumenIndice() {
    if (indiceDirecto) {
        return { fragmentos: indiceDirecto.totalDocs, textosListos: !!textosDirecto };
    }
    return workerListo ? { fragmentos: null, textosListos: true } : null;
}

/**
 * Busca los fragmentos más relevantes para una consulta.
 * @param {string} consulta
 * @param {number} k cuántos fragmentos devolver
 * @returns {Promise<Array>}
 */
export async function buscar(consulta, k = 5) {
    const porServidor = await buscarEnServidor(consulta, k);
    if (porServidor !== null) return porServidor;

    const porWorker = buscarEnWorker(consulta, k);
    if (porWorker) {
        const hallados = await porWorker;
        return hallados || [];
    }
    return buscarDirecto(consulta, k);
}

/**
 * Arma el bloque de contexto legal para inyectar en el prompt.
 */
export async function contextoLegal(consulta, k = 5) {
    const hallados = await buscar(consulta, k);
    if (!hallados.length) return { texto: '', fuentes: [] };

    // Si los textos aún no llegaron, espera breve (máx. 3 s).
    if (hallados.every((h) => !h.texto)) {
        for (let i = 0; i < 30; i++) {
            await new Promise((r) => setTimeout(r, 100));
            const reintento = await buscar(consulta, k);
            if (reintento.some((h) => h.texto)) {
                hallados.length = 0;
                hallados.push(...reintento);
                break;
            }
        }
    }

    const bloques = hallados.map((h, i) => {
        const ref = h.articulo ? `Art. ${h.articulo}` : 'fragmento';
        return `[${i + 1}] ${h.titulo} — ${ref}\n${h.texto || '(texto no disponible todavía)'}`;
    });

    return {
        texto: bloques.join('\n\n'),
        hallados,
        fuentes: hallados.map((h) => ({
            titulo: h.titulo,
            articulo: h.articulo,
            puntaje: h.puntaje
        }))
    };
}
