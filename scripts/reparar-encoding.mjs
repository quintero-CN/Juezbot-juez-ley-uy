#!/usr/bin/env node
/**
 * reparar-encoding.mjs — Corrige los .txt de leyes/ que se guardaron mal.
 *
 * Los archivos se bajaron leyendo latin-1 como UTF-8: cada acento quedó como
 * «Ã¡» en vez de «á». Este script invierte la conversión sin tocar la red.
 *
 * Uso: node scripts/reparar-encoding.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIR_LEYES = path.resolve(__dirname, '..', 'leyes');

async function main() {
    const archivos = (await fs.readdir(DIR_LEYES)).filter((f) => f.endsWith('.txt'));
    if (!archivos.length) {
        console.error('No hay .txt en leyes/.');
        process.exit(1);
    }

    for (const archivo of archivos) {
        const ruta = path.join(DIR_LEYES, archivo);
        const crudo = await fs.readFile(ruta, 'utf8');

        // Si ya tiene «Artículo» bien escrito, no hay nada que reparar.
        if (/Artículo/.test(crudo)) {
            console.log(`  ${archivo.padEnd(30)} ya correcto`);
            continue;
        }

        // Reinterpreta: los bytes UTF-8 originales se leyeron como latin-1.
        const reparado = Buffer.from(crudo, 'latin1').toString('utf8');
        const antes = (crudo.match(/Art[íi]culo/gi) || []).length;
        const despues = (reparado.match(/Art[íi]culo/gi) || []).length;

        if (despues > antes) {
            await fs.writeFile(ruta, reparado, 'utf8');
            console.log(`  ${archivo.padEnd(30)} reparado: ${despues} «Artículo» detectados`);
        } else {
            console.log(`  ${archivo.padEnd(30)} sin cambios (${antes} coincidencias)`);
        }
    }
}

main().catch((err) => {
    console.error('Error fatal:', err);
    process.exit(1);
});
