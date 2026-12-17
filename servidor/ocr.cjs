// ocr.cjs — Motor OCR local (tesseract.js) para leer imágenes y escaneos.
//
// Convierte una foto, captura o escaneo en TEXTO, de modo que CUALQUIER modelo
// (aunque no tenga visión) puede leer el documento. Todo pasa en esta máquina:
// no se manda la imagen a internet ni se escribe nada en disco.
//
// Datos de idioma: servidor/tessdata/{spa,eng}.traineddata.gz
//   → si faltan: npm run ocr:instalar
//
// Uso:
//   const ocr = require('./ocr.cjs');
//   if (ocr.disponible()) { const r = await ocr.reconocer(bufferPng); r.texto, r.confianza }

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DIR_DATOS = path.join(__dirname, 'tessdata');
const IDIOMAS_PREFERIDOS = ['spa', 'eng'];
const MAX_BYTES_IMAGEN = 12 * 1024 * 1024;
const MAX_CARACTERES = 60000;
const TIMEOUT_MS = Math.max(5000, Number(process.env.OCR_TIMEOUT_MS) || 120000);

let motor = null; // promesa → { worker, idiomas }
let cola = Promise.resolve();
// El motor es un proceso hijo: se apaga solo tras un rato sin uso.
const INACTIVO_MS = Math.max(10000, Number(process.env.OCR_INACTIVO_MS) || 90000);
let relojInactivo = null;

function programarApagado() {
    if (relojInactivo) clearTimeout(relojInactivo);
    relojInactivo = setTimeout(() => {
        relojInactivo = null;
        apagarMotor();
    }, INACTIVO_MS);
    // no debe impedir que el proceso (servidor o prueba) termine
    if (relojInactivo && typeof relojInactivo.unref === 'function') relojInactivo.unref();
}

/** Idiomas con datos de idioma presentes en servidor/tessdata. */
function idiomasDisponibles() {
    return IDIOMAS_PREFERIDOS.filter((id) => {
        try {
            return fs.statSync(path.join(DIR_DATOS, id + '.traineddata.gz')).size > 100000;
        } catch (e) {
            return false;
        }
    });
}

/** Devuelve el motivo por el que el OCR no se puede usar ('' si está listo). */
function motivoNoDisponible() {
    try {
        require.resolve('tesseract.js');
    } catch (e) {
        return 'El motor OCR no está instalado. Ejecuta «npm install» en la carpeta de la app.';
    }
    if (!idiomasDisponibles().length) {
        return 'Faltan los datos de idioma del OCR. Ejecuta «npm run ocr:instalar» en la carpeta de la app.';
    }
    return '';
}

function disponible() {
    return !motivoNoDisponible();
}

function estado() {
    const motivo = motivoNoDisponible();
    return {
        disponible: !motivo,
        motor: 'tesseract.js',
        idiomas: idiomasDisponibles(),
        motivo: motivo || 'listo'
    };
}

/** ¿Los bytes son una imagen reconocible? (por cabecera, no por extensión) */
function esImagenPorBytes(buf) {
    if (!buf || buf.length < 12) return false;
    const b = buf;
    // PNG
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return true;
    // JPEG
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true;
    // GIF
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return true;
    // BMP
    if (b[0] === 0x42 && b[1] === 0x4d) return true;
    // WEBP: RIFF....WEBP
    if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
        b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return true;
    // TIFF
    if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0x00) ||
        (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x00 && b[3] === 0x2a)) return true;
    return false;
}

async function cargarMotor() {
    if (motor) return motor;
    motor = (async () => {
        let Tesseract;
        try {
            Tesseract = require('tesseract.js');
        } catch (e) {
            throw new Error('El motor OCR no está instalado. Ejecuta «npm install» en la carpeta de la app.');
        }
        const idiomas = idiomasDisponibles();
        if (!idiomas.length) {
            throw new Error('Faltan los datos de idioma del OCR. Ejecuta «npm run ocr:instalar» en la carpeta de la app.');
        }
        const worker = await Tesseract.createWorker(idiomas.join('+'), 1, {
            langPath: DIR_DATOS,
            gzip: true,
            cacheMethod: 'none',
            logger: () => {},
            errorHandler: () => {}
        });
        return { worker, idiomas };
    })();
    try {
        return await motor;
    } catch (e) {
        motor = null;
        throw e;
    }
}

