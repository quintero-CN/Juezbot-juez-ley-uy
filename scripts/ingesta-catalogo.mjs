// ingesta-catalogo.mjs — ingesta de IMPO guiada por el catálogo del Parlamento.
//
// No adivina años: leyes/catalogo.json ya trae la URL exacta de cada ley.
// Reanudable: si el .txt ya existe, se salta.
//
// Uso:
//   node scripts/ingesta-catalogo.mjs --limite=50
//   node scripts/ingesta-catalogo.mjs --paralelo=4 --pausa=150
//
// Nota: IMPO sirve parte de su contenido solo a suscriptores. Esas páginas
// responden con «Acceso no válido» y se registran como PAGO, no como error.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extraerArticulos, extraerTitulo } from './extractor-impo.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..');
const DIR_LEYES = path.join(RAIZ, 'leyes');
const CATALOGO = path.join(DIR_LEYES, 'catalogo.json');
const PROGRESO = path.join(DIR_LEYES, '.progreso-catalogo.jsonl');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const args = Object.fromEntries(
    process.argv.slice(2)
        .filter(a => a.startsWith('--'))
        .map(a => {
            const p = a.replace(/^--/, '').split('=');
            return [p[0], p[1] === undefined ? true : p[1]];
        })
);

const LIMITE = Number(args.limite || 0);
const DESDE = Number(args.desde || 0);
const PAUSA = Number(args.pausa || 150);
const PARALELO = Math.max(1, Math.min(8, Number(args.paralelo || 4)));
const REINTENTOS = Number(args.reintentos || 2);

if (!fs.existsSync(CATALOGO)) {
    console.error('Falta leyes/catalogo.json. Ejecuta: node scripts/catalogo-parlamento.mjs');
    process.exit(1);
}

// Lectura del catálogo sin deserialización genérica: extraemos los campos que
// necesitamos con expresiones regulares sobre el texto. Es suficiente porque
// catalogo.json lo generamos nosotros con un formato fijo y plano.
const textoCatalogo = fs.readFileSync(CATALOGO, 'utf8');
const leyes = [];
const reLey = /\{\s*"id":\s*"([^"]+)",\s*"numero":\s*"([^"]+)",\s*"fecha":\s*"([^"]*)",\s*"titulo":\s*"((?:[^"\\]|\\.)*)",\s*"url":\s*"([^"]+)"/g;
let m;
while ((m = reLey.exec(textoCatalogo)) !== null) {
    leyes.push({
        id: m[1],
        numero: m[2],
        fecha: m[3],
        titulo: m[4].replace(/\\"/g, '"').replace(/\\\\/g, '\\'),
        url: m[5]
    });
}

if (!leyes.length) {
    console.error('No se pudo leer ninguna ley de catalogo.json.');
    process.exit(1);
}

fs.mkdirSync(DIR_LEYES, { recursive: true });

function archivoDe(ley) {
    return path.join(DIR_LEYES, ley.id + '.txt');
}

const pendientes = leyes.filter(l => {
    if (DESDE && Number(l.numero) < DESDE) return false;
    return !fs.existsSync(archivoDe(l));
});

const aProcesar = LIMITE > 0 ? pendientes.slice(0, LIMITE) : pendientes;

console.log('Catálogo total :', leyes.length);
console.log('Ya en disco    :', leyes.length - pendientes.length);
console.log('A procesar     :', aProcesar.length);
console.log('Paralelo       :', PARALELO, '| pausa:', PAUSA + 'ms');

if (!aProcesar.length) {
    console.log('Nada que hacer: todo el catálogo ya está descargado.');
    process.exit(0);
}

async function traer(url) {
    for (let intento = 0; intento <= REINTENTOS; intento++) {
        try {
            const res = await fetch(url, {
                headers: {
                    'User-Agent': UA,
                    'Accept': 'text/html,application/xhtml+xml',
                    'Accept-Language': 'es-UY,es;q=0.9'
                }
            });
            if (res.status === 200) {
                const buf = Buffer.from(await res.arrayBuffer());
                return buf.toString('latin1');
            }
            if (res.status === 404) return null;
        } catch {
            // red caída: reintenta
        }
        await new Promise(r => setTimeout(r, 400 * (intento + 1)));
    }
    return null;
}

function textoPlano(titulo, arts) {
    const cabecera = titulo + '\n' + '='.repeat(Math.min(80, titulo.length)) + '\n\n';
    return cabecera + arts.map(a => a.texto).join('\n\n');
}

function anotar(linea) {
    fs.appendFileSync(PROGRESO, linea + '\n', 'utf8');
}

let hechas = 0;
let vacias = 0;
let pagas = 0;
let fallidas = 0;
let cursor = 0;
const inicio = Date.now();

async function trabajador() {
    while (cursor < aProcesar.length) {
        const ley = aProcesar[cursor++];
        const html = await traer(ley.url);

        if (!html) {
            fallidas++;
            anotar(ley.id + ' FALLO');
            await new Promise(r => setTimeout(r, PAUSA));
            continue;
        }

        if (/Acceso no v[aá]lido/i.test(html)) {
            pagas++;
            anotar(ley.id + ' PAGO');
            await new Promise(r => setTimeout(r, PAUSA));
            continue;
        }

        const arts = extraerArticulos(html);
        if (!arts.length) {
            vacias++;
            anotar(ley.id + ' FICHA');
            await new Promise(r => setTimeout(r, PAUSA));
            continue;
        }

        const titulo = extraerTitulo(html) || ley.titulo || ('Ley ' + ley.numero);
        fs.writeFileSync(archivoDe(ley), textoPlano(titulo, arts), 'utf8');
        anotar(ley.id + ' OK ' + arts.length);

        hechas++;
        if (hechas % 25 === 0) {
            const min = ((Date.now() - inicio) / 60000).toFixed(1);
            console.log('Progreso: ' + hechas + ' ok | ' + pagas + ' pago | ' + vacias + ' ficha | ' + fallidas + ' fallo | ' + min + ' min');
        }

        await new Promise(r => setTimeout(r, PAUSA));
    }
}

await Promise.all(Array.from({ length: PARALELO }, () => trabajador()));

const minutos = ((Date.now() - inicio) / 60000).toFixed(1);
console.log('\n=== FIN ===');
console.log('Descargadas :', hechas);
console.log('De pago     :', pagas, '(IMPO exige suscripción)');
console.log('Fichas      :', vacias, '(página sin articulado)');
console.log('Fallidas    :', fallidas);
console.log('Tiempo      :', minutos, 'minutos');
console.log('\nSiguiente paso: node scripts/reindexar-todo.mjs');
