// Lee las claves de PRIMER NIVEL de busqueda.json recorriendo el JSON
// carácter a carácter (sin cargarlo entero ni deserializarlo).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const ruta = path.join(RAIZ, 'leyes', 'busqueda.json');

const fd = fs.openSync(ruta, 'r');
const tam = 4096;
const buf = Buffer.alloc(tam);
let pos = 0;
let profundidad = 0;
let enCadena = false;
let escape = false;
let acumulando = false;
let actual = '';
const claves = [];
let esperandoClave = false;

fs.readSync(fd, buf, 0, tam, 0);
let texto = buf.toString('utf8');
let i = 0;

// Avanzar hasta el '{' inicial.
while (i < texto.length && texto[i] !== '{') i++;
i++;

while (i < texto.length && claves.length < 20) {
    const c = texto[i];

    if (enCadena) {
        if (escape) { escape = false; actual += c; i++; continue; }
        if (c === '\\') { escape = true; i++; continue; }
        if (c === '"') {
            enCadena = false;
            if (profundidad === 1 && esperandoClave) {
                claves.push(actual);
                esperandoClave = false;
            }
            actual = '';
            i++;
            continue;
        }
        if (acumulando) actual += c;
        i++;
        continue;
    }

    if (c === '"') {
        enCadena = true;
        acumulando = profundidad === 1;
        actual = '';
        i++;
        continue;
    }
    if (c === '{' || c === '[') { profundidad++; i++; continue; }
    if (c === '}' || c === ']') { profundidad--; i++; continue; }
    if (c === ':' && profundidad === 1) { esperandoClave = true; i++; continue; }
    i++;
}

fs.closeSync(fd);
console.log('Claves de primer nivel: ' + claves.join(', '));
