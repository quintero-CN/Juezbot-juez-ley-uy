// ¿Se puede enumerar IMPO probando números de ley?
// Prueba el patrón /bases/leyes/<numero>-<año> con distintos años y mide aciertos.
// Uso: node scripts/probar-enumeracion.mjs
const BASE = 'https://www.impo.com.uy';

// Años plausibles para un número de ley dado (la ley N se publicó en algún año cercano).
function aniosCandidatos(numero) {
    // Aproximación: las leyes uruguayas crecen ~250/año desde 1900.
    const anioBase = 1900 + Math.floor(numero / 250);
    const lista = [];
    for (let a = anioBase - 2; a <= anioBase + 3; a++) {
        if (a >= 1900 && a <= 2026) lista.push(a);
    }
    return lista;
}

async function probar(numero) {
    for (const anio of aniosCandidatos(numero)) {
        const url = BASE + '/bases/leyes/' + numero + '-' + anio;
        try {
            const res = await fetch(url, { method: 'GET' });
            if (res.status === 200) {
                const txt = await res.text();
                const arts = (txt.match(/Art[ií]culo\s+\d+/gi) || []).length;
                if (arts > 0) return { ok: true, url, anio, arts, bytes: txt.length };
            }
        } catch { /* sigue */ }
    }
    return { ok: false };
}

const muestras = [19978, 18246, 20381, 19121, 17250];
console.log('=== PRUEBA DE ENUMERACIÓN ===');
for (const n of muestras) {
    const r = await probar(n);
    if (r.ok) console.log('OK  ley', n, '-> año', r.anio, '|', r.arts, 'arts |', r.bytes, 'bytes');
    else console.log('--  ley', n, 'no encontrada con el patrón');
}
