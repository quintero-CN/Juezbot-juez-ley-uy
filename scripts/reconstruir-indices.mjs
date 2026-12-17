// reconstruir-indices.mjs — Un solo paso que deja los índices coherentes con el buscador.
//
// POR QUÉ EXISTE
// El busqueda.json anterior guardaba `terminos` con CLAVES NUMÉRICAS (id del
// término) mientras el buscador del navegador pedía `terminos[palabra]`. Nunca
// coincidían: toda búsqueda devolvía 0 resultados, aunque el índice tuviera
// 115.002 artículos. Además faltaba leyes/textos.json, así que incluso un
// acierto habría mostrado «(texto no disponible)». Y la pestaña de cobertura
// descargaba indice.json (52 MB) sólo para contar leyes.
//
// QUÉ GENERA (desde leyes/indice.json, la fuente con texto)
//   leyes/busqueda.json   → docs + postings (clave = palabra) + frecuencias
//   leyes/textos.json     → [ "texto del doc 0", "texto del doc 1", ... ]
//   leyes/cobertura.json  → leyes, artículos por ley y totales (ligero)
//
// Uso: node scripts/reconstruir-indices.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..');
const DIR = path.join(RAIZ, 'leyes');
const ENTRADA = path.join(DIR, 'indice.json');

if (!fs.existsSync(ENTRADA)) {
    console.error('Falta leyes/indice.json. Ejecutá primero: npm run leyes:reindexar');
    process.exit(1);
}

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

const t0 = Date.now();
console.log('Leyendo leyes/indice.json…');
const crudo = JSON.parse(fs.readFileSync(ENTRADA, 'utf8'));
const entradas = Array.isArray(crudo.entradas) ? crudo.entradas : [];
if (!entradas.length) {
    console.error('leyes/indice.json no tiene `entradas`.');
    process.exit(1);
}
console.log('  ' + entradas.length + ' fragmentos en ' + (Date.now() - t0) + ' ms');

const docs = new Array(entradas.length);
const textos = new Array(entradas.length);
const longitudes = new Array(entradas.length);
const frecuencias = new Array(entradas.length);
const invertido = new Map();
let sumaLon = 0;

for (let i = 0; i < entradas.length; i++) {
    const e = entradas[i] || {};
    const texto = String(e.texto || '');
    textos[i] = texto;
    docs[i] = { l: e.ley || '', t: e.titulo || e.ley || 'Norma', a: e.articulo ?? null };

    const tokens = normalizar(texto);
    longitudes[i] = tokens.length;
    sumaLon += tokens.length;

    const conteo = new Map();
    for (const t of tokens) conteo.set(t, (conteo.get(t) || 0) + 1);
    frecuencias[i] = conteo;

    for (const t of conteo.keys()) {
        let lista = invertido.get(t);
        if (!lista) { lista = []; invertido.set(t, lista); }
        lista.push(i);
    }

    if ((i + 1) % 20000 === 0) console.log('  tokenizados ' + (i + 1) + '…');
}

console.log('Tokenizado en ' + (Date.now() - t0) + ' ms · ' + invertido.size + ' términos');

// Diccionario término → id, para las frecuencias compactas.
const vocabulario = Object.create(null);
const idDeTermino = Object.create(null);
let siguienteId = 0;
for (const t of invertido.keys()) {
    vocabulario[siguienteId] = t;
    idDeTermino[t] = siguienteId;
    siguienteId++;
}

const terminos = Object.create(null);
for (const [t, lista] of invertido) terminos[t] = lista;

const frecuenciaPlana = frecuencias.map((conteo) => {
    const plano = [];
    for (const [t, n] of conteo) plano.push(idDeTermino[t], n);
    return plano;
});

const busqueda = {
    esquema: 2,
    generado: new Date().toISOString(),
    totalDocs: docs.length,
    longitudMedia: docs.length ? sumaLon / docs.length : 1,
    vocabulario,
    idDeTermino,
    terminos,
    longitudes,
    frecuencias: frecuenciaPlana,
    docs
};

console.log('Escribiendo leyes/busqueda.json…');
fs.writeFileSync(path.join(DIR, 'busqueda.json'), JSON.stringify(busqueda), 'utf8');


console.log('Escribiendo leyes/textos.json…');
fs.writeFileSync(path.join(DIR, 'textos.json'), JSON.stringify(textos), 'utf8');

// Cobertura: lo que la pestaña necesita, sin descargar 52 MB.
const porLey = new Map();
for (let i = 0; i < docs.length; i++) {
    const id = docs[i].l || 'sin-id';
    let fila = porLey.get(id);
    if (!fila) {
        fila = { id, titulo: docs[i].t || id, articulos: 0, conArticulo: 0 };
        porLey.set(id, fila);
    }
    fila.articulos++;
    if (docs[i].a !== null && docs[i].a !== undefined) fila.conArticulo++;
}

const leyes = [...porLey.values()].sort((a, b) => b.articulos - a.articulos || a.titulo.localeCompare(b.titulo));
const cobertura = {
    generado: new Date().toISOString(),
    totalLeyes: leyes.length,
    totalArticulos: docs.length,
    conArticulo: leyes.reduce((n, l) => n + l.conArticulo, 0),
    leyes
};
fs.writeFileSync(path.join(DIR, 'cobertura.json'), JSON.stringify(cobertura), 'utf8');

const mb = (f) => (fs.statSync(path.join(DIR, f)).size / 1048576).toFixed(1) + ' MB';
console.log('\n=== ÍNDICES RECONSTRUIDOS ===');
console.log('busqueda.json  ' + mb('busqueda.json'));
console.log('textos.json    ' + mb('textos.json'));
console.log('cobertura.json ' + mb('cobertura.json'));
console.log('Docs: ' + docs.length + ' · Leyes: ' + leyes.length + ' · Términos: ' + invertido.size);
console.log('Tiempo total: ' + (Date.now() - t0) + ' ms');
