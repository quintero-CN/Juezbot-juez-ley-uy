#!/usr/bin/env node
/**
 * reindexar.mjs — Reconstruye leyes/indice.json desde los .txt ya descargados.
 * No toca la red: sirve para reprocesar el texto sin volver a bajar de IMPO.
 *
 * Uso: node scripts/reindexar.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DIR_LEYES = path.join(RAIZ, 'leyes');

// Los títulos se leen del CATALOGO de ingesta-impo.mjs (fuente única de verdad).
// Si una ley no está en el catálogo, se usa su id como título en vez de inventarlo.
const TITULOS = {};
try {
    const fuente = await fs.readFile(path.join(RAIZ, 'scripts', 'ingesta-impo.mjs'), 'utf8');
    const bloque = fuente.slice(fuente.indexOf('const CATALOGO = {'), fuente.indexOf('\n};', fuente.indexOf('const CATALOGO = {')));
    const re = /'([a-z0-9-]+)':\s*\{[^}]*?titulo:\s*'([^']+)'/g;
    let m;
    while ((m = re.exec(bloque)) !== null) TITULOS[m[1]] = m[2];
} catch {
    // Sin catálogo legible: los títulos caen al id. No se inventa nada.
}

function fragmentar(texto, id, titulo) {
    const fragmentos = [];
    const porArticulo = texto.split(/(?=(?:Art[íi]culo|ART[ÍI]CULO)\s+\d+)/g);

    if (porArticulo.length > 3) {
        porArticulo.forEach((bloque, i) => {
            const limpio = bloque.trim();
            if (limpio.length < 40) return;
            const m = limpio.match(/(?:Art[íi]culo|ART[ÍI]CULO)\s+(\d+)/);
            fragmentos.push({
                ley: id,
                titulo,
                articulo: m ? m[1] : null,
                orden: i,
                texto: limpio.slice(0, 4000)
            });
        });
    } else {
        const paso = 1000;
        for (let i = 0; i < texto.length; i += paso) {
            const trozo = texto.slice(i, i + paso + 200).trim();
            if (trozo.length < 60) continue;
            fragmentos.push({ ley: id, titulo, articulo: null, orden: i, texto: trozo });
        }
    }
    return fragmentos;
}

async function main() {
    const archivos = (await fs.readdir(DIR_LEYES)).filter((f) => f.endsWith('.txt'));
    if (!archivos.length) {
        console.error('No hay .txt en leyes/. Ejecuta primero scripts/ingesta-impo.mjs');
        process.exit(1);
    }

    const todos = [];
    const leyes = [];

    for (const archivo of archivos) {
        const id = archivo.replace(/\.txt$/, '');
        const titulo = TITULOS[id] || id;
        const texto = await fs.readFile(path.join(DIR_LEYES, archivo), 'utf8');
        const frags = fragmentar(texto, id, titulo);
        const conArticulo = frags.filter((f) => f.articulo).length;
        console.log(`  ${id.padEnd(28)} ${frags.length} fragmentos (${conArticulo} con nº de artículo)`);
        todos.push(...frags);
        leyes.push(id);
    }

    const indice = {
        generado: new Date().toISOString(),
        totalFragmentos: todos.length,
        leyes,
        fallidos: [],
        fragmentos: todos
    };

    await fs.writeFile(path.join(DIR_LEYES, 'indice.json'), JSON.stringify(indice, null, 2), 'utf8');
    console.log('');
    console.log(`Índice reconstruido: ${todos.length} fragmentos de ${leyes.length} ley(es).`);
}

main().catch((err) => {
    console.error('Error fatal:', err);
    process.exit(1);
});
