// INGESTOR MASIVO DE IMPO v2 — paralelo y con busqueda binaria de año.
//
// Mejoras sobre v1:
//  - El año de publicacion es MONOTONO con el numero de ley: si la 19978 es de
//    2021, la 19000 es anterior y la 20500 posterior. Se busca por biseccion
//    en vez de probar 37 años.
//  - Varias peticiones en paralelo (por defecto 6), respetando a IMPO.
//  - Progreso en .progreso.jsonl (lineas "numero anio arts"), reanudable.
//
// Uso:
//   node scripts/ingesta-masiva.mjs --desde=1 --hasta=20500
//   node scripts/ingesta-masiva.mjs --desde=19000 --hasta=19200 --reanudar --paralelo=6
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extraerArticulos, extraerTitulo } from './extractor-impo.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..');
const DIR_LEYES = path.join(RAIZ, 'leyes');
const PROGRESO = path.join(DIR_LEYES, '.progreso.jsonl');

const BASE = 'https://www.impo.com.uy';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const args = Object.fromEntries(
    process.argv.slice(2)
        .filter(a => a.startsWith('--'))
        .map(a => {
            const partes = a.replace(/^--/, '').split('=');
            return [partes[0], partes[1] === undefined ? true : partes[1]];
        })
);

const DESDE = Number(args.desde || 1);
const HASTA = Number(args.hasta || 20500);
const PAUSA = Number(args.pausa || 120);
const PARALELO = Math.max(1, Math.min(12, Number(args.paralelo || 6)));
const REANUDAR = Boolean(args.reanudar);
const MAX_SIN_EXITO = Number(args.maxsin || 500);

fs.mkdirSync(DIR_LEYES, { recursive: true });

// --- Progreso: lineas "numero anio arts" ---
function leerProgreso() {
    const estado = { ultimo: DESDE - 1, total: 0, anios: new Map() };
    if (!REANUDAR || !fs.existsSync(PROGRESO)) return estado;
    const contenido = fs.readFileSync(PROGRESO, 'utf8');
    for (const linea of contenido.split('\n')) {
        const m = linea.trim().match(/^(\d{1,6})\s+(\d{4})\s+(\d{1,6})$/);
        if (!m) continue;
        const numero = Number(m[1]);
        const anio = Number(m[2]);
        if (numero > estado.ultimo) estado.ultimo = numero;
        estado.anios.set(numero, anio);
        estado.total++;
    }
    console.log('Reanudando desde', estado.ultimo + 1, '| ya registradas:', estado.total);
    return estado;
}

const progreso = leerProgreso();

// Semilla de calibracion: leyes historicas conocidas (numero -> año).
// Sin esto, el primer numero de un rango barre 37 años y la ingesta se arrastra.
// Solo se usan como referencia de proximidad; no se escriben como hallazgos.
const SEMILLA = [
    [9155, 1933],   // Codigo Penal
    [15982, 1988],  // Codigo General del Proceso
    [16603, 1994],  // Codigo Civil
    [16713, 1995],  // Seguridad Social
    [17250, 2000],  // Relaciones de Consumo
    [17823, 2004],  // Ninez y Adolescencia
    [18172, 2007],  // Rendicion de Cuentas 2006
    [18246, 2007],  // Concubinato
    [18331, 2008],  // Datos Personales
    [18651, 2010],  // Discapacidad
    [19121, 2013],  // Estatuto del Funcionario
    [19580, 2018],  // Violencia de Genero
    [19889, 2020],  // LUC
    [19978, 2021],  // Teletrabajo
    [20130, 2023],  // (referencia reciente)
    [20381, 2024],  // Alerta Amber
];

for (const [n, a] of SEMILLA) {
    if (!progreso.anios.has(n)) progreso.anios.set(n, a);
}

function anotar(numero, anio, arts) {
    fs.appendFileSync(PROGRESO, numero + ' ' + anio + ' ' + arts + '\n', 'utf8');
    progreso.anios.set(numero, anio);
}

