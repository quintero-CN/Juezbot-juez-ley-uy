/**
 * rag-worker.js — búsqueda BM25 fuera del hilo principal.
 *
 * El índice pesa ~31 MB y parsearlo bloquea la interfaz ~4,4 s. Aquí se hace
 * en un Web Worker: la página sigue respondiendo mientras carga, y cuando
 * termina avisa con {tipo:'listo'}.
 *
 * Mensajes que recibe:
 *   { tipo:'cargar' }                    -> carga el índice y responde 'listo'
 *   { tipo:'buscar', id, consulta, k }   -> responde { tipo:'resultado', id, hallados }
 *
 * Mensajes que envía:
 *   { tipo:'listo', totalDocs }
 *   { tipo:'error', mensaje }
 *   { tipo:'resultado', id, hallados }
 */

const STOPWORDS = new Set([
    'de', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'o', 'u',
    'que', 'en', 'con', 'por', 'para', 'del', 'al', 'se', 'su', 'sus', 'es', 'son',
    'como', 'lo', 'le', 'les', 'mas', 'pero', 'si', 'no', 'ya', 'este', 'esta',
    'estos', 'estas', 'ese', 'esa', 'a', 'ante', 'bajo', 'cabe', 'contra', 'desde',
    'durante', 'entre', 'hacia', 'hasta', 'mediante', 'segun', 'sin', 'sobre', 'tras',
    'ser', 'fue', 'han', 'hay', 'tiene', 'todo', 'toda', 'todos', 'todas'
]);

const MAX_EVALUAR = 4000;

let indice = null;
let textos = null;

function normalizar(texto) {
    return String(texto)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9ñ\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 2 && !STOPWORDS.has(t));
}

/** Convierte leyes/indice.json en el esquema que espera el buscador (reserva). */
function invertirDesdeIndice(crudo) {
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

    textos = textosArr;
    return {
        totalDocs: docs.length,
        longitudMedia: sumaLon / docs.length || 1,
        terminos,
        longitudes,
        frecuencias: null,   // sin frecuencias: el puntaje usa f=1
        docs
    };
}

async function cargarIndice() {
    let res = await fetch('leyes/busqueda.json', { cache: 'no-store' });
    if (!res.ok) {
        // Red de seguridad: si falta busqueda.json pero existe indice.json
        // (lo deja reindexar-todo.mjs), se construye el invertido en memoria.
        res = await fetch('leyes/indice.json', { cache: 'no-store' });
        if (!res.ok) throw new Error('sin indice de busqueda');
        indice = invertirDesdeIndice(await res.json());
        return indice;
    }
    indice = await res.json();
    if (!indice || !Array.isArray(indice.docs)) throw new Error('indice invalido');

    // Valla: el índice viejo guardaba `terminos` con claves numéricas (id del
    // término). El buscador pide `terminos[palabra]`; con el índice viejo
    // devolvía 0 resultados en silencio. Mejor avisar que mentir.
    const claves = Object.keys(indice.terminos || {});
    if (claves.length && claves.slice(0, 50).every((k) => /^\d+$/.test(k))) {
        throw new Error('Índice viejo (términos numéricos). Ejecutá: npm run indices');
    }

    // Los textos van aparte y no bloquean: si fallan, se busca igual.
    fetch('leyes/textos.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { textos = d || null; })
        .catch(() => { textos = null; });

    return indice;
}

function buscar(consulta, k) {
    if (!indice) return [];
    const terminos = normalizar(consulta);
    if (!terminos.length) return [];

    const k1 = 1.5;
    const b = 0.75;
    const N = indice.totalDocs;

    const candidatos = new Set();
    for (const t of terminos) {
        const lista = indice.terminos[t];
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
        const plano = indice.frecuencias ? indice.frecuencias[i] : null;
        let score = 0;

        for (const termino of terminos) {
            const lista = indice.terminos[termino];
            if (!lista) continue;

            let f = 1;
            if (plano) {
                // Las frecuencias vienen como [idTermino, cuenta, ...].
                // El id se resuelve por el vocabulario inverso.
                f = 0;
                const idBuscado = indice.idDeTermino ? indice.idDeTermino[termino] : undefined;
                if (idBuscado !== undefined) {
                    for (let p = 0; p < plano.length; p += 2) {
                        if (plano[p] === idBuscado) { f = plano[p + 1]; break; }
                    }
                }
                if (!f) continue;
            }

            const n = lista.length;
            const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
            const lon = indice.longitudes[i] || 1;
            const denom = f + k1 * (1 - b + b * (lon / indice.longitudMedia));
            score += idf * ((f * (k1 + 1)) / denom);
        }

        if (score > 0) puntajes.push({ i, score });
    }

    puntajes.sort((a, b2) => b2.score - a.score);

    return puntajes.slice(0, k).map(({ i, score }) => {
        const doc = indice.docs[i];
        const texto = textos && typeof textos[i] === 'string' ? textos[i] : '';
        return {
            ley: doc.l,
            titulo: doc.t,
            articulo: doc.a,
            texto,
            puntaje: Math.round(score * 100) / 100
        };
    });
}

self.onmessage = async (ev) => {
    const msg = ev.data || {};
    try {
        if (msg.tipo === 'cargar') {
            const idx = await cargarIndice();
            self.postMessage({ tipo: 'listo', totalDocs: idx.totalDocs });
            return;
        }
        if (msg.tipo === 'buscar') {
            if (!indice) await cargarIndice();
            const hallados = buscar(msg.consulta || '', msg.k || 5);
            self.postMessage({ tipo: 'resultado', id: msg.id, hallados });
            return;
        }
    } catch (e) {
        self.postMessage({ tipo: 'error', mensaje: e.message });
    }
};
