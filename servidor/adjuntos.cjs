// adjuntos.cjs — Extracción de texto de archivos adjuntos del chat (lado servidor).
//
// Es el respaldo robusto de js/adjuntos.js cuando el navegador no tiene
// DecompressionStream o cuando conviene usar bibliotecas de Node:
//   - jszip    → DOCX, ODT, XLSX, ZIP (recursivo)
//   - mammoth  → DOCX con formato complejo
//   - zlib     → PDF básico (flujos FlateDecode)
//   - OCR      → imágenes (foto, captura, escaneo) → texto, con tesseract.js
//   - texto/RTF/HTML/CSV/JSON → lectura directa
//
// Todo se hace en memoria a partir de { nombre, base64 }. No se escribe nada
// en disco ni se manda nada a internet.

const path = require('node:path');
const zlib = require('node:zlib');
const ocr = require('./ocr.cjs');

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_CARACTERES = 60000;
const MAX_DESCOMPRIMIDO = 40 * 1024 * 1024;
const MAX_ENTRADAS = 500;
const MAX_PROFUNDIDAD = 2;

const EXTS_TEXTO = new Set([
    'txt', 'text', 'md', 'markdown', 'csv', 'tsv', 'json', 'log', 'yml', 'yaml',
    'ini', 'cfg', 'conf', 'sql', 'srt', 'vtt', 'tex', 'toml', 'env', 'properties',
    'nfo', 'js', 'mjs', 'cjs', 'ts', 'css', 'py', 'java', 'c', 'h', 'cpp', 'cs',
    'rb', 'php', 'sh', 'bat', 'ps1'
]);
const EXTS_HTML = new Set(['html', 'htm', 'xhtml', 'xml', 'svg']);
const EXTS_RTF = new Set(['rtf']);
const EXTS_PDF = new Set(['pdf']);
const EXTS_ZIP = new Set(['zip']);
const EXTS_DOCX = new Set(['docx']);
const EXTS_ODT = new Set(['odt']);
const EXTS_XLSX = new Set(['xlsx']);
const EXTS_VIEJOS = new Set(['doc', 'xls', 'ppt', 'wps']);
const EXTS_IMAGEN = new Set(['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'tif', 'tiff']);
const MAX_IMAGENES_OCR = 4; // tope de imágenes a reconocer por archivo/ZIP
const EXTS_IGNORAR = new Set([
    'ico', 'mp3', 'mp4', 'avi', 'mov',
    'exe', 'dll', 'bin', 'woff', 'woff2', 'ttf', 'otf', 'db', 'sqlite'
]);

function extDe(nombre) {
    const m = /\.([a-z0-9]+)$/i.exec(String(nombre || '').trim());
    return m ? m[1].toLowerCase() : '';
}

function cp(n) {
    try {
        return String.fromCodePoint(n);
    } catch (e) {
        return '';
    }
}

function decodificarEntidades(s) {
    return String(s)
        .replace(/&#x([0-9a-f]+);/gi, (_, h) => cp(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d) => cp(Number(d)))
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');
}

function bytesATexto(buf) {
    if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
        return buf.subarray(2).toString('utf16le');
    }
    if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
        // UTF-16BE: se intercambian los pares de bytes
        const b = Buffer.from(buf.subarray(2));
        for (let i = 0; i + 1 < b.length; i += 2) {
            const t = b[i];
            b[i] = b[i + 1];
            b[i + 1] = t;
        }
        return b.toString('utf16le');
    }
    return buf.toString('utf8').replace(/^\uFEFF/, '');
}

function pareceTexto(buf) {
    const n = Math.min(buf.length, 4096);
    let control = 0;
    for (let i = 0; i < n; i++) {
        const b = buf[i];
        if (b === 0) return false;
        if (b < 9 || (b > 13 && b < 32)) control++;
    }
    return control / Math.max(1, n) < 0.08;
}

function textoHtml(html) {
    let s = String(html);
    s = s.replace(/<!--[\s\S]*?-->/g, ' ');
    s = s.replace(/<(script|style|head)\b[\s\S]*?<\/\1\s*>/gi, ' ');
    s = s.replace(/<\/?(p|div|br|li|tr|h[1-6]|section|article|header|footer|title|table|ul|ol|blockquote)\b[^>]*>/gi, '\n');
    s = s.replace(/<[^>]+>/g, ' ');
    return decodificarEntidades(s);
}

/** RTF → texto, mismo criterio que js/adjuntos.js. */
function textoRtf(rtf) {
    const saltar = new Set([
        'fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'footer',
        'listtable', 'listoverridetable', 'rsidtbl', 'generator', 'xmlnstbl', 'themedata',
        'colorschememapping', 'latentstyles', 'datastore', 'fldinst', 'filetbl', 'revtbl'
    ]);
    let out = '';
    const pila = [];
    let omitir = false;
    let i = 0;
    const n = rtf.length;
    while (i < n) {
        const ch = rtf[i];
        if (ch === '{') {
            pila.push(omitir);
            i++;
            if (rtf[i] === '\\' && rtf[i + 1] === '*') {
                omitir = true;
                i += 2;
            }
            continue;
        }
        if (ch === '}') {
            omitir = pila.length ? pila.pop() : false;
            i++;
            continue;
        }
        if (ch === '\\') {
            const sig = rtf[i + 1];
            if (sig === undefined) break;
            if (sig === "'") {
                const hex = rtf.slice(i + 2, i + 4);
                if (!omitir && /^[0-9a-f]{2}$/i.test(hex)) out += String.fromCharCode(parseInt(hex, 16));
                i += 4;
                continue;
            }
            if (sig === '\\' || sig === '{' || sig === '}') {
                if (!omitir) out += sig;
                i += 2;
                continue;
            }
            if (sig === '~') {
                if (!omitir) out += ' ';
                i += 2;
                continue;
            }
            if (sig === '*' || sig === '\n' || sig === '\r') {
                omitir = true;
                i += 2;
                continue;
            }
            let j = i + 1;
            while (j < n && /[a-z]/i.test(rtf[j])) j++;
            const palabra = rtf.slice(i + 1, j);
            let num = '';
            if (rtf[j] === '-') {
                num += '-';
                j++;
            }
            while (j < n && /[0-9]/.test(rtf[j])) num += rtf[j++];
            if (rtf[j] === ' ') j++;
            if (saltar.has(palabra)) omitir = true;
            if (!omitir) {
                if (palabra === 'par' || palabra === 'line' || palabra === 'sect' || palabra === 'page') out += '\n';
                else if (palabra === 'tab') out += '\t';
                else if (palabra === 'u' && num) {
                    const code = Number(num);
                    out += cp(code < 0 ? code + 65536 : code);
                    if (rtf[j] === '?') j++;
                }
            }
            i = j;
            continue;
        }
        if (ch === '\r' || ch === '\n') {
            i++;
            continue;
        }
        if (!omitir) out += ch;
        i++;
    }
    return out;
}

// ---------------------------------------------------------------- PDF

function limpiarPdfCadena(s) {
    let out = '';
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c !== '\\') {
            const code = c.charCodeAt(0);
            out += code < 32 && code !== 9 && code !== 10 && code !== 13 ? ' ' : c;
            continue;
        }
        const sig = s[++i];
        if (sig === undefined) break;
        if (sig === 'n') out += '\n';
        else if (sig === 'r') out += '\r';
        else if (sig === 't') out += '\t';
        else if (sig === 'b' || sig === 'f') out += ' ';
        else if (sig === '(' || sig === ')' || sig === '\\') out += sig;
        else if (sig === '\n' || sig === '\r') {
            if (sig === '\r' && s[i + 1] === '\n') i++;
        } else if (sig >= '0' && sig <= '7') {
            let oct = sig;
            for (let k = 0; k < 2 && s[i + 1] >= '0' && s[i + 1] <= '7'; k++) oct += s[++i];
            out += String.fromCharCode(parseInt(oct, 8));
        } else out += sig;
    }
    return out;
}

