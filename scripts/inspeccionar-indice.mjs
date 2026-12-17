// Inspecciona la estructura de leyes/busqueda.json sin cargarlo entero en memoria.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const ruta = path.join(RAIZ, 'leyes', 'busqueda.json');

if (!fs.existsSync(ruta)) {
    console.log('No existe ' + ruta);
    process.exit(1);
}

const mb = (fs.statSync(ruta).size / 1024 / 1024).toFixed(1);
console.log('Archivo: ' + ruta + ' (' + mb + ' MB)');

const fd = fs.openSync(ruta, 'r');
const buffer = Buffer.alloc(200000);
const leidos = fs.readSync(fd, buffer, 0, buffer.length, 0);
fs.closeSync(fd);
const inicio = buffer.toString('utf8', 0, leidos);

// Claves de primer nivel: buscar patrones "clave": al inicio de objeto.
const claves = new Set();
const re = /"([a-zA-Z_][a-zA-Z0-9_]*)"\s*:/g;
let m;
while ((m = re.exec(inicio)) !== null) claves.add(m[1]);

console.log('');
console.log('Claves encontradas en los primeros 200 KB:');
console.log('  ' + Array.from(claves).slice(0, 40).join(', '));

// Buscar la sección de documentos: probar varias claves conocidas.
const candidatas = ['docs', 'documentos', 'fragmentos', 'items', 'registros', 'entradas'];
for (const c of candidatas) {
    const idx = inicio.indexOf('"' + c + '"');
    if (idx !== -1) {
        console.log('');
        console.log('Sección "' + c + '" encontrada en offset ' + idx);
        console.log('  ' + inicio.slice(idx, idx + 400).replace(/\s+/g, ' '));
    }
}