// --- Año por biseccion ---
// Devuelve el año de una ley probando pocos años, usando la monotonia.
function anioEstimado(numero) {
    if (!progreso.anios.size) return null;
    // Referencia mas cercana en numero
    let mejor = null;
    let mejorDist = Infinity;
    for (const [n, a] of progreso.anios) {
        const d = Math.abs(n - numero);
        if (d < mejorDist) { mejorDist = d; mejor = { n, a }; }
    }
    if (!mejor) return null;
    // ~230 leyes por año de media en Uruguay
    const est = Math.round(mejor.a + (numero - mejor.n) / 230);
    return Math.max(1900, Math.min(2026, est));
}

async function traer(url) {
    try {
        const res = await fetch(url, {
            headers: { 'User-Agent': UA, 'Accept': 'text/html', 'Accept-Language': 'es-UY,es;q=0.9' },
        });
        if (res.status !== 200) return null;
        const buf = Buffer.from(await res.arrayBuffer());
        return buf.toString('latin1');
    } catch {
        return null;
    }
}

/** Prueba un año concreto. Devuelve articulos o null. */
async function probarAnio(numero, anio) {
    const html = await traer(BASE + '/bases/leyes/' + numero + '-' + anio);
    if (!html) return null;
    const arts = extraerArticulos(html);
    return arts.length ? { numero, anio, html, arts } : null;
}

/**
 * Busca la ley N. Estrategia:
 *  1. Año estimado por monotonia (1 peticion).
 *  2. Si falla, barrido corto +-3 años.
 *  3. Si sigue fallando y no hay referencia, barrido 1990-2026.
 */
async function buscarLey(numero) {
    const est = anioEstimado(numero);

    if (est !== null) {
        const directo = await probarAnio(numero, est);
        if (directo) return directo;

        for (let d = 1; d <= 3; d++) {
            for (const a of [est - d, est + d]) {
                if (a < 1900 || a > 2026) continue;
                const r = await probarAnio(numero, a);
                if (r) return r;
            }
        }
        return null;
    }

    // Sin referencia: barrido completo (solo al principio)
    for (let a = 1990; a <= 2026; a++) {
        const r = await probarAnio(numero, a);
        if (r) return r;
    }
    return null;
}

function textoPlano(titulo, arts) {
    const cabecera = titulo + '\n' + '='.repeat(titulo.length) + '\n\n';
    return cabecera + arts.map(a => a.texto).join('\n\n');
}

function guardar(hallada) {
    const archivo = path.join(DIR_LEYES, 'ley-' + hallada.numero + '-' + hallada.anio + '.txt');
    if (!fs.existsSync(archivo)) {
        const titulo = extraerTitulo(hallada.html) || ('Ley N ' + hallada.numero);
        fs.writeFileSync(archivo, textoPlano(titulo, hallada.arts), 'utf8');
    }
    anotar(hallada.numero, hallada.anio, hallada.arts.length);
}

console.log('Ingesta masiva v2: leyes ' + DESDE + ' a ' + HASTA);
console.log('Paralelo:', PARALELO, '| pausa:', PAUSA + 'ms');

let halladas = 0;
let sinExito = 0;
const inicio = Date.now();
const pendientes = [];

for (let n = Math.max(DESDE, progreso.ultimo + 1); n <= HASTA; n++) pendientes.push(n);

let cursor = 0;

async function trabajador() {
    while (cursor < pendientes.length) {
        const n = pendientes[cursor++];
        const hallada = await buscarLey(n);

        if (hallada) {
            guardar(hallada);
            halladas++;
            sinExito = 0;
            console.log('OK  ley ' + n + '-' + hallada.anio + ' | ' + hallada.arts.length + ' arts | total: ' + halladas);
        } else {
            sinExito++;
            if (sinExito >= MAX_SIN_EXITO) {
                console.log('Corte: ' + MAX_SIN_EXITO + ' sin ley.');
                cursor = pendientes.length;
                return;
            }
        }
        await new Promise(r => setTimeout(r, PAUSA));
    }
}

await Promise.all(Array.from({ length: PARALELO }, () => trabajador()));

const minutos = ((Date.now() - inicio) / 60000).toFixed(1);
console.log('\n=== FIN ===');
console.log('Leyes halladas:', halladas);
console.log('Tiempo:', minutos, 'minutos');
console.log('Ritmo:', (halladas / Math.max(0.1, Number(minutos))).toFixed(1), 'leyes/minuto');
