// imagen-ocr-prueba.mjs — Genera una imagen PNG con texto (sin dependencias externas).
// Sirve para probar el motor OCR de forma determinista y repetible:
//   const { pngConTexto } = await import('./imagen-ocr-prueba.mjs');
//   const png = pngConTexto('HURTO 1234');
//
// Dibuja con una fuente bitmap 5x7 escalada, sobre fondo blanco y tinta negra.
import zlib from 'node:zlib';

const GLIFOS = {
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
    H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
    J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
    K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
    X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
    7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100']
};

function tablaCrc() {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    }
    return t;
}
const CRC = tablaCrc();

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

function bloque(tipo, datos) {
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(datos.length, 0);
    const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(cuerpo), 0);
    return Buffer.concat([largo, cuerpo, crc]);
}

/** PNG en escala de grises con el texto dibujado. */
export function pngConTexto(texto, opciones = {}) {
    const escala = Math.max(2, Number(opciones.escala) || 9);
    const margen = 24;
    const textoLimpio = String(texto || '').toUpperCase();
    const ancho = margen * 2 + textoLimpio.length * (5 + 1) * escala;
    const alto = margen * 2 + 7 * escala;

    // 1 = fondo blanco, 0 = tinta negra
    const pix = new Uint8Array(ancho * alto).fill(255);
    for (let i = 0; i < textoLimpio.length; i++) {
        const g = GLIFOS[textoLimpio[i]];
        if (!g) continue;
        const x0 = margen + i * 6 * escala;
        for (let fila = 0; fila < 7; fila++) {
            for (let col = 0; col < 5; col++) {
                if (g[fila][col] !== '1') continue;
                for (let dy = 0; dy < escala; dy++) {
                    for (let dx = 0; dx < escala; dx++) {
                        const x = x0 + col * escala + dx;
                        const y = margen + fila * escala + dy;
                        if (x < ancho && y < alto) pix[y * ancho + x] = 0;
                    }
                }
            }
        }
    }

    const crudo = Buffer.alloc((ancho + 1) * alto);
    for (let y = 0; y < alto; y++) {
        crudo[y * (ancho + 1)] = 0; // filtro 0
        Buffer.from(pix.buffer, pix.byteOffset + y * ancho, ancho).copy(crudo, y * (ancho + 1) + 1);
    }

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(ancho, 0);
    ihdr.writeUInt32BE(alto, 4);
    ihdr[8] = 8;  // 8 bits por muestra
    ihdr[9] = 0;  // escala de grises
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        bloque('IHDR', ihdr),
        bloque('IDAT', zlib.deflateSync(crudo, { level: 9 })),
        bloque('IEND', Buffer.alloc(0))
    ]);
}

/**
 * Misma imagen de texto, pero en RGBA (para codificarla como JPEG con jpeg-js).
 * @returns {{ ancho:number, alto:number, datos:Uint8Array }} datos = RGBA de 4 bytes por píxel
 */
export function rgbaConTexto(texto, opciones = {}) {
    const escala = Math.max(2, Number(opciones.escala) || 9);
    const margen = 24;
    const textoLimpio = String(texto || '').toUpperCase();
    const ancho = margen * 2 + textoLimpio.length * (5 + 1) * escala;
    const alto = margen * 2 + 7 * escala;
    const gris = new Uint8Array(ancho * alto).fill(255);
    for (let i = 0; i < textoLimpio.length; i++) {
        const g = GLIFOS[textoLimpio[i]];
        if (!g) continue;
        const x0 = margen + i * 6 * escala;
        for (let fila = 0; fila < 7; fila++) {
            for (let col = 0; col < 5; col++) {
                if (g[fila][col] !== '1') continue;
                for (let dy = 0; dy < escala; dy++) {
                    for (let dx = 0; dx < escala; dx++) {
                        const x = x0 + col * escala + dx;
                        const y = margen + fila * escala + dy;
                        if (x < ancho && y < alto) gris[y * ancho + x] = 0;
                    }
                }
            }
        }
    }
    const datos = new Uint8Array(ancho * alto * 4);
    for (let i = 0; i < gris.length; i++) {
        const v = gris[i];
        datos[i * 4] = v;
        datos[i * 4 + 1] = v;
        datos[i * 4 + 2] = v;
        datos[i * 4 + 3] = 255;
    }
    return { ancho, alto, datos };
}
