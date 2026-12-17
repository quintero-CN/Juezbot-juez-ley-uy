// construir-indice-busqueda.mjs — precalcula el índice invertido para el navegador.
//
// Problema: leyes/indice.json pesa ~17 MB y el navegador tarda ~3,7 s en
// parsearlo y tokenizar 40.000 documentos, congelando la interfaz.
//
// Solución en DOS archivos:
//   leyes/busqueda.json  -> índice invertido + metadatos (SIN texto). ~8 MB.
//                           Con esto el navegador busca en milisegundos.
//   leyes/textos.json    -> { "<id>": "texto del artículo" }. ~15 MB, se carga
//                           en segundo plano y sólo se consulta al mostrar.
//
// Uso: node scripts/construir-indice-busqueda.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..');
const DIR_LEYES = path.join(RAIZ, 'leyes');
const ENTRADA = path.join(DIR_LEYES, 'indice.json');
const SAL_BUSQUEDA = path.join(DIR_LEYES, 'busqueda.json');
const SAL_TEXTOS = path.join(DIR_LEYES, 'textos.json');

const STOPWORDS = new Set([
    'de', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'o', 'u',
    'que', 'en', 'con', 'por', 'para', 'del', 'al', 'se', 'su', 'sus', 'es', 'son',
    'como', 'lo', 'le', 'les', 'mas', 'pero', 'si', 'no', 'ya', 'este', 'esta',
    'estos', 'estas', 'ese', 'esa', 'a', 'ante', 'bajo', 'cabe', 'contra', 'desde',
    'durante', 'entre', 'hacia', 'hasta', 'mediante', 'segun', 'sin', 'sobre', 'tras',
    'ser', 'fue', 'han', 'hay', 'tiene', 'todo', 'toda', 'todos', 'todas'
]);

function normalizar(texto) {
    return String(texto)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9ñ\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 2 && !STOPWORDS.has(t));
}

if (!fs.existsSync(ENTRADA)) {
    console.error('Falta leyes/indice.json. Ejecuta: node scripts/reindexar-todo.mjs');
    process.exit(1);
}

console.log('Leyendo índice…');
const crudo = fs.readFileSync(ENTRADA, 'utf8');

// Aviso de índice viejo: si indice.json es más antiguo que el .txt más nuevo,
// faltan leyes recién agregadas. Antes esto pasaba en silencio y la búsqueda
// respondía con datos viejos como si fueran actuales.
try {
    const mIndice = fs.statSync(ENTRADA).mtimeMs;
    const recientes = fs.readdirSync(DIR_LEYES)
        .filter((f) => f.toLowerCase().endsWith('.txt'))
        .map((f) => fs.statSync(path.join(DIR_LEYES, f)).mtimeMs);
    const masNuevo = recientes.length ? Math.max(...recientes) : 0;
    if (masNuevo > mIndice) {
        const horas = ((masNuevo - mIndice) / 3600000).toFixed(1);
        console.warn('AVISO: hay leyes más nuevas que el índice (' + horas + ' h).');
        console.warn('       Ejecutá «npm run leyes:reindexar» para incluirlas.');
    }
} catch (e) {
    // best-effort
}

const docs = [];
const longitudes = [];
const textos = Object.create(null);
const invertido = new Map();

// Cada entrada tiene la forma {"ley":"...","titulo":"...","articulo":N,"texto":"..."}
const reEntrada = /\{"ley":"((?:[^"\\]|\\.)*)","titulo":"((?:[^"\\]|\\.)*)","articulo":(null|\d+),"texto":"((?:[^"\\]|\\.)*)"\}/g;

function desescapar(s) {
    return s
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
}

let m;
let i = 0;
let sumaLon = 0;

while ((m = reEntrada.exec(crudo)) !== null) {
    const ley = desescapar(m[1]);
    const titulo = desescapar(m[2]);
    const articulo = m[3] === 'null' ? null : Number(m[3]);
    const texto = desescapar(m[4]);

    const tokens = normalizar(texto);
    longitudes.push(tokens.length);
    sumaLon += tokens.length;

    // Frecuencia de cada término DENTRO de este documento, como pares [id, n].
    // Guardarlo como objeto {palabra: n} repetía la palabra en cada documento y
    // el JSON se iba a 43 MB. Con ids numéricos el archivo baja a la mitad.
    const conteo = new Map();
    for (const t of tokens) conteo.set(t, (conteo.get(t) || 0) + 1);

    // Documento ligero: sin texto. El texto va aparte, indexado por posición.
    docs.push({ l: ley, t: titulo, a: articulo, f: conteo });
    textos[i] = texto;

    const vistos = new Set(tokens);
    for (const t of vistos) {
        let lista = invertido.get(t);
        if (!lista) { lista = []; invertido.set(t, lista); }
        lista.push(i);
    }
    i++;
}

if (!docs.length) {
    console.error('No se pudo extraer ninguna entrada de indice.json.');
    process.exit(1);
}

console.log('Documentos:', docs.length);

// Diccionario término -> id numérico. Las frecuencias se guardan por id, no por
// palabra: repetir la palabra en cada documento multiplicaba el tamaño.
const vocabulario = Object.create(null);
const idDeTermino = new Map();
let siguienteId = 0;
for (const t of invertido.keys()) {
    idDeTermino.set(t, siguienteId);
    vocabulario[siguienteId] = t;
    siguienteId++;
}

const terminos = Object.create(null);
for (const [t, lista] of invertido) terminos[t] = lista;

// Frecuencias compactas: por documento, lista plana [idTermino, cuenta, idTermino, cuenta...]
const frecuencias = docs.map((d) => {
    const plano = [];
    for (const [t, n] of d.f) {
        const id = idDeTermino.get(t);
        if (id !== undefined) plano.push(id, n);
    }
    return plano;
});

const docsLigeros = docs.map((d) => ({ l: d.l, t: d.t, a: d.a }));

// Mapa inverso término -> id, para que el worker resuelva la frecuencia de un
// término sin recorrer el vocabulario entero en cada consulta.
const idDeTerminoObj = Object.create(null);
for (const [t, id] of idDeTermino) idDeTerminoObj[t] = id;

const busqueda = {
    generado: new Date().toISOString(),
    totalDocs: docs.length,
    longitudMedia: sumaLon / docs.length || 1,
    vocabulario,
    idDeTermino: idDeTerminoObj,
    terminos,
    longitudes,
    frecuencias,
    docs: docsLigeros
};

const jsonBusqueda = JSON.stringify(busqueda);
fs.writeFileSync(SAL_BUSQUEDA, jsonBusqueda, 'utf8');

const jsonTextos = JSON.stringify(textos);
fs.writeFileSync(SAL_TEXTOS, jsonTextos, 'utf8');

const mbB = (Buffer.byteLength(jsonBusqueda) / 1024 / 1024).toFixed(2);
const mbT = (Buffer.byteLength(jsonTextos) / 1024 / 1024).toFixed(2);

console.log('\n=== INDICES GENERADOS ===');
console.log('busqueda.json :', mbB, 'MB  (', docs.length, 'docs,', Object.keys(terminos).length, 'terminos )');
console.log('textos.json   :', mbT, 'MB  (', Object.keys(textos).length, 'textos )');
console.log('Long. media   :', busqueda.longitudMedia.toFixed(1), 'tokens');
