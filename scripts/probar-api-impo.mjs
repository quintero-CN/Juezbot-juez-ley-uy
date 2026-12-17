// Diagnóstico: ¿la API REST de WordPress de IMPO expone las bases?
// Uso: node scripts/probar-api-impo.mjs
const BASE = 'https://www.impo.com.uy';

async function probar(ruta) {
    try {
        const res = await fetch(BASE + ruta, { headers: { Accept: 'application/json' } });
        const txt = await res.text();
        let tipo = 'texto';
        let extra = '';
        try {
            const j = JSON.parse(txt);
            tipo = 'JSON';
            extra = Array.isArray(j) ? 'array[' + j.length + ']' : 'objeto: ' + Object.keys(j).slice(0, 8).join(',');
        } catch { extra = txt.slice(0, 120).replace(/\s+/g, ' '); }
        console.log(res.status, ruta, '->', tipo, '|', extra);
        return { ok: res.ok, txt };
    } catch (e) {
        console.log('ERR', ruta, e.message);
        return { ok: false, txt: '' };
    }
}

console.log('=== RUTAS DE LA API ===');
await probar('/wp-json/');
await probar('/wp-json/wp/v2/types');
await probar('/wp-json/wp/v2/search?search=hurto&per_page=5');
await probar('/wp-json/wp/v2/posts?search=hurto&per_page=3');

console.log('\n=== ¿EXISTE UN BUSCADOR DE BASES? ===');
await probar('/bases/buscar?texto=hurto');
await probar('/bases/leyes/20381-2024');
