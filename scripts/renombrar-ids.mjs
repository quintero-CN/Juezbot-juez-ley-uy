#!/usr/bin/env node
/**
 * renombrar-ids.mjs — renombra los .txt cuyo id MIENTE sobre su contenido.
 *
 * Motivo: los ids se pusieron por suposición («ley-18620-tercerizaciones») y
 * varios no corresponden a la ley real que bajó IMPO. Un id falso hace que el
 * índice atribuya artículos a la ley equivocada, que es peor que no tener nada.
 *
 * Uso: node scripts/renombrar-ids.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DIR = path.join(RAIZ, 'leyes');

// id viejo (mentiroso) -> id nuevo (verdadero, según el título real de IMPO)
const RENOMBRES = {
    'ley-16343-concubinato': 'ley-16343-medicina-especializada',
    'ley-16713-juicio-laboral': 'ley-16713-seguridad-social',
    'ley-17139-competencia': 'ley-17139-asignaciones-familiares',
    'ley-17250-laboral': 'ley-17250-relaciones-consumo',
    'ley-18065-tercerizaciones': 'ley-18065-trabajo-domestico',
    'ley-18104-laboral': 'ley-18104-interes-general-igualdad',
    'ley-18172-defensa-competencia': 'ley-18172-rendicion-cuentas-2006',
    'ley-18250-laboral': 'ley-18250-migraciones',
    'ley-18345-laboral': 'ley-18345-licencias-especiales',
    'ley-18395-laboral': 'ley-18395-flexibilizacion-jubilatoria',
    'ley-18620-tercerizaciones': 'ley-18620-identidad-genero',
    'ley-18651-juicio-laboral': 'ley-18651-discapacidad',
    'ley-19121-laboral': 'ley-19121-estatuto-funcionario',
    'ley-19161-tercerizaciones': 'ley-19161-subsidios-maternidad-paternidad',
    'ley-19210-proteccion-consumidor': 'ley-19210-inclusion-financiera',
    'ley-19574-juicio-laboral': 'ley-19574-lavado-activos',
    'ley-19580-procesal-penal-mod': 'ley-19580-violencia-genero'
};

let hechos = 0;
for (const [viejo, nuevo] of Object.entries(RENOMBRES)) {
    const origen = path.join(DIR, `${viejo}.txt`);
    const destino = path.join(DIR, `${nuevo}.txt`);
    if (!fs.existsSync(origen)) {
        console.log(`  · ${viejo} — no existe, se omite`);
        continue;
    }
    if (fs.existsSync(destino)) {
        console.log(`  · ${nuevo} — ya existe, se omite`);
        continue;
    }
    fs.renameSync(origen, destino);
    console.log(`  ✓ ${viejo} -> ${nuevo}`);
    hechos++;
}

console.log('');
console.log(`Renombrados: ${hechos}/${Object.keys(RENOMBRES).length}`);
console.log('Ahora ejecuta: node scripts/reindexar.mjs');
