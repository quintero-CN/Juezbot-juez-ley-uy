// ¿IMPO bloquea por rate-limit? Miro status HTTP crudo, sin interpretar.
// Uso: node scripts/diagnostico-bloqueo.mjs
const BASE = 'https://www.impo.com.uy';

const casos = [
    '/bases/leyes/20381-2024',
    '/bases/leyes/19978-2021',
    '/bases/leyes/18172-2007',
    '/bases/codigo-penal/9155-1933',
];

console.log('=== STATUS CRUDO ===');
for (const c of casos) {
    try {
        const res = await fetch(BASE + c, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml',
                'Accept-Language': 'es-UY,es;q=0.9',
            },
        });
        const txt = await res.text();
        const arts = (txt.match(/Art[ií]culo\s+\d+/gi) || []).length;
        const titulo = (txt.match(/<title>([^<]*)<\/title>/i) || [])[1] || '(sin título)';
        console.log(res.status, c);
        console.log('    bytes:', txt.length, '| arts:', arts, '| title:', titulo.slice(0, 90));
    } catch (e) {
        console.log('ERR', c, e.message);
    }
    await new Promise(r => setTimeout(r, 1500)); // cortesía: 1.5s entre peticiones
}