function textoDeArrayTJ(contenido) {
    let out = '';
    const re = /\(((?:\\.|[^\\()])*)\)|(-?\d+(?:\.\d+)?)/g;
    let m;
    while ((m = re.exec(contenido))) {
        if (m[1] !== undefined) out += limpiarPdfCadena(m[1]);
        else if (Number(m[2]) < -180) out += ' ';
    }
    return out;
}

function textoDeFlujoPdf(flujo) {
    let out = '';
    const re = /\(((?:\\.|[^\\()])*)\)|\[((?:[^\[\]]|\\.)*)\]\s*TJ|\b(T\*|Td|TD|ET)\b/g;
    let m;
    while ((m = re.exec(flujo))) {
        if (m[1] !== undefined) out += limpiarPdfCadena(m[1]);
        else if (m[2] !== undefined) out += textoDeArrayTJ(m[2]);
        else out += '\n';
    }
    return out;
}

function buscarInicioStream(bruto, desde) {
    let p = desde;
    for (;;) {
        const i = bruto.indexOf('stream', p);
        if (i < 0) return -1;
        const ant = i > 0 ? bruto[i - 1] : '\n';
        const sig = bruto[i + 6];
        if ((ant === '\n' || ant === '\r' || ant === '>' || ant === ' ' || ant === ']') && (sig === '\r' || sig === '\n')) return i;
        p = i + 6;
    }
}