async function apagarMotor() {
    if (relojInactivo) {
        clearTimeout(relojInactivo);
        relojInactivo = null;
    }
    const m = motor;
    motor = null;
    if (!m) return;
    try {
        const { worker } = await m;
        if (worker && typeof worker.terminate === 'function') await worker.terminate();
    } catch (e) {
        /* nada */
    }
}

/** Serializa los reconocimientos: un solo worker atiende uno a la vez. */
function enCola(tarea) {
    const siguiente = cola.then(tarea, tarea);
    cola = siguiente.catch(() => {});
    return siguiente;
}

function conTiempoLimite(promesa, ms) {
    let reloj = null;
    const limite = new Promise((_, rechazar) => {
        reloj = setTimeout(() => rechazar(new Error('TIMEOUT_OCR')), ms);
    });
    return Promise.race([promesa, limite]).finally(() => clearTimeout(reloj));
}

/** Limpia el texto que devuelve Tesseract (espacios, páginas vacías, guiones). */
function limpiarTextoOcr(s) {
    return String(s || '')
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        // une palabras cortadas a fin de línea: "jurispru-\ndencia" → "jurisprudencia"
        .replace(/([a-záéíóúüñ])-\n([a-záéíóúüñ])/gi, '$1$2')
        .replace(/\u0000/g, '')
        .trim();
}

/**
 * Reconoce el texto de una imagen.
 * @param {Buffer|Uint8Array} imagen bytes de la imagen (PNG, JPEG, BMP, TIFF, WEBP, GIF)
 * @param {{ idioma?: string }} [opciones]
 * @returns {Promise<{texto:string, confianza:number, avisos:string[], idiomas:string[]}>}
 */
async function reconocer(imagen, opciones = {}) {
    const motivo = motivoNoDisponible();
    if (motivo) throw new Error(motivo);
    if (!imagen || !imagen.length) throw new Error('La imagen está vacía.');
    const buf = Buffer.isBuffer(imagen) ? imagen : Buffer.from(imagen);
    if (buf.length > MAX_BYTES_IMAGEN) {
        throw new Error('La imagen supera ' + Math.round(MAX_BYTES_IMAGEN / (1024 * 1024)) + ' MB: redúcela o divídela.');
    }
    if (!esImagenPorBytes(buf)) {
        throw new Error('El archivo no parece una imagen válida (PNG, JPEG, BMP, TIFF, WEBP o GIF).');
    }
    return enCola(async () => {
        const { worker, idiomas } = await cargarMotor();
        let resultado;
        try {
            resultado = await conTiempoLimite(worker.recognize(buf), TIMEOUT_MS);
        } catch (e) {
            if (e && e.message === 'TIMEOUT_OCR') {
                await apagarMotor();
                throw new Error('El OCR tardó demasiado (' + Math.round(TIMEOUT_MS / 1000) + ' s) con esta imagen. Prueba con una imagen más pequeña o con más contraste.');
            }
            throw e;
        }
        const data = (resultado && resultado.data) || {};
        let texto = limpiarTextoOcr(data.text);
        const confianza = Math.round(Number(data.confidence) || 0);
        const avisos = [];
        if (texto.length > MAX_CARACTERES) {
            texto = texto.slice(0, MAX_CARACTERES);
            avisos.push('El texto reconocido se recortó a ' + MAX_CARACTERES.toLocaleString('es-UY') + ' caracteres.');
        }
        if (texto && confianza && confianza < 55) {
            avisos.push('El OCR leyó la imagen con confianza baja (' + confianza + '%). Revisa el texto o adjunta una imagen más nítida.');
        }
        programarApagado();
        return { texto, confianza, avisos, idiomas };
    });
}

module.exports = {
    disponible,
    estado,
    motivoNoDisponible,
    reconocer,
    esImagenPorBytes,
    idiomasDisponibles,
    apagarMotor,
    MAX_BYTES_IMAGEN,
    MAX_CARACTERES,
    DIR_DATOS
};
