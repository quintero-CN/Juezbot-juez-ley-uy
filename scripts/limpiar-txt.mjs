#!/usr/bin/env node
/**
 * limpiar-txt.mjs — Quita restos de HTML de los .txt de leyes/ y normaliza.
 * No toca la red. Idempotente: correrlo dos veces no cambia nada.
 *
 * Uso: node scripts/limpiar-txt.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIR_LEYES = path.resolve(__dirname, '..', 'leyes');

function limpiar(texto) {
    return texto
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<\/(p|div|h[1-6]|li|tr|pre)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

async function main() {
    const archivos = (await fs.readdir(DIR_LEYES)).filter((f) => f.endsWith('.txt'));
    if (!archivos.length) {
        console.error('No hay .txt en leyes/.');
        process.exit(1);
    }

    for (const archivo of archivos) {
        const ruta = path.join(DIR_LEYES, archivo);
        const crudo = await fs.readFile(ruta, 'utf8');
        const limpio = limpiar(crudo);
        const antes = (crudo.match(/<\/?(a|pre|h4|div|span|p)\b/gi) || []).length;
        const despues = (limpio.match(/<\/?(a|pre|h4|div|span|p)\b/gi) || []).length;

        if (limpio !== crudo) {
            await fs.writeFile(ruta, limpio, 'utf8');
            console.log(`  ${archivo.padEnd(30)} limpio: ${antes} → ${despues} etiquetas`);
        } else {
            console.log(`  ${archivo.padEnd(30)} ya limpio`);
        }
    }
}

main().catch((err) => {
    console.error('Error fatal:', err);
    process.exit(1);
});
