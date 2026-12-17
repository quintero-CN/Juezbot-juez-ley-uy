// ¿Cómo marca IMPO los artículos en el HTML? Miro el crudo, sin regex.
// Uso: node scripts/ver-formato-articulos.mjs
const BASE = 'https://www.impo.com.uy';

const res = await fetch(BASE + '/bases/codigo-penal/9155-1933', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0' },
});
const buf = Buffer.from(await res.arrayBuffer());
const txt = buf.toString('latin1'); // IMPO sirve ISO-8859-1

console.log('bytes:', txt.length);

// Buscar la palabra "artículo" en cualquier forma
const ocurrencias = [...txt.matchAll(/art[ií]culo/gi)];
console.log('ocurrencias de "articulo":', ocurrencias.length);

if (ocurrencias.length) {
    const i = ocurrencias[0].index;
    console.log('\n--- CONTEXTO HTML ALREDEDOR DEL PRIMER "ARTICULO" ---');
    console.log(txt.slice(Math.max(0, i - 400), i + 600));
}

// ¿Hay etiquetas con clase "articulo"?
const clases = [...new Set([...txt.matchAll(/class=["']([^"']*art[^"']*)["']/gi)].map(m => m[1]))];
console.log('\n--- CLASES CON "art" (' + clases.length + ') ---');
clases.slice(0, 15).forEach(c => console.log('  ' + c));

// ¿Hay <p> con numeración?
const ps = [...txt.matchAll(/<p[^>]*>\s*(\d{1,4})\s*[.\-–]/gi)].slice(0, 5);
console.log('\n--- <p> con número (' + ps.length + ' primeros) ---');
ps.forEach(p => console.log('  ' + p[0].slice(0, 120)));
