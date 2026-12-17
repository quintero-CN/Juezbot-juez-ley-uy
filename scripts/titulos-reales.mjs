#!/usr/bin/env node
/**
 * titulos-reales.mjs — lee el encabezado real de cada ley bajada.
 * Sirve para poner títulos VERIFICADOS en el catálogo en vez de suposiciones.
 *
 * Uso: node scripts/titulos-reales.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(__dirname, '..', 'leyes');

const archivos = fs.readdirSync(DIR).filter((f) => f.endsWith('.txt')).sort();

for (const archivo of archivos) {
    const id = archivo.replace(/\.txt$/, '');
    const texto = fs.readFileSync(path.join(DIR, archivo), 'utf8');
    // IMPO repite «Ley N° XXXX» y luego el título en mayúsculas.
    const m = texto.match(/Ley N[°º]\s*([\d.]+)\s*\n([\s\S]{0,600})/);
    let titulo = '(sin título detectado)';
    let numero = '?';
    if (m) {
        numero = m[1];
        titulo = m[2]
            .replace(/\s+/g, ' ')
            .replace(/Documento Actualizado/gi, '')
            .replace(/Ver Imagen del D\.O\./gi, '')
            .replace(/Promulgaci[oó]n:.*$/i, '')
            .replace(/Publicaci[oó]n:.*$/i, '')
            .trim()
            .slice(0, 160);
    }
    console.log(`${id}`);
    console.log(`   ley ${numero} :: ${titulo}`);
}
