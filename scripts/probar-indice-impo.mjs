// Diagnóstico: ¿qué ofrece /bases/ como puerta de entrada?
// Uso: node scripts/probar-indice-impo.mjs --detalle
const BASE = 'https://www.impo.com.uy';

const res = await fetch(BASE + '/bases/');
const html = await res.text();
console.log('status:', res.status, '| bytes:', html.length);

// Todos los enlaces internos, sin filtrar
const enlaces = [...new Set(
    [...html.matchAll(/href=["']([^"'#]+)["']/gi)].map(m => m[1])
)].filter(u => u.includes('impo.com.uy') || u.startsWith('/'));

console.log('\n--- ENLACES INTERNOS (' + enlaces.length + ') ---');
enlaces.slice(0, 60).forEach(e => console.log('  ' + e));

// Buscar selectores, listas o menús de navegación
const selects = [...html.matchAll(/<select[^>]*>([\s\S]{0,2000}?)<\/select>/gi)];
console.log('\n--- SELECTS (' + selects.length + ') ---');
selects.slice(0, 3).forEach(s => console.log('  ' + s[0].replace(/\s+/g, ' ').slice(0, 400)));

// Texto visible de la zona principal
const limpio = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
console.log('\n--- TEXTO (primeros 1500) ---');
console.log(limpio.slice(0, 1500));
