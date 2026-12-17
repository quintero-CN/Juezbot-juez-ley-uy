// Prueba del extractor contra una ley real de IMPO.
// Uso: node scripts/probar-extractor.mjs
import { extraerArticulos, extraerTitulo } from './extractor-impo.mjs';

const BASE = 'https://www.impo.com.uy';
const casos = [
    '/bases/codigo-penal/9155-1933',
    '/bases/leyes/18172-2007',
    '/bases/leyes/20381-2024',
];

for (const c of casos) {
    const res = await fetch(BASE + c, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0' },
    });
    const buf = Buffer.from(await res.arrayBuffer());
    const html = buf.toString('latin1');

    const titulo = extraerTitulo(html);
    const arts = extraerArticulos(html);

    console.log('\n=== ' + c + ' ===');
    console.log('status:', res.status, '| bytes:', html.length);
    console.log('titulo:', titulo);
    console.log('articulos extraidos:', arts.length);
    if (arts.length) {
        console.log('primero:', JSON.stringify(arts[0]).slice(0, 220));
        console.log('ultimo :', JSON.stringify(arts[arts.length - 1]).slice(0, 220));
    }
    await new Promise(r => setTimeout(r, 1200));
}