// ---------------------------------------------------------------- OCR (imágenes)

/**
 * Lee una imagen con el motor OCR local y devuelve el texto encontrado.
 * Lanza si el OCR no está disponible: el llamador decide qué aviso dar.
 */
async function textoDeImagen(buf, avisos) {
    const r = await ocr.reconocer(buf);
    for (const a of r.avisos || []) avisos.push(a);
    return r.texto || '';
}

/** Aviso único y claro cuando el OCR no se puede usar. */
function avisoOcrNoDisponible(avisos, motivo) {
    const texto = motivo || ocr.motivoNoDisponible();
    if (texto && !avisos.includes(texto)) avisos.push(texto);
}

/**
 * PDF escaneado: cuando el PDF no trae capa de texto, se sacan las imágenes
 * JPEG embebidas (/DCTDecode) y se pasa cada una por OCR.
 */
async function textoPdfEscaneado(buf, avisos) {
    if (!ocr.disponible()) {
        avisoOcrNoDisponible(avisos);
        return '';
    }
    const bruto = buf.toString('latin1');
    let pos = 0;
    let salida = '';
    let vistas = 0;
    while (vistas < MAX_IMAGENES_OCR && salida.length < MAX_CARACTERES) {
        const ini = bruto.indexOf('\xff\xd8\xff', pos);
        if (ini < 0) break;
        const finJpeg = bruto.indexOf('\xff\xd9', ini);
        if (finJpeg < 0) break;
        pos = finJpeg + 2;
        const jpeg = buf.subarray(ini, finJpeg + 2);
        if (jpeg.length < 4000) continue; // iconos y adornos
        vistas++;
        try {
            avisos.push('El PDF es una imagen escaneada: se leyó con OCR (puede tener errores).');
            const t = await textoDeImagen(jpeg, avisos);
            if (t.trim()) salida += t + '\n';
        } catch (e) {
            avisos.push('No se pudo aplicar OCR a una página escaneada del PDF: ' + e.message);
        }
    }
    if (vistas === 0) {
        avisos.push('El PDF no tiene texto seleccionable ni imágenes JPEG para OCR. Si podés, exportalo como DOCX o pegá el texto.');
    }
    return salida;
}

