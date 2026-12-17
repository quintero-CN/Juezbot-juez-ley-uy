#!/usr/bin/env node
/**
 * corregir-titulos.mjs — reescribe los títulos del catálogo con los REALES de IMPO.
 *
 * Motivo: los títulos se habían puesto por suposición (por el nombre del archivo)
 * y varios eran FALSOS: la ley 18.395 no es de teletrabajo, la 19.210 no es del
 * consumidor, la 16.343 no es concubinato. Este script lee el encabezado real de
 * cada .txt y corrige ingesta-impo.mjs + reindexa.
 *
 * Uso: node scripts/corregir-titulos.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DIR = path.join(RAIZ, 'leyes');
const INGESTA = path.join(RAIZ, 'scripts', 'ingesta-impo.mjs');

/** Extrae «Ley N° XXXX» y el título en mayúsculas que IMPO pone a continuación. */
function leerTitulo(texto) {
    const m = texto.match(/Ley N[°º]\s*([\d.]+)\s*\n([\s\S]{0,600})/);
    if (!m) return null;
    let titulo = m[2]
        .replace(/Volver\s*\?\s*Ver Base Jurisprudencia Nacional/gi, '')
        .replace(/Ley N[°º]\s*[\d.]+\s*/gi, '')
        .replace(/Documento Actualizado/gi, '')
        .replace(/Ver Imagen del D\.O\./gi, '')
        .replace(/Promulgaci[oó]n:[\s\S]*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
    // Corta en el primer punto seguido de espacio + mayúscula (fin del título).
    const corte = titulo.search(/\.\s+[A-ZÁÉÍÓÚ]/);
    if (corte > 20) titulo = titulo.slice(0, corte);
    titulo = titulo.replace(/[.\s]+$/, '').trim();
    if (titulo.length < 8) return null;
    // IMPO escribe todo en mayúsculas: se pasa a Tipo Oración legible.
    titulo = titulo.charAt(0).toUpperCase() + titulo.slice(1).toLowerCase();
    return { numero: m[1], titulo };
}

const archivos = fs.readdirSync(DIR).filter((f) => f.endsWith('.txt'));
const nuevos = new Map();

for (const archivo of archivos) {
    const id = archivo.replace(/\.txt$/, '');
    const texto = fs.readFileSync(path.join(DIR, archivo), 'utf8');
    const info = leerTitulo(texto);
    if (info) nuevos.set(id, info);
}

console.log(`Títulos reales detectados: ${nuevos.size}/${archivos.length}`);
for (const [id, info] of nuevos) {
    console.log(`  ${id.padEnd(32)} ${info.numero.padEnd(8)} ${info.titulo}`);
}

// Reescribe el CATALOGO de ingesta-impo.mjs con los títulos verificados.
let fuente = fs.readFileSync(INGESTA, 'utf8');
let cambios = 0;

for (const [id, info] of nuevos) {
    const re = new RegExp(`('${id}':\\s*\\{[^}]*?titulo:\\s*')([^']*)(')`);
    if (re.test(fuente)) {
        fuente = fuente.replace(re, (_, a, viejo, c) => {
            if (viejo !== info.titulo) cambios++;
            return a + info.titulo.replace(/'/g, "\\'") + c;
        });
    }
}

fs.writeFileSync(INGESTA, fuente, 'utf8');
console.log('');
console.log(`Catálogo corregido: ${cambios} título(s) reescrito(s) en scripts/ingesta-impo.mjs`);
