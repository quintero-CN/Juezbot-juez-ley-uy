// Genera el icono del instalador: una balanza de la justicia en SVG, PNG
// multi-resolución y .ico para Windows.
//
// Uso: node scripts/icono-balanza.mjs
// Salida: assets/icono-balanza.svg, assets/icono-balanza-256.png y
//         assets/icono-balanza.ico (16, 32, 48, 64, 128, 256).
//
// Sin dependencias: el PNG se arma con zlib y el ICO es un contenedor de PNGs.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DIR = path.join(RAIZ, 'assets');

const ORO = [201, 162, 77];
const ORO_CLARO = [232, 199, 122];
const FONDO_A = [22, 32, 48];
const FONDO_B = [10, 15, 24];

// ---------- SVG ----------
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Balanza de la justicia">
  <defs>
    <linearGradient id="fondo" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#16203o" stop-opacity="1"/>
      <stop offset="1" stop-color="#0a0f18"/>
    </linearGradient>
    <linearGradient id="oro" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e8c77a"/>
      <stop offset="1" stop-color="#c9a24d"/>
    </linearGradient>
  </defs>
  <rect x="1" y="1" width="62" height="62" rx="13" fill="#101825"/>
  <rect x="1.8" y="1.8" width="60.4" height="60.4" rx="12.4" fill="none" stroke="#2a3a52" stroke-width="1.2"/>
  <g fill="none" stroke="url(#oro)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
    <line x1="32" y1="12" x2="32" y2="48"/>
    <line x1="12" y1="19" x2="52" y2="19"/>
    <circle cx="32" cy="10" r="2.6" fill="url(#oro)"/>
    <path d="M12 19 L6.5 31 A6.5 6.5 0 0 0 17.5 31 Z"/>
    <path d="M52 19 L46.5 31 A6.5 6.5 0 0 0 57.5 31 Z"/>
    <line x1="21" y1="48" x2="43" y2="48"/>
    <line x1="16.5" y1="54" x2="47.5" y2="54"/>
  </g>
  <line x1="6.5" y1="31" x2="17.5" y2="31" stroke="#e8c77a" stroke-width="2"/>
  <line x1="46.5" y1="31" x2="57.5" y2="31" stroke="#e8c77a" stroke-width="2"/>