async function textoPdf(buf, avisos) {
    const bruto = buf.toString('latin1');
    if (/\/Encrypt\b/.test(bruto.slice(0, Math.min(bruto.length, 8192)))) {
        avisos.push('El PDF está protegido con contraseña: no se puede leer su texto. Prueba con TXT/DOCX o pega el texto.');
        return '';
    }
    let pos = 0;
    let salida = '';
    let flujos = 0;
    while (salida.length < MAX_CARACTERES * 1.2) {
        const s = buscarInicioStream(bruto, pos);
        if (s < 0) break;
        let ini = s + 6;
        if (bruto[ini] === '\r') ini++;
        if (bruto[ini] === '\n') ini++;
        const fin = bruto.indexOf('endstream', ini);
        if (fin < 0) break;
        pos = fin + 9;
        const dic = bruto.slice(Math.max(0, s - 900), s);
        if (/\/Subtype\s*\/Image|\/DCTDecode|\/JPXDecode/.test(dic)) continue;
        // Corte exacto por /Length o quitando blancos finales: un \n extra
        // antes de «endstream» rompe la descompresión.
        let finDatos = fin;
        const mLen = dic.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
        if (mLen) {
            const n = Number(mLen[1]);
            if (n > 0 && ini + n <= fin + 2) finDatos = ini + n;
        }
        while (finDatos > ini) {
            const ultimo = buf[finDatos - 1];
            if (ultimo === 10 || ultimo === 13 || ultimo === 32) finDatos--;
            else break;
        }
        const datos = buf.subarray(ini, finDatos);
        let flujo = null;
        if (/\/FlateDecode/.test(dic)) {
            try {
                flujo = zlib.inflateSync(datos).toString('latin1');
            } catch (e) {
                try {
                    flujo = zlib.inflateRawSync(datos).toString('latin1');
                } catch (e2) {
                    continue;
                }
            }
        } else if (/\/Filter\b/.test(dic)) {
            continue;
        } else {
            flujo = datos.toString('latin1');
        }
        flujos++;
        const t = textoDeFlujoPdf(flujo);
        if (t.trim()) salida += t + '\n';
    }
    if (flujos && salida.replace(/\s+/g, '').length >= 15) return salida;
    // Sin capa de texto: puede ser un escaneo → OCR sobre las imágenes embebidas.
    const escaneado = await textoPdfEscaneado(buf, avisos);
    if (escaneado.trim()) return escaneado;
    if (!avisos.some((a) => /PDF/.test(a))) {
        avisos.push('No se pudo extraer texto del PDF (puede ser una imagen escaneada). Prueba con TXT/DOCX o pega el texto.');
    }
    return '';
}

// ---------------------------------------------------------------- OOXML / ZIP

function cargarJszip() {
    try {
        return require('jszip');
    } catch (e) {
        return null;
    }
}

function cargarMammoth() {
    try {
        return require('mammoth');
    } catch (e) {
        return null;
    }
}

function xmlWordATexto(xml) {
    let s = String(xml);
    s = s.replace(/<w:tab\b[^>]*\/>/g, '\t');
    s = s.replace(/<w:br\b[^>]*\/>/g, '\n');
    s = s.replace(/<w:cr\b[^>]*\/>/g, '\n');
    s = s.replace(/<\/w:p>/g, '\n');
    s = s.replace(/<[^>]+>/g, '');
    return decodificarEntidades(s);
}

async function textoDocx(buf, avisos) {
    const mammoth = cargarMammoth();
    if (mammoth) {
        try {
            const r = await mammoth.extractRawText({ buffer: buf });
            const t = String(r && r.value ? r.value : '').trim();
            if (t) return t;
        } catch (e) {
            // se intenta con el XML directo
        }
    }
    const JSZip = cargarJszip();
    if (!JSZip) throw new Error('Falta la biblioteca jszip en el servidor para leer .docx.');
    const zip = await JSZip.loadAsync(buf);
    const doc = zip.file('word/document.xml');
    if (!doc) throw new Error('El .docx no trae word/document.xml (¿es un .doc renombrado?).');
    return xmlWordATexto(await doc.async('string'));
}

async function textoOdt(zip) {
    const cont = zip.file('content.xml');
    if (!cont) throw new Error('El .odt no trae content.xml.');
    let s = await cont.async('string');
    s = s.replace(/<text:tab\b[^>]*\/>/g, '\t');
    s = s.replace(/<text:line-break\b[^>]*\/>/g, '\n');
    s = s.replace(/<\/(text:p|text:h)>/g, '\n');
    s = s.replace(/<[^>]+>/g, '');
    return decodificarEntidades(s);
}

