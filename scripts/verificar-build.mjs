// Verificación de build: comprueba que todo lo que la app necesita existe
// y es sintácticamente válido. No transpila nada (el frontend es JS puro),
// pero falla con código != 0 si algo está roto, como un build de verdad.
//
// Uso: npm run build

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');

const errores = [];
const avisos = [];
const ok = [];

function existe(rel) {
    return fs.existsSync(path.join(RAIZ, rel));
}

// 1. Archivos obligatorios del frontend.
const OBLIGATORIOS = [
    'index.html',
    'styles.css',
    'server.js',
    'js/app.js',
    'js/api.js',
    'js/rag.js'
];

for (const rel of OBLIGATORIOS) {
    if (existe(rel)) ok.push(rel);
    else errores.push('Falta archivo obligatorio: ' + rel);
}

// 2. Sintaxis de cada .js del frontend y de cada .mjs de scripts.
function revisarSintaxis(rel) {
    const abs = path.join(RAIZ, rel);
    try {
        execFileSync(process.execPath, ['--check', abs], { stdio: 'pipe' });
        ok.push('sintaxis ' + rel);
    } catch (e) {
        const salida = (e.stderr || e.stdout || '').toString().split('\n').slice(0, 3).join(' ');
        errores.push('Sintaxis inválida en ' + rel + ': ' + salida.trim());
    }
}

function recorrer(dir, base) {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, e.name);
        const rel = path.join(base, e.name).replace(/\\/g, '/');
        if (e.isDirectory()) {
            if (['node_modules', 'dist', '.git'].includes(e.name)) continue;
            recorrer(abs, rel);
        } else if (e.name.endsWith('.js') || e.name.endsWith('.mjs')) {
            revisarSintaxis(rel);
        }
    }
}

recorrer(path.join(RAIZ, 'js'), 'js');
recorrer(path.join(RAIZ, 'scripts'), 'scripts');

// 3. El index.html debe enlazar styles.css y js/app.js.
if (existe('index.html')) {
    const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
    if (!/href=["']styles\.css["']/.test(html)) errores.push('index.html no enlaza styles.css');
    if (!/src=["']js\/app\.js["']/.test(html)) errores.push('index.html no carga js/app.js');
    if (!/type=["']module["']/.test(html)) errores.push('index.html no carga app.js como module');
}

// 4. Dependencias declaradas e instaladas (se leen del texto, sin deserializar).
const textoPkg = fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8');
const bloqueDeps = (textoPkg.match(/"dependencies"\s*:\s*\{([\s\S]*?)\}/) || [])[1] || '';
const deps = Array.from(bloqueDeps.matchAll(/"([^"]+)"\s*:/g)).map(m => m[1]);
for (const d of deps) {
    if (fs.existsSync(path.join(RAIZ, 'node_modules', d))) ok.push('dep ' + d);
    else errores.push('Dependencia no instalada: ' + d + ' (ejecuta npm install)');
}

// 5. Índice de leyes: aviso, no error (se puede regenerar).
const indices = ['leyes/busqueda.json', 'leyes/indice.json'];
const hayIndice = indices.some(existe);
if (hayIndice) {
    const cual = indices.find(existe);
    const mb = (fs.statSync(path.join(RAIZ, cual)).size / 1024 / 1024).toFixed(1);
    ok.push('índice ' + cual + ' (' + mb + ' MB)');
} else {
    avisos.push('Sin índice de leyes. La búsqueda RAG no funcionará hasta ejecutar: npm run leyes:reindexar');
}

// 6. Catálogo de leyes.
if (existe('leyes/catalogo.json')) {
    const kb = (fs.statSync(path.join(RAIZ, 'leyes/catalogo.json')).size / 1024).toFixed(0);
    ok.push('catálogo leyes/catalogo.json (' + kb + ' KB)');
} else {
    avisos.push('Sin leyes/catalogo.json. Ejecuta: npm run leyes:catalogo');
}

// --- Informe ---
console.log('BUILD — verificación de Tribunal Virtual Uruguay');
console.log('');
console.log('  Correcto: ' + ok.length + ' comprobaciones');
ok.forEach(o => console.log('    OK  ' + o));

if (avisos.length) {
    console.log('');
    console.log('  Avisos: ' + avisos.length);
    avisos.forEach(a => console.log('    !   ' + a));
}

if (errores.length) {
    console.log('');
    console.log('  ERRORES: ' + errores.length);
    errores.forEach(e => console.log('    X   ' + e));
    console.log('');
    console.log('BUILD FALLIDO');
    process.exit(1);
}

console.log('');
console.log('BUILD OK — listo para npm start o npm run dist');
