// instalar-ocr.mjs — Descarga los datos de idioma del OCR (tesseract.js) a servidor/tessdata.
//   + spa + eng → así las fotos/escaneos se leen en español aunque el servidor no tenga internet.
// Uso: npm run ocr:instalar
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESTINO = path.join(RAIZ, 'servidor', 'tessdata');
const IDIOMAS = ['spa', 'eng'];
const BASE = process.env.OCR_TESSDATA_URL || 'https://tessdata.projectnaptha.com/4.0.0';

function peso(p) {
    try {
        return fs.statSync(p).size;
    } catch (e) {
        return 0;
    }
}

fs.mkdirSync(DESTINO, { recursive: true });
let fallos = 0;
for (const idioma of IDIOMAS) {
    const destino = path.join(DESTINO, idioma + '.traineddata.gz');
    const ya = peso(destino);
    if (ya > 100000) {
        console.log('OK   ' + idioma + ': ya estaba (' + Math.round(ya / 1024) + ' kB)');
        continue;
    }
    const url = BASE + '/' + idioma + '.traineddata.gz';
    try {
        console.log('Descargando ' + url + ' …');
        const r = await fetch(url);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 100000 || buf[0] !== 0x1f || buf[1] !== 0x8b) throw new Error('el archivo recibido no es gzip válido');
        fs.writeFileSync(destino, buf);
        console.log('OK   ' + idioma + ': ' + Math.round(buf.length / 1024) + ' kB');
    } catch (e) {
        fallos++;
        console.error('FALLA ' + idioma + ': ' + (e.message || e));
    }
}
if (fallos) {
    console.error('No se pudieron descargar ' + fallos + ' idioma(s). El OCR funcionará con lo que ya haya en servidor/tessdata.');
    process.exit(1);
}
console.log('Motor OCR listo en servidor/tessdata (' + IDIOMAS.join(' + ') + ').');
