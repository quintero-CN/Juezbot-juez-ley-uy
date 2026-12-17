/**
 * adjuntos.js — Lectura de archivos adjuntos del chat.
 *
 * Convierte a texto legible lo que el usuario adjunta, sin instalar nada y
 * sin subir los archivos a ningún servicio externo:
 *   - texto plano: txt, md, csv, tsv, json, xml, html, log, yml, ini, sql, código…
 *   - RTF (WordPad / Word «Guardar como RTF»)
 *   - DOCX, ODT, XLSX (son ZIP con XML dentro; se descomprimen en el navegador)
 *   - ZIP: se recorre y se extrae el texto de los archivos que contiene
 *     (incluidos DOCX/ODT/TXT dentro del ZIP, hasta 2 niveles)
 *   - PDF: extracción básica de texto de los flujos (si es escaneado, avisa)
 *
 * La descompresión usa DecompressionStream (Chrome/Edge 80+, Firefox 113+,
 * Safari 16.4+). Si el navegador no lo tiene, se llama al servidor local
 * (/api/adjunto/extraer) como respaldo.
 */

import { baseServidor } from './servidor.js';

export const MAX_BYTES_ARCHIVO = 8 * 1024 * 1024;
export const MAX_CARACTERES_POR_ADJUNTO = 60000;
export const MAX_CARACTERES_TOTAL = 120000;

const MAX_DESCOMPRIMIDO = 40 * 1024 * 1024;
const MAX_ENTRADAS_ZIP = 500;
const MAX_PROFUNDIDAD_ZIP = 2;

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
const EXTS_IGNORAR = new Set(['ico', 'mp3', 'mp4', 'avi', 'mov', 'exe', 'dll', 'bin', 'woff', 'woff2', 'ttf', 'otf', 'db', 'sqlite']);

/** ¿La app sabe leer este archivo por su nombre? */
export function aceptaArchivo(nombre) {
    const ext = extDe(nombre);
    if (!ext) return true; // sin extensión: se intenta por contenido
    return (
        EXTS_TEXTO.has(ext) || EXTS_HTML.has(ext) || EXTS_RTF.has(ext) || EXTS_PDF.has(ext) ||
        EXTS_ZIP.has(ext) || EXTS_DOCX.has(ext) || EXTS_ODT.has(ext) || EXTS_XLSX.has(ext) ||
        EXTS_IMAGEN.has(ext)
    );
}

/** Alias de aceptaArchivo con el nombre que usa el contrato: ¿se admite este tipo? */
export const admiteTipo = aceptaArchivo;

// Resumen legible de lo que se puede adjuntar (para la ayuda de la interfaz y
// para los mensajes de error). Se arma desde ACCEPT_ATRIBUTO para no duplicar.
export function tiposAceptadosLegibles() {
    const exts = String(ACCEPT_ATRIBUTO).split(',')
        .map((x) => x.trim())
        .filter((x) => x.startsWith('.'))
        .map((x) => x.slice(1));
    const texto = exts.join(', ');
    return 'Texto y documentos: ' + texto +
        '. Imágenes (png, jpg, webp, bmp, tiff, gif) se leen con OCR.';
}

/** Icono para el chip del adjunto. */
export function iconoAdjunto(nombre) {
    const ext = extDe(nombre);
    if (EXTS_IMAGEN.has(ext)) return '🖼️';
    if (EXTS_PDF.has(ext)) return '📕';
    if (EXTS_DOCX.has(ext) || EXTS_ODT.has(ext) || EXTS_VIEJOS.has(ext)) return '📝';
    if (EXTS_XLSX.has(ext)) return '📊';
    if (EXTS_ZIP.has(ext)) return '📦';
    return '📄';
}

/** Tamaño legible: «12 kB», «1,4 MB». */
export function formatearBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' kB';
    return (n / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
}

/** Lista de extensiones para el atributo accept del input file. */
export const ACCEPT_ATRIBUTO = [
    '.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.xml', '.html', '.htm', '.rtf', '.log',
    '.yml', '.yaml', '.ini', '.sql', '.srt', '.vtt', '.tex', '.js', '.ts', '.py', '.css',
    '.pdf', '.docx', '.odt', '.xlsx', '.zip', 'text/*',
    '.png', '.jpg', '.jpeg', '.bmp', '.tif', '.tiff', '.webp', '.gif', 'image/*',
    'application/pdf', 'application/rtf', 'application/zip',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.oasis.opendocument.text'
].join(',');

