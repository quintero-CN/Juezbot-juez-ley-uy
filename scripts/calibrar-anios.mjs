// Calibracion REAL: ¿que año corresponde a cada numero de ley en IMPO?
// Prueba todos los años de un rango amplio para numeros conocidos.
// Uso: node scripts/calibrar-anios.mjs
const BASE = 'https://www.impo.com.uy';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0';

async function probarAnio(numero, anio) {
    const url = BASE + '/bases/leyes/' + numero + '-' + anio;
    try {
        const res = await fetch(url, { headers: { 'User-Agent': UA } });
        if (res.status !== 200) return 0;
        const buf = Buffer.from(await res.arrayBuffer());
        const html = buf.toString('latin1');
        // Contar anclas de articulo, que es la marca fiable
        const anclas = (html.match(/<a\s+name=["']\d+["']\s+id=["']\d+["']\s*><\/a>/gi) || []).length;
        return anclas;
    } catch { return 0; }
}

const conocidas = [19978, 18246, 20381, 19121, 17250, 19889, 16713, 18065];

console.log('=== BUSQUEDA DEL AÑO REAL ===');
for (const n of conocidas) {
    let encontrado = null;
    for (let a = 1990; a <= 2026; a++) {
        const arts = await probarAnio(n, a);
        if (arts > 0) { encontrado = { anio: a, arts }; break; }
        await new Promise(r => setTimeout(r, 100));
    }
    console.log('ley', n, '->', encontrado ? ('año ' + encontrado.anio + ' (' + encontrado.arts + ' arts)') : 'NO ENCONTRADA 1990-2026');
}