async function textoXlsx(zip, avisos) {
    const ssF = zip.file('xl/sharedStrings.xml');
    const compartidas = [];
    if (ssF) {
        const xml = await ssF.async('string');
        for (const m of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
            const t = [...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
                .map((x) => decodificarEntidades(x[1]))
                .join('');
            compartidas.push(t);
        }
    }
    const hojas = [];
    zip.forEach((ruta, obj) => {
        if (!obj.dir && /^xl\/worksheets\/sheet\d+\.xml$/i.test(ruta)) hojas.push({ ruta, obj });
    });
    hojas.sort((a, b) => a.ruta.localeCompare(b.ruta, undefined, { numeric: true }));
    if (!hojas.length) {
        avisos.push('El .xlsx no tiene hojas legibles.');
        return '';
    }
    const salida = [];
    let n = 0;
    for (const h of hojas) {
        n++;
        const xml = await h.obj.async('string');
        const filas = [];
        for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
            const celdas = [];
            for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
                const attrs = cm[1] || '';
                const cuerpo = cm[2] || '';
                const tipo = (attrs.match(/\bt="([^"]+)"/) || [])[1] || '';
                const vm = cuerpo.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
                let v = '';
                if (tipo === 's') {
                    const idx = Number(vm ? vm[1] : NaN);
                    v = Number.isFinite(idx) ? compartidas[idx] || '' : '';
                } else if (tipo === 'inlineStr') {
                    v = [...cuerpo.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
                        .map((x) => decodificarEntidades(x[1]))
                        .join('');
                } else {
                    v = vm ? decodificarEntidades(vm[1]) : '';
                }
                celdas.push(v);
            }
            if (celdas.some((c) => String(c).trim())) filas.push(celdas.join('\t'));
        }
        salida.push('[Hoja ' + n + ']\n' + filas.join('\n'));
    }
    return salida.join('\n\n');
}

function entradaIgnorable(nombre) {
    const n = nombre.toLowerCase();
    return (
        /\/$/.test(nombre) ||
        n.startsWith('__macosx/') ||
        n.includes('/.ds_store') ||
        n === '.ds_store' ||
        n.endsWith('thumbs.db') ||
        n.includes('../')
    );
}

