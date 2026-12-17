#!/usr/bin/env node
/**
 * probar-buscador.mjs — comprueba que el RAG devuelve artículos pertinentes.
 * Simula fetch leyendo del disco: no necesita servidor ni red.
 *
 * Uso: node scripts/probar-buscador.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');

// fetch de mentira: resuelve rutas relativas contra la raíz del proyecto.
globalThis.fetch = async (url) => {
    const rel = String(url).replace(/^\.?\//, '');
    const abs = path.join(RAIZ, rel);
    if (!fs.existsSync(abs)) return { ok: false, json: async () => ({}) };
    const texto = fs.readFileSync(abs, 'utf8');
    return { ok: true, json: async () => JSON.parse(texto) };
};

const { buscar, resumenIndice } = await import('../js/rag.js');

const PRUEBAS = [
    'despido sin causa',
    'teletrabajo',
    'proteccion de datos personales',
    'concubinato',
    'tercerizacion responsabilidad solidaria',
    'garantia del consumidor',
    'empleo juvenil',
    'hurto',
    'plazo para apelar',
    'requisitos del matrimonio'
];

const resumen = resumenIndice();
if (resumen) {
    console.log(`Índice: ${resumen.fragmentos} fragmentos · ${resumen.leyes.length} leyes · ${resumen.generado}`);
} else {
    console.log('Índice no cargado todavía (se carga en la primera búsqueda).');
}
console.log('');

let aciertos = 0;
for (const consulta of PRUEBAS) {
    const hallados = await buscar(consulta, 3);
    console.log(`--- ${consulta}`);
    if (!hallados.length) {
        console.log('    (sin resultados)');
        continue;
    }
    aciertos++;
    for (const h of hallados) {
        const ref = h.articulo ? `art. ${h.articulo}` : 'fragmento';
        console.log(`    [${h.titulo}] ${ref}  (${h.puntaje})`);
    }
}

console.log('');
console.log(`Consultas con resultado: ${aciertos}/${PRUEBAS.length}`);
process.exit(aciertos === PRUEBAS.length ? 0 : 1);
