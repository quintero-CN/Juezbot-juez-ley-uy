// PANEL DE COBERTURA — dice con datos reales qué leyes hay indexadas y cuáles no.
// Uso: node scripts/cobertura.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..');
const DIR_LEYES = path.join(RAIZ, 'leyes');
const INDICE = path.join(DIR_LEYES, 'indice.json');

console.log('=== COBERTURA DEL MOTOR LEGAL ===\n');

// 1) Leyes en disco
const archivos = fs.readdirSync(DIR_LEYES).filter(f => f.endsWith('.txt'));
console.log('Archivos de ley en disco:', archivos.length);

// 2) Indice
if (fs.existsSync(INDICE)) {
    const bruto = fs.readFileSync(INDICE, 'utf8');
    const idx = JSON.parse(bruto);
    const entradas = idx.entradas || idx.fragmentos || [];
    console.log('Indice generado:', idx.generado || '(sin fecha)');
    console.log('Leyes en el indice:', idx.leyes || '?');
    console.log('Fragmentos:', entradas.length);
    console.log('Con numero de articulo:', idx.conArticulo || entradas.filter(e => e.articulo).length);
    console.log('Tamano del indice:', (fs.statSync(INDICE).size / 1024 / 1024).toFixed(2), 'MB');

    // Agrupado por ley
    const porLey = new Map();
    for (const e of entradas) {
        const k = e.ley || '?';
        porLey.set(k, (porLey.get(k) || 0) + 1);
    }
    console.log('\n--- LEYES INDEXADAS (' + porLey.size + ') ---');
    [...porLey.entries()].sort((a, b) => b[1] - a[1]).forEach(([ley, n]) => {
        console.log(String(n).padStart(6), ley);
    });
} else {
    console.log('NO hay indice.json: ejecuta node scripts/reindexar-todo.mjs');
}

// 3) Progreso de la ingesta masiva
const PROGRESO = path.join(DIR_LEYES, '.progreso.jsonl');
if (fs.existsSync(PROGRESO)) {
    const lineas = fs.readFileSync(PROGRESO, 'utf8').split('\n').filter(l => l.trim());
    let ultimo = 0;
    let min = Infinity;
    let max = 0;
    for (const l of lineas) {
        const m = l.match(/^(\d+)\s+(\d{4})\s+(\d+)$/);
        if (!m) continue;
        const n = Number(m[1]);
        if (n > ultimo) ultimo = n;
        if (n < min) min = n;
        if (n > max) max = n;
    }
    console.log('\n--- INGESTA MASIVA ---');
    console.log('Leyes registradas:', lineas.length);
    console.log('Rango cubierto:', (min === Infinity ? '-' : min) + ' a ' + max);
    console.log('Ultimo numero procesado:', ultimo);
}

// 4) Cobertura estimada
const TOTAL_LEYES_URUGUAY = 20500;
const cubiertas = archivos.length;
const pct = ((cubiertas / TOTAL_LEYES_URUGUAY) * 100).toFixed(2);
console.log('\n--- COBERTURA ESTIMADA ---');
console.log('Leyes uruguayas (aprox):', TOTAL_LEYES_URUGUAY);
console.log('Leyes en el motor:', cubiertas);
console.log('Cobertura:', pct + '%');