async function textoZip(JSZip, nombreZip, buf, avisos, profundidad, presupuesto) {
    if (profundidad > MAX_PROFUNDIDAD) {
        avisos.push('ZIP demasiado anidado: se corta en ' + MAX_PROFUNDIDAD + ' niveles.');
        return '';
    }
    const zip = await JSZip.loadAsync(buf);
    const partes = [];
    let total = 0;
    let leidos = 0;
    let ignorados = 0;
    let descBytes = 0;
    let imagenesOcr = 0;
    const nombres = Object.keys(zip.files);
    for (const ruta of nombres) {
        if (leidos >= MAX_ENTRADAS || total >= MAX_CARACTERES || presupuesto.restante <= 0) break;
        const obj = zip.files[ruta];
        if (!obj || obj.dir) continue;
        const nm = ruta.replace(/\\/g, '/');
        if (entradaIgnorable(nm)) continue;
        const ext = extDe(nm);
        const base = nm.split('/').pop() || nm;
        const esLegible =
            EXTS_TEXTO.has(ext) || EXTS_HTML.has(ext) || EXTS_RTF.has(ext) || EXTS_PDF.has(ext) ||
            EXTS_DOCX.has(ext) || EXTS_ODT.has(ext) || EXTS_XLSX.has(ext) || EXTS_ZIP.has(ext) ||
            EXTS_IMAGEN.has(ext);
        if (!esLegible || EXTS_IGNORAR.has(ext)) {
            ignorados++;
            continue;
        }
        const tam = (obj._data && obj._data.uncompressedSize) || 0;
        if (tam > MAX_DESCOMPRIMIDO || descBytes + tam > MAX_DESCOMPRIMIDO) {
            avisos.push('Se omitió ' + base + ': es demasiado grande al descomprimir.');
            ignorados++;
            continue;
        }
        try {
            let texto = '';
            const avisosHijo = [];
            if (EXTS_TEXTO.has(ext)) {
                const b = await obj.async('nodebuffer');
                descBytes += b.length;
                texto = bytesATexto(b);
            } else if (EXTS_HTML.has(ext)) {
                const b = await obj.async('nodebuffer');
                descBytes += b.length;
                texto = textoHtml(bytesATexto(b));
            } else if (EXTS_RTF.has(ext)) {
                const b = await obj.async('nodebuffer');
                descBytes += b.length;
                texto = textoRtf(bytesATexto(b));
            } else if (EXTS_DOCX.has(ext)) {
                const b = await obj.async('nodebuffer');
                descBytes += b.length;
                texto = await textoDocx(b, avisosHijo);
            } else if (EXTS_ODT.has(ext)) {
                const b = await obj.async('nodebuffer');
                descBytes += b.length;
                texto = await textoOdt(await JSZip.loadAsync(b));
            } else if (EXTS_XLSX.has(ext)) {
                const b = await obj.async('nodebuffer');
                descBytes += b.length;
                texto = await textoXlsx(await JSZip.loadAsync(b), avisosHijo);
            } else if (EXTS_PDF.has(ext)) {
                const b = await obj.async('nodebuffer');
                descBytes += b.length;
                texto = await textoPdf(b, avisosHijo);
            } else if (EXTS_IMAGEN.has(ext)) {
                if (imagenesOcr >= MAX_IMAGENES_OCR) {
                    ignorados++;
                    continue;
                }
                if (!ocr.disponible()) {
                    avisoOcrNoDisponible(avisos);
                    ignorados++;
                    continue;
                }
                const b = await obj.async('nodebuffer');
                descBytes += b.length;
                imagenesOcr++;
                avisos.push('La imagen «' + base + '» se leyó con OCR (puede tener errores).');
                texto = await textoDeImagen(b, avisosHijo);
            } else if (EXTS_ZIP.has(ext)) {
                const b = await obj.async('nodebuffer');
                descBytes += b.length;
                texto = await textoZip(JSZip, base, b, avisosHijo, profundidad + 1, presupuesto);
            }
            texto = String(texto || '').trim();
            avisos.push(...avisosHijo);
            if (!texto) {
                ignorados++;
                continue;
            }
            const espacio = MAX_CARACTERES - total;
            const trozo = texto.slice(0, Math.max(0, espacio));
            partes.push('[Archivo: ' + nm + ']\n' + trozo);
            total += trozo.length + nm.length + 14;
            leidos++;
            if (trozo.length < texto.length) {
                avisos.push('El contenido de ' + nombreZip + ' es muy extenso: se recortó a ' + MAX_CARACTERES.toLocaleString('es-UY') + ' caracteres.');
            }
        } catch (err) {
            avisos.push('No se pudo leer ' + base + ' dentro del ZIP: ' + err.message);
        }
    }
    if (!partes.length) {
        avisos.push('El ZIP no tiene archivos de texto legibles' + (ignorados ? ' (se ignoraron ' + ignorados + ' archivos de otros tipos).' : '.'));
        return '';
    }
    return partes.join('\n\n');
}

// ---------------------------------------------------------------- API

function normalizar({ nombre, tipo, bytes, texto, avisos }) {
    let t = String(texto || '')
        .replace(/\u0000/g, '')
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    const lista = Array.isArray(avisos) ? avisos.slice() : [];
    let recortado = false;
    if (t.length > MAX_CARACTERES) {
        t = t.slice(0, MAX_CARACTERES);
        recortado = true;
        lista.push('Se recortó a ' + MAX_CARACTERES.toLocaleString('es-UY') + ' caracteres.');
    }
    return {
        nombre,
        tipo: tipo || extDe(nombre) || 'archivo',
        bytes: Number(bytes) || 0,
        caracteres: t.length,
        recortado,
        texto: t,
        avisos: lista
    };
}

/**
 * Extrae el texto de un archivo recibido como { nombre, base64 }.
 * @returns {Promise<object>} mismo formato que devuelve js/adjuntos.js
 */