</svg>
`.replace('#16203o', '#162030');

// ---------- Pintado por rasterización de primitivas ----------
// Se dibuja a 4x y se promedia (antialias barato) para que el ICO no salga
// con bordes dentados.
const SS = 4;

function nuevoLienzo(n) {
    const px = new Uint8ClampedArray(n * n * 4);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const i = (y * n + x) * 4;
            const t = y / (n - 1);
            const radio = 0.2 * n;
            const dentro = dentroRedondeado(x, y, n, radio);
            if (!dentro) continue;
            px[i] = FONDO_A[0] + (FONDO_B[0] - FONDO_A[0]) * t;
            px[i + 1] = FONDO_A[1] + (FONDO_B[1] - FONDO_A[1]) * t;
            px[i + 2] = FONDO_A[2] + (FONDO_B[2] - FONDO_A[2]) * t;
            px[i + 3] = 255;
        }
    }
    return px;
}

function dentroRedondeado(x, y, n, r) {
    const mx = Math.min(x, n - 1 - x);
    const my = Math.min(y, n - 1 - y);
    if (mx >= r || my >= r) return true;
    const dx = r - mx;
    const dy = r - my;
    return dx * dx + dy * dy <= r * r;
}

function mezclar(px, n, x, y, color, alfa) {
    if (x < 0 || y < 0 || x >= n || y >= n || alfa <= 0) return;
    const i = (y * n + x) * 4;
    if (px[i + 3] === 0) return;
    const a = Math.min(1, alfa);
    px[i] = px[i] * (1 - a) + color[0] * a;
    px[i + 1] = px[i + 1] * (1 - a) + color[1] * a;
    px[i + 2] = px[i + 2] * (1 - a) + color[2] * a;
}

function trazo(px, n, x1, y1, x2, y2, grosor, color) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const largo = Math.hypot(dx, dy) || 1;
    const pasos = Math.ceil(largo * 2);
    const r = grosor / 2;
    for (let s = 0; s <= pasos; s++) {
        const t = s / pasos;
        const cx = x1 + dx * t;
        const cy = y1 + dy * t;
        for (let oy = -Math.ceil(r); oy <= Math.ceil(r); oy++) {
            for (let ox = -Math.ceil(r); ox <= Math.ceil(r); ox++) {
                const d = Math.hypot(ox, oy);
                if (d > r) continue;
                mezclar(px, n, Math.round(cx + ox), Math.round(cy + oy), color, 1 - Math.max(0, d - (r - 1)));
            }
        }
    }
}

function relleno(px, n, x0, y0, x1, y1, color) {
    for (let y = Math.round(y0); y <= Math.round(y1); y++) {
        for (let x = Math.round(x0); x <= Math.round(x1); x++) mezclar(px, n, x, y, color, 1);
    }
}

function semicirculo(px, n, cx, cy, r, color) {
    for (let y = Math.round(cy); y <= Math.round(cy + r); y++) {
        for (let x = Math.round(cx - r); x <= Math.round(cx + r); x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (d <= r) mezclar(px, n, x, y, color, 1);
        }
    }
}

function dibujar(n) {
    const px = nuevoLienzo(n);
    const u = n / 64;              // unidad SVG -> píxeles
    const g = Math.max(1, 2.6 * u * 0.72);

    // Mástil, travesaño, plato y base.
    trazo(px, n, 32 * u, 12 * u, 32 * u, 48 * u, g, ORO);
    trazo(px, n, 12 * u, 19 * u, 52 * u, 19 * u, g, ORO);
    trazo(px, n, 21 * u, 48 * u, 43 * u, 48 * u, g, ORO);
    trazo(px, n, 16.5 * u, 54 * u, 47.5 * u, 54 * u, g, ORO);

    // Perilla superior.
    semicirculo(px, n, 32 * u, 10 * u, 2.6 * u, ORO_CLARO);
    semicirculo(px, n, 32 * u, 10 * u, 1.2 * u, ORO);

    // Cazoletas: cuenco + borde.
    for (const [cx, ancho] of [[12, 5.5], [52, 5.5]]) {
        const ccx = cx * u;
        const radio = ancho * u;
        const cy = 25.5 * u;
        for (let y = Math.round(cy - radio); y <= Math.round(cy + radio); y++) {
            const t = (y - cy) / radio;
            if (t < -0.45 || t > 1) continue;
            const semi = radio * Math.sqrt(Math.max(0, 1 - t * t));
            for (let x = Math.round(ccx - semi); x <= Math.round(ccx + semi); x++) {
                mezclar(px, n, x, y, ORO, 0.92);
            }
        }
        trazo(px, n, (cx - ancho) * u, 31 * u, (cx + ancho) * u, 31 * u, g * 0.7, ORO_CLARO);
        trazo(px, n, cx * u, 19 * u, (cx - ancho * 0.75) * u, (31 - ancho * 0.55) * u, g * 0.5, ORO);
        trazo(px, n, cx * u, 19 * u, (cx + ancho * 0.75) * u, (31 - ancho * 0.55) * u, g * 0.5, ORO);
    }

    return px;
}

function reducir(px, n, objetivo) {
    const salida = new Uint8ClampedArray(objetivo * objetivo * 4);
    const factor = n / objetivo;
    for (let y = 0; y < objetivo; y++) {
        for (let x = 0; x < objetivo; x++) {
            let r = 0, gg = 0, b = 0, a = 0, cuenta = 0;
            for (let sy = Math.floor(y * factor); sy < Math.floor((y + 1) * factor); sy++) {
                for (let sx = Math.floor(x * factor); sx < Math.floor((x + 1) * factor); sx++) {
                    const i = (sy * n + sx) * 4;
                    const alfa = px[i + 3] / 255;
                    r += px[i] * alfa;
                    gg += px[i + 1] * alfa;
                    b += px[i + 2] * alfa;
                    a += alfa;
                    cuenta++;
                }
            }
            const i = (y * objetivo + x) * 4;
            if (a > 0) {
                salida[i] = r / a;
                salida[i + 1] = gg / a;
                salida[i + 2] = b / a;
            }
            salida[i + 3] = Math.round((a / cuenta) * 255);
        }
    }
    return salida;
}

// ---------- PNG ----------
function crc32(buf) {
    let c;
    const tabla = crc32.tabla || (crc32.tabla = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            t[n] = c >>> 0;
        }
        return t;
    })());
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) crc = tabla[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

function chunk(tipo, datos) {
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(datos.length, 0);
    const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(cuerpo), 0);
    return Buffer.concat([largo, cuerpo, crc]);
}

function aPng(px, n) {
    const filas = Buffer.alloc((n * 4 + 1) * n);
    let p = 0;
    for (let y = 0; y < n; y++) {
        filas[p++] = 0;
        for (let x = 0; x < n; x++) {
            const i = (y * n + x) * 4;
            filas[p++] = px[i];
            filas[p++] = px[i + 1];
            filas[p++] = px[i + 2];
            filas[p++] = px[i + 3];
        }
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(n, 0);
    ihdr.writeUInt32BE(n, 4);
    ihdr[8] = 8;   // bits por canal
    ihdr[9] = 6;   // RGBA
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(filas, { level: 9 })),
        chunk('IEND', Buffer.alloc(0))
    ]);
}

// ---------- ICO ----------
function aIco(entradas) {
    const cabecera = Buffer.alloc(6);
    cabecera.writeUInt16LE(0, 0);
    cabecera.writeUInt16LE(1, 2);
    cabecera.writeUInt16LE(entradas.length, 4);

    const directorio = Buffer.alloc(16 * entradas.length);
    let offset = 6 + directorio.length;
    entradas.forEach((e, i) => {
        const b = i * 16;
        directorio[b] = e.n >= 256 ? 0 : e.n;
        directorio[b + 1] = e.n >= 256 ? 0 : e.n;
        directorio[b + 2] = 0;
        directorio[b + 3] = 0;
        directorio.writeUInt16LE(1, b + 4);
        directorio.writeUInt16LE(32, b + 6);
        directorio.writeUInt32LE(e.png.length, b + 8);
        directorio.writeUInt32LE(offset, b + 12);
        offset += e.png.length;
    });

    return Buffer.concat([cabecera, directorio, ...entradas.map((e) => e.png)]);
}

function main() {
    fs.mkdirSync(DIR, { recursive: true });

    const rutaSvg = path.join(DIR, 'icono-balanza.svg');
    fs.writeFileSync(rutaSvg, SVG, 'utf8');

    const grande = 256 * SS;
    const maestro = dibujar(grande);

    const tamanos = [16, 32, 48, 64, 128, 256];
    const entradas = tamanos.map((n) => ({ n, png: aPng(reducir(maestro, grande, n), n) }));

    const rutaPng = path.join(DIR, 'icono-balanza-256.png');
    fs.writeFileSync(rutaPng, entradas[entradas.length - 1].png);

    const rutaIco = path.join(DIR, 'icono-balanza.ico');
    fs.writeFileSync(rutaIco, aIco(entradas));

    console.log('Icono generado:');
    for (const r of [rutaSvg, rutaPng, rutaIco]) {
        console.log('  ' + path.relative(RAIZ, r).replace(/\\/g, '/') + '  ' + (fs.statSync(r).size / 1024).toFixed(1) + ' KB');
    }
    console.log('  ICO con ' + tamanos.join(', ') + ' px');
}

main();