function extDe(nombre) {
    const m = /\.([a-z0-9]+)$/i.exec(String(nombre || '').trim());
    return m ? m[1].toLowerCase() : '';
}

function tieneDescompresion() {
    return typeof DecompressionStream !== 'undefined';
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

/** Bytes → string tal cual 1:1 (para leer cabeceras/flujos de PDF). */
function bytesALatin1(u8) {
    let s = '';
    const paso = 0x8000;
    for (let i = 0; i < u8.length; i += paso) {
        s += String.fromCharCode.apply(null, u8.subarray(i, i + paso));
    }
    return s;
}

/** Bytes → texto, respetando BOM UTF-16 y UTF-8. */
function bytesATexto(u8) {
    try {
        if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) {
            return new TextDecoder('utf-16le').decode(u8.subarray(2));
        }
        if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) {
            return new TextDecoder('utf-16be').decode(u8.subarray(2));
        }
    } catch (e) {
        // sigue con UTF-8
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(u8).replace(/^\uFEFF/, '');
}

/** ¿Parece texto plano? (sin bytes nulos y pocos caracteres de control) */
function pareceTexto(u8) {
    const n = Math.min(u8.length, 4096);
    if (!n) return true;
    let control = 0;
    for (let i = 0; i < n; i++) {
        const b = u8[i];
        if (b === 0) return false;
        if (b < 9 || (b > 13 && b < 32)) control++;
    }
    return control / n < 0.08;
}

function esCabeceraZip(u8) {
    return u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b && (u8[2] === 3 || u8[2] === 5 || u8[2] === 7);
}

// ---------------------------------------------------------------- ZIP

function u16(b, o) {
    return b[o] | (b[o + 1] << 8);
}
function u32(b, o) {
    return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}

/** Lee el directorio central del ZIP (no depende de cabeceras locales completas). */
function leerDirectorioZip(u8) {
    const FIRMA_EOCD = 0x06054b50;
    const FIRMA_CD = 0x02014b50;
    let eocd = -1;
    const desde = Math.max(0, u8.length - 65557);
    for (let i = u8.length - 22; i >= desde; i--) {
        if (u32(u8, i) === FIRMA_EOCD) {
            eocd = i;
            break;
        }
    }
    if (eocd < 0) throw new Error('ZIP ilegible: no se encontró el directorio central.');
    const total = u16(u8, eocd + 10);
    const tamCD = u32(u8, eocd + 12);
    const offCD = u32(u8, eocd + 16);
    if (total === 0xffff || offCD === 0xffffffff || tamCD === 0xffffffff) {
        throw new Error('ZIP64 no soportado: reempaqueta el archivo en ZIP normal.');
    }
    const entradas = [];
    let p = offCD;
    for (let n = 0; n < total && p + 46 <= u8.length; n++) {
        if (u32(u8, p) !== FIRMA_CD) break;
        const metodo = u16(u8, p + 10);
        const compSize = u32(u8, p + 20);
        const uncompSize = u32(u8, p + 24);
        const nameLen = u16(u8, p + 28);
        const extraLen = u16(u8, p + 30);
        const commentLen = u16(u8, p + 32);
        const offLocal = u32(u8, p + 42);
        const nombre = bytesATexto(u8.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, '/');
        entradas.push({ nombre, metodo, compSize, uncompSize, offLocal });
        p += 46 + nameLen + extraLen + commentLen;
    }
    return entradas;
}

async function inflar(u8, formato) {
    if (!tieneDescompresion()) {
        const err = new Error('sin_descompresion');
        err.code = 'SIN_DESCOMPRESION';
        throw err;
    }
    const ds = new DecompressionStream(formato);
    const flujo = new Blob([u8]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(flujo).arrayBuffer());
}