async function extraer({ nombre, base64, tipo }) {
    const n = String(nombre || 'archivo');
    const ext = extDe(n);
    const limpio = String(base64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    if (!limpio) throw new Error('Falta el contenido del archivo (base64).');
    let buf;
    try {
        buf = Buffer.from(limpio, 'base64');
    } catch (e) {
        throw new Error('El contenido base64 no es válido.');
    }
    if (buf.length > MAX_BYTES) {
        throw new Error('El archivo supera ' + Math.round(MAX_BYTES / (1024 * 1024)) + ' MB. Divídelo o guárdalo como TXT.');
    }
    const avisos = [];
    const bytes = buf.length;
    if (!bytes) {
        avisos.push('El archivo está vacío.');
        return normalizar({ nombre: n, tipo: tipo || ext, bytes, texto: '', avisos });
    }
    let texto = '';
    const JSZip = cargarJszip();
    try {
        if (EXTS_PDF.has(ext)) {
            texto = await textoPdf(buf, avisos);
        } else if (EXTS_IMAGEN.has(ext) || ocr.esImagenPorBytes(buf)) {
            if (!ocr.disponible()) {
                avisoOcrNoDisponible(avisos);
            } else {
                avisos.push('Imagen leída con OCR (puede tener errores).');
                texto = await textoDeImagen(buf, avisos);
                if (!texto.trim()) avisos.push('El OCR no encontró texto en la imagen. Prueba con una foto más nítida o recortada.');
            }
        } else if (EXTS_RTF.has(ext)) {
            texto = textoRtf(bytesATexto(buf));
        } else if (EXTS_HTML.has(ext)) {
            texto = textoHtml(bytesATexto(buf));
        } else if (EXTS_DOCX.has(ext)) {
            texto = await textoDocx(buf, avisos);
        } else if (EXTS_ODT.has(ext)) {
            if (!JSZip) throw new Error('Falta jszip en el servidor para leer .odt.');
            texto = await textoOdt(await JSZip.loadAsync(buf));
        } else if (EXTS_XLSX.has(ext)) {
            if (!JSZip) throw new Error('Falta jszip en el servidor para leer .xlsx.');
            texto = await textoXlsx(await JSZip.loadAsync(buf), avisos);
        } else if (EXTS_ZIP.has(ext) || (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b)) {
            if (!JSZip) throw new Error('Falta jszip en el servidor para leer .zip.');
            texto = await textoZip(JSZip, n, buf, avisos, 0, { restante: MAX_CARACTERES });
        } else if (EXTS_TEXTO.has(ext)) {
            texto = bytesATexto(buf);
        } else if (EXTS_VIEJOS.has(ext)) {
            avisos.push('El formato .' + ext + ' antiguo no se puede leer directamente. Ábrelo y guárdalo como .docx o .txt.');
        } else if (pareceTexto(buf)) {
            texto = bytesATexto(buf);
        } else {
            avisos.push('Formato no reconocido (' + (ext ? '.' + ext : 'sin extensión') + '). Se aceptan texto, RTF, PDF, Word (.docx), Excel (.xlsx), OpenDocument (.odt), ZIP y las imágenes (PNG, JPG, WEBP, BMP, TIFF, GIF), que se leen con el motor OCR.');
        }
    } catch (e) {
        avisos.push(e.message || 'No se pudo leer el archivo.');
    }
    return normalizar({ nombre: n, tipo: tipo || ext || 'archivo', bytes, texto, avisos });
}

/** Extensiones admitidas, para la ayuda del panel. */
const EXTENSIONES_ADMITIDAS = [
    'txt', 'md', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'rtf', 'log', 'yml', 'yaml',
    'ini', 'sql', 'srt', 'vtt', 'tex', 'pdf', 'docx', 'odt', 'xlsx', 'zip',
    'png', 'jpg', 'jpeg', 'bmp', 'tif', 'tiff', 'webp', 'gif'
];

/** Texto legible de los formatos admitidos (mismo criterio que el navegador). */
function formatosAdmitidosLegibles() {
    return EXTENSIONES_ADMITIDAS.join(', ');
}

module.exports = {
    extraer,
    formatosAdmitidosLegibles,
    EXTENSIONES_ADMITIDAS,
    MAX_CARACTERES,
    MAX_BYTES,
    ocr
};