async function datosEntrada(u8, e) {
    const FIRMA_LOCAL = 0x04034b50;
    const p = e.offLocal;
    if (p + 30 > u8.length || u32(u8, p) !== FIRMA_LOCAL) {
        throw new Error('ZIP dañado en la entrada ' + e.nombre);
    }
    const nLen = u16(u8, p + 26);
    const xLen = u16(u8, p + 28);
    const inicio = p + 30 + nLen + xLen;
    const comp = u8.subarray(inicio, inicio + e.compSize);
    if (e.metodo === 0) return comp;
    if (e.metodo === 8) return await inflar(comp, 'deflate-raw');
    throw new Error('Compresión ZIP no soportada (método ' + e.metodo + ') en ' + e.nombre);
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

// ---------------------------------------------------------------- Formatos

function xmlWordATexto(xml) {
    let s = String(xml);
    s = s.replace(/<w:tab\b[^>]*\/>/g, '\t');
    s = s.replace(/<w:br\b[^>]*\/>/g, '\n');
    s = s.replace(/<w:cr\b[^>]*\/>/g, '\n');
    s = s.replace(/<\/w:p>/g, '\n');
    s = s.replace(/<[^>]+>/g, '');
    return decodificarEntidades(s);
}

async function textoDocx(u8) {
    const entradas = leerDirectorioZip(u8);
    const doc = entradas.find((e) => e.nombre === 'word/document.xml');
    if (!doc) throw new Error('El .docx no trae word/document.xml (¿es un .doc renombrado?).');
    return xmlWordATexto(bytesATexto(await datosEntrada(u8, doc)));
}

async function textoOdt(u8) {
    const entradas = leerDirectorioZip(u8);
    const cont = entradas.find((e) => e.nombre === 'content.xml');
    if (!cont) throw new Error('El .odt no trae content.xml.');
    let s = bytesATexto(await datosEntrada(u8, cont));
    s = s.replace(/<text:tab\b[^>]*\/>/g, '\t');
    s = s.replace(/<text:line-break\b[^>]*\/>/g, '\n');
    s = s.replace(/<\/(text:p|text:h)>/g, '\n');
    s = s.replace(/<[^>]+>/g, '');
    return decodificarEntidades(s);
}

async function textoXlsx(u8, avisos) {
    const entradas = leerDirectorioZip(u8);
    const ssE = entradas.find((e) => e.nombre === 'xl/sharedStrings.xml');
    const compartidas = [];
    if (ssE) {
        const xml = bytesATexto(await datosEntrada(u8, ssE));
        for (const m of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
            const t = [...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
                .map((x) => decodificarEntidades(x[1]))
                .join('');
            compartidas.push(t);
        }
    }
    const hojas = entradas
        .filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.nombre))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, undefined, { numeric: true }));
    if (!hojas.length) {
        avisos.push('El .xlsx no tiene hojas legibles.');
        return '';
    }
    const salida = [];
    let n = 0;
    for (const h of hojas) {
        n++;
        const xml = bytesATexto(await datosEntrada(u8, h));
        const filas = [];
        for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
            const celdas = [];
            for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
                const attrs = cm[1] || '';
                const cuerpo = cm[2] || '';
                const tipo = (attrs.match(/\bt="([^"]+)"/) || [])[1] || '';
                let v = '';
                const vm = cuerpo.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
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

function textoHtml(html) {
    let s = String(html);
    s = s.replace(/<!--[\s\S]*?-->/g, ' ');
    s = s.replace(/<(script|style|head)\b[\s\S]*?<\/\1\s*>/gi, ' ');
    s = s.replace(/<\/?(p|div|br|li|tr|h[1-6]|section|article|header|footer|title|table|ul|ol|blockquote)\b[^>]*>/gi, '\n');
    s = s.replace(/<[^>]+>/g, ' ');
    return decodificarEntidades(s);
}

/** RTF → texto. Salta los grupos de control (fuentes, colores, imágenes). */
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
            // {\* ...} = destino ignorable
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
            // palabra de control: letras + números opcionales + espacio opcional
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
                    // \uN suele ir seguido de un carácter de reemplazo ('?') que se salta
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

function limpiarPdfCadena(s) {
    let out = '';
    for (let i = 0; i < s.length; i++) {
        let c = s[i];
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

/** PDF básico: recorre los flujos de contenido y extrae las cadenas de texto. */
async function textoPdf(u8, avisos) {
    const bruto = bytesALatin1(u8);
    if (/\/Encrypt\b/.test(bruto.slice(0, Math.min(bruto.length, 8192)))) {
        avisos.push('El PDF está protegido con contraseña: no se puede leer su texto. Prueba con TXT/DOCX o pega el texto.');
        return '';
    }
    let pos = 0;
    let salida = '';
    let flujos = 0;
    while (salida.length < MAX_CARACTERES_POR_ADJUNTO * 1.2) {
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
        // Corte exacto: el diccionario suele traer /Length N. Si no, se quitan
        // los blancos finales antes de inflar (DecompressionStream falla con
        // «Trailing junk» si sobra un \n entre el flujo y «endstream»).
        let finDatos = fin;
        const mLen = dic.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
        if (mLen) {
            const n = Number(mLen[1]);
            if (n > 0 && ini + n <= fin + 2) finDatos = ini + n;
        }
        while (finDatos > ini) {
            const ultimo = u8[finDatos - 1];
            if (ultimo === 10 || ultimo === 13 || ultimo === 32) finDatos--;
            else break;
        }
        const datos = u8.subarray(ini, finDatos);
        let flujo = null;
        if (/\/FlateDecode/.test(dic)) {
            try {
                flujo = bytesALatin1(await inflar(datos, 'deflate'));
            } catch (e) {
                if (e && e.code === 'SIN_DESCOMPRESION') throw e;
                continue; // flujo binario o dañado
            }
        } else if (/\/Filter\b/.test(dic)) {
            continue; // otro códec (LZW, ASCII85…): no se intenta
        } else {
            flujo = bytesALatin1(datos);
        }
        flujos++;
        const t = textoDeFlujoPdf(flujo);
        if (t.trim()) salida += t + '\n';
    }
    if (!flujos || salida.replace(/\s+/g, '').length < 15) {
        avisos.push('No se pudo extraer texto del PDF (puede ser una imagen escaneada). Prueba con TXT/DOCX o pega el texto.');
        return '';
    }
    return salida;
}

// ---------------------------------------------------------------- ZIP recursivo

async function textoZip(nombreZip, u8, avisos, profundidad) {
    if (profundidad > MAX_PROFUNDIDAD_ZIP) {
        avisos.push('ZIP demasiado anidado: se corta en ' + MAX_PROFUNDIDAD_ZIP + ' niveles.');
        return '';
    }
    let entradas;
    try {
        entradas = leerDirectorioZip(u8);
    } catch (e) {
        if (e && e.code === 'SIN_DESCOMPRESION') throw e;
        avisos.push(e.message);
        return '';
    }
    const partes = [];
    let total = 0;
    let leidos = 0;
    let ignorados = 0;
    let descBytes = 0;
    const vistos = new Set();
    for (const e of entradas) {
        if (leidos >= MAX_ENTRADAS_ZIP || total >= MAX_CARACTERES_POR_ADJUNTO) break;
        const nm = e.nombre;
        if (!nm || entradaIgnorable(nm) || vistos.has(nm)) continue;
        vistos.add(nm);
        const ext = extDe(nm);
        const base = nm.split('/').pop() || nm;
        const esLegible =
            EXTS_TEXTO.has(ext) || EXTS_HTML.has(ext) || EXTS_RTF.has(ext) || EXTS_PDF.has(ext) ||
            EXTS_DOCX.has(ext) || EXTS_ODT.has(ext) || EXTS_XLSX.has(ext) || EXTS_ZIP.has(ext) ||
            (!ext && pareceTextoPorNombre(base));
        if (!esLegible || EXTS_IGNORAR.has(ext)) {
            ignorados++;
            continue;
        }
        if (e.uncompSize > MAX_DESCOMPRIMIDO || descBytes + e.uncompSize > MAX_DESCOMPRIMIDO) {
            avisos.push('Se omitió ' + base + ': es demasiado grande al descomprimir.');
            ignorados++;
            continue;
        }
        try {
            const datos = await datosEntrada(u8, e);
            descBytes += datos.length;
            let texto = '';
            const avisosHijo = [];
            if (EXTS_TEXTO.has(ext) || (!ext && pareceTexto(datos))) texto = bytesATexto(datos);
            else if (EXTS_HTML.has(ext)) texto = textoHtml(bytesATexto(datos));
            else if (EXTS_RTF.has(ext)) texto = textoRtf(bytesATexto(datos));
            else if (EXTS_DOCX.has(ext)) texto = await textoDocx(datos);
            else if (EXTS_ODT.has(ext)) texto = await textoOdt(datos);
            else if (EXTS_XLSX.has(ext)) texto = await textoXlsx(datos, avisosHijo);
            else if (EXTS_PDF.has(ext)) texto = await textoPdf(datos, avisosHijo);
            else if (EXTS_ZIP.has(ext)) texto = await textoZip(base, datos, avisosHijo, profundidad + 1);
            texto = texto.trim();
            if (!texto) {
                ignorados++;
                continue;
            }
            const espacio = MAX_CARACTERES_POR_ADJUNTO - total;
            const trozo = texto.slice(0, Math.max(0, espacio));
            partes.push('[Archivo: ' + nm + ']\n' + trozo);
            total += trozo.length + nm.length + 14;
            leidos++;
            if (trozo.length < texto.length) {
                avisos.push('El contenido de ' + nombreZip + ' es muy extenso: se recortó a ' + MAX_CARACTERES_POR_ADJUNTO.toLocaleString('es-UY') + ' caracteres.');
            }
        } catch (err) {
            if (err && err.code === 'SIN_DESCOMPRESION') throw err;
            avisos.push('No se pudo leer ' + base + ' dentro del ZIP: ' + err.message);
        }
    }
    if (!partes.length) {
        avisos.push(
            'El ZIP no tiene archivos de texto legibles' +
            (ignorados ? ' (se ignoraron ' + ignorados + ' archivos de otros tipos).' : '.')
        );
        return '';
    }
    return partes.join('\n\n');
}

function pareceTextoPorNombre(nombre) {
    return /\.(txt|md|csv|json|log|xml|html?|rtf|pdf|docx?|odt|xlsx?)$/i.test(nombre);
}

/** ¿El ZIP trae imágenes dentro? (esas hay que leerlas con el OCR del servidor). */
function zipTieneImagenes(u8) {
    try {
        const entradas = leerDirectorioZip(u8);
        return entradas.some((e) => EXTS_IMAGEN.has(extDe(e.nombre)));
    } catch (e) {
        return false;
    }
}

// ---------------------------------------------------------------- API pública

function normalizar({ nombre, tipo, bytes, texto, avisos }) {
    let t = String(texto || '')
        .replace(/\u0000/g, '')
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    let recortado = false;
    if (t.length > MAX_CARACTERES_POR_ADJUNTO) {
        t = t.slice(0, MAX_CARACTERES_POR_ADJUNTO);
        recortado = true;
        avisos = [...(avisos || []), 'Se recortó a ' + MAX_CARACTERES_POR_ADJUNTO.toLocaleString('es-UY') + ' caracteres.'];
    }
    return {
        nombre,
        tipo: tipo || extDe(nombre) || 'archivo',
        bytes: Number(bytes) || 0,
        caracteres: t.length,
        recortado,
        texto: t,
        avisos: avisos || []
    };
}

/** Extracción local (navegador). Lanza SIN_DESCOMPRESION si hace falta el servidor. */
async function extraerLocal(nombre, u8) {
    const ext = extDe(nombre);
    const avisos = [];
    const bytes = u8.length;
    if (!bytes) {
        avisos.push('El archivo está vacío.');
        return normalizar({ nombre, tipo: ext, bytes, texto: '', avisos });
    }
    let texto = '';
    try {
        if (EXTS_IMAGEN.has(ext)) {
            // El OCR vive en el servidor local: aquí no hay motor de lectura.
            const err = new Error('Una imagen necesita el OCR del servidor local.');
            err.code = 'SIN_OCR';
            throw err;
        } else if (EXTS_PDF.has(ext)) {
            texto = await textoPdf(u8, avisos);
        } else if (EXTS_RTF.has(ext)) {
            texto = textoRtf(bytesATexto(u8));
        } else if (EXTS_HTML.has(ext)) {
            texto = textoHtml(bytesATexto(u8));
        } else if (EXTS_DOCX.has(ext)) {
            texto = await textoDocx(u8);
        } else if (EXTS_ODT.has(ext)) {
            texto = await textoOdt(u8);
        } else if (EXTS_XLSX.has(ext)) {
            texto = await textoXlsx(u8, avisos);
        } else if (EXTS_ZIP.has(ext) || esCabeceraZip(u8)) {
            if (zipTieneImagenes(u8)) {
                // Un ZIP con fotos/escaneos dentro: el servidor lo abre, hace OCR y devuelve todo el texto.
                const err = new Error('El ZIP trae imágenes: se leen con el OCR del servidor local.');
                err.code = 'SIN_OCR';
                throw err;
            }
            texto = await textoZip(nombre, u8, avisos, 0);
        } else if (EXTS_TEXTO.has(ext) || ext === 'htm' || ext === 'xhtml') {
            texto = bytesATexto(u8);
        } else if (EXTS_VIEJOS.has(ext)) {
            avisos.push('El formato .' + ext + ' antiguo no se puede leer directamente. Ábrelo y guárdalo como .docx o .txt.');
        } else if (pareceTexto(u8)) {
            texto = bytesATexto(u8);
        } else {
            avisos.push('Formato no reconocido (' + (ext ? '.' + ext : 'sin extensión') + '). Se aceptan texto, RTF, PDF, Word (.docx), Excel (.xlsx), OpenDocument (.odt), ZIP y las imágenes (PNG, JPG, WEBP, BMP, TIFF, GIF), que se leen con el motor OCR.');
        }
    } catch (e) {
        if (e && (e.code === 'SIN_DESCOMPRESION' || e.code === 'SIN_OCR')) throw e;
        avisos.push(e.message || 'No se pudo leer el archivo.');
    }
    return normalizar({ nombre, tipo: ext || 'archivo', bytes, texto, avisos });
}

/** Respaldo: pide la extracción al servidor local (jszip + mammoth en Node). */
async function extraerPorServidor(file) {
    let base = null;
    try {
        base = await baseServidor();
    } catch (e) {
        base = null;
    }
    if (base === null) throw new Error('Este navegador no puede descomprimir ZIP/DOCX y el servidor local no está disponible. Arranca «npm start» y reintenta.');
    const buf = await file.arrayBuffer();
    let bin = '';
    const u8 = new Uint8Array(buf);
    for (let i = 0; i < u8.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    }
    const base64 = btoa(bin);
    const r = await fetch(base + '/api/adjunto/extraer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: file.name || 'archivo', base64 })
    });
    const tipo = r.headers.get('content-type') || '';
    if (!tipo.includes('json')) throw new Error('El servidor local no reconoce /api/adjunto/extraer (¿es una versión vieja?). Reinicia el servidor.');
    const d = await r.json();
    if (!r.ok || d.error) throw new Error(d.error || ('HTTP ' + r.status));
    return normalizar({
        nombre: file.name || d.nombre || 'archivo',
        tipo: d.tipo,
        bytes: file.size || d.bytes || 0,
        texto: d.texto || '',
        avisos: Array.isArray(d.avisos) ? d.avisos : []
    });
}

/**
 * Extrae el texto de un archivo adjunto (File/Blob con .name).
 * @returns {Promise<{nombre:string,tipo:string,bytes:number,caracteres:number,recortado:boolean,texto:string,avisos:string[]}>}
 */
export async function extraerAdjunto(file) {
    const nombre = (file && file.name) || 'archivo';
    const bytes = Number(file && file.size) || 0;
    if (bytes > MAX_BYTES_ARCHIVO) {
        const t = 'El archivo supera ' + Math.round(MAX_BYTES_ARCHIVO / (1024 * 1024)) + ' MB; divídelo o guárdalo como TXT.';
        return { nombre, tipo: extDe(nombre), bytes, caracteres: 0, recortado: false, texto: '', avisos: [t] };
    }
    try {
        const u8 = new Uint8Array(await file.arrayBuffer());
        return await extraerLocal(nombre, u8);
    } catch (e) {
        if (e && (e.code === 'SIN_DESCOMPRESION' || e.code === 'SIN_OCR')) {
            try {
                return await extraerPorServidor(file);
            } catch (e2) {
                if (e.code === 'SIN_OCR') {
                    return {
                        nombre,
                        tipo: extDe(nombre),
                        bytes,
                        caracteres: 0,
                        recortado: false,
                        texto: '',
                        avisos: [
                            'Las imágenes se leen con el motor OCR del servidor local, que ahora no responde. ' +
                            'Arranca «npm start» (o abre JuezLeyUY.exe) y vuelve a adjuntar la imagen.'
                        ]
                    };
                }
                throw e2;
            }
        }
        throw e;
    }
}

/** Arma el bloque de contexto que se envía al modelo con los adjuntos ya leídos. */
export function construirContextoAdjuntos(listos, maximo = MAX_CARACTERES_TOTAL) {
    if (!Array.isArray(listos) || !listos.length) return '';
    let restante = maximo;
    const partes = [];
    for (const a of listos) {
        const texto = String(a.texto || '');
        if (!texto || restante <= 0) continue;
        const trozo = texto.slice(0, restante);
        restante -= trozo.length;
        partes.push(
            '--- Archivo adjunto: ' + a.nombre + (a.tipo ? ' (' + a.tipo + ')' : '') +
            (trozo.length < texto.length ? ' [recortado]' : '') + ' ---\n' + trozo
        );
    }
    if (!partes.length) return '';
    return 'Documentos adjuntos aportados por el usuario:\n' + partes.join('\n\n');
}
