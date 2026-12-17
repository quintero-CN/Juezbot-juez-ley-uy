// probar-adjuntos.mjs — pruebas del botón de adjuntos del chat.
//
// Verifica:
//   1. Los elementos de interfaz existen (botón 📎, input file, chips) y los
//      estilos envuelven en varias líneas sin scroll horizontal.
//   2. js/adjuntos.js extrae texto real de: TXT, RTF, HTML, JSON, DOCX, ODT,
//      XLSX, PDF y ZIP (con DOCX dentro); y avisa cuando no puede (binario, .doc).
//   3. El servidor extrae lo mismo vía POST /api/adjunto/extraer (jszip+mammoth).
//   4. js/app.js conecta el flujo: elegir archivo, chips, quitar, vaciar al
//      limpiar/enviar y sumar los adjuntos al contexto enviado a chat().
//
// Ejecuta:  node scripts/probar-adjuntos.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '..');
const require = createRequire(import.meta.url);
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');

const resultados = [];
const ok = (nombre, cond, detalle) => {
    resultados.push({ nombre, bien: !!cond });
    console.log((cond ? 'OK   ' : 'FALLA') + ' ' + nombre + (detalle ? ' — ' + String(detalle).slice(0, 200) : ''));
};

let JSZip = null;
try {
    JSZip = require('jszip');
} catch (e) {
    JSZip = null;
}

// ---------------------------------------------------------------- Fabricación de archivos

async function zipDe(archivos) {
    const z = new JSZip();
    for (const [nombre, contenido] of Object.entries(archivos)) {
        z.file(nombre, contenido);
    }
    return await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function docxMinimo(texto) {
    return zipDe({
        '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
        'word/document.xml':
            '<?xml version="1.0" encoding="UTF-8"?>' +
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
            '<w:p><w:r><w:t>' + texto + '</w:t></w:r></w:p>' +
            '</w:body></w:document>'
    });
}

function odtMinimo(texto) {
    return zipDe({
        'content.xml':
            '<?xml version="1.0" encoding="UTF-8"?>' +
            '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" ' +
            'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text>' +
            '<text:p>' + texto + '</text:p></office:text></office:body></office:document-content>'
    });
}

function xlsxMinimo() {
    return zipDe({
        'xl/sharedStrings.xml':
            '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
            '<si><t>Concepto</t></si><si><t>Hurto</t></si></sst>',
        'xl/worksheets/sheet1.xml':
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
            '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
            '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>42</v></c></row>' +
            '</sheetData></worksheet>'
    });
}

function pdfMinimo(texto) {
    const flujo = zlib.deflateSync(Buffer.from('BT /F1 12 Tf (' + texto + ') Tj ET', 'latin1'));
    const cab = Buffer.from(
        '%PDF-1.4\n' +
        '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n' +
        '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n' +
        '3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n' +
        '4 0 obj << /Length ' + flujo.length + ' /Filter /FlateDecode >>\nstream\n',
        'latin1'
    );
    const pie = Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1');
    return Buffer.concat([cab, flujo, pie]);
}

const comoArchivo = (nombre, buf) => ({
    name: nombre,
    size: buf.length,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
});

// ---------------------------------------------------------------- 1. Estática

function probarEstatica() {
    const html = leer('index.html');
    const app = leer('js/app.js');
    const css = leer('styles.css');

    ok('interfaz · botón #chat-adjuntar existe y dice Adjuntar', /id="chat-adjuntar"[^>]*>[^<]*Adjuntar/.test(html));
    ok('interfaz · input #chat-file es type=file y multiple', /id="chat-file"[^>]*type="file"[^>]*multiple|type="file"[^>]*id="chat-file"[^>]*multiple/.test(html));
    const mAccept = html.match(/id="chat-file"[^>]*accept="([^"]+)"/);
    const accept = mAccept ? mAccept[1] : '';
    ok('interfaz · accept incluye .pdf .docx .odt .xlsx .zip', ['.pdf', '.docx', '.odt', '.xlsx', '.zip'].every((x) => accept.includes(x)), accept.slice(0, 120));
    ok('interfaz · existe la lista de chips #adjuntos-lista', /id="adjuntos-lista"/.test(html));

    ok('app.js · importa ./adjuntos.js', /from '\.\/adjuntos\.js'/.test(app));
    ok('app.js · usa extraerAdjunto y construirContextoAdjuntos', /extraerAdjunto\(/.test(app) && /construirContextoAdjuntos\(/.test(app));
    ok('app.js · conecta el botón con el input y el change', /chat-adjuntar/.test(app) && /chatFile\.addEventListener\('change'/.test(app));
    ok('app.js · admite arrastrar y soltar (drop)', /addEventListener\('drop'/.test(app) && /dataTransfer\.files/.test(app));
    ok('app.js · vacía los adjuntos al limpiar el chat', /vaciarAdjuntos\(\);\s*\n\s*chatOutput\.innerHTML = ''/.test(app));
    ok('app.js · manda consigna mínima cuando solo hay adjuntos', /const consulta = pregunta \|\|/.test(app) && /chat\(consulta, contexto\)/.test(app));
    ok('app.js · los adjuntos entran al contexto', /bloqueAdjuntos = construirContextoAdjuntos\(listos/.test(app));
    ok('app.js · tras enviar se limpian los adjuntos y los chips', /vaciarAdjuntos\(\);\s*\n\s*sendBtn\.disabled = true/.test(app));
    ok('app.js · el input se resetea (se puede reelegir el mismo archivo)', /chatFile\.value = ''/.test(app));
    ok('app.js · avisa si un adjunto quedó sin texto legible', /const fallidos = adjuntos\.filter/.test(app) && /Se envía sin estos adjuntos/.test(app));

    const listaCss = (css.match(/\.adjuntos-lista\s*\{[^}]*\}/) || [''])[0];
    ok('css · .adjuntos-lista envuelve (flex-wrap: wrap)', /flex-wrap:\s*wrap/.test(listaCss), listaCss.replace(/\s+/g, ' '));
    ok('css · .adjuntos-lista sin scroll horizontal ni nowrap', listaCss.length > 0 && !/overflow-x|nowrap/.test(listaCss));
    ok('css · chip con nombre que parte en varias líneas', /\.chip-adjunto\s*\.chip-nombre\s*\{[^}]*overflow-wrap:\s*anywhere/.test(css));
    ok('css · botón quitar del chip definido', /\.chip-quitar\s*\{/.test(css));

    // El botón debe verse: está en la fila de botones del chat, tiene color
    // propio (no se confunde con el fondo) y no fuerza scroll horizontal.
    const bloqueChat = html.slice(html.indexOf('<div class="chat-input">'), html.indexOf('id="adjuntos-ayuda"'));
    ok('interfaz · el botón de adjuntar está junto al de Preguntar', /id="chat-adjuntar"/.test(bloqueChat) && /id="send-btn"/.test(bloqueChat));
    const cssAdjuntar = (css.match(/\.btn-adjuntar\s*\{[^}]*\}/) || [''])[0];
    ok('css · .btn-adjuntar tiene color propio y contrasta', /background:\s*#?[0-9a-f]{3,6}/i.test(cssAdjuntar) && /color:\s*#fff/i.test(cssAdjuntar), cssAdjuntar.replace(/\s+/g, ' '));
    ok('css · .btn-adjuntar puede partirse en dos líneas (sin nowrap ni scroll)', /white-space:\s*normal/.test(css) && /\.chat-input-botones\s+\.btn-adjuntar\s*\{[^}]*overflow-wrap:\s*anywhere/.test(css));
    ok('interfaz · el HTML pide no cachear la versión vieja', /http-equiv="Cache-Control"[^>]*no-cache/i.test(html));

    const nucleo = leer('servidor/nucleo.cjs');
    ok('servidor · ruta POST /api/adjunto/extraer montada', /app\.post\('\/api\/adjunto\/extraer'/.test(nucleo));
    ok('servidor · módulo servidor/adjuntos.cjs existe', fs.existsSync(path.join(raiz, 'servidor/adjuntos.cjs')));
}

// ---------------------------------------------------------------- 2. Navegador

async function probarNavegador() {
    const mod = await import('../js/adjuntos.js');

    // TXT
    {
        const r = await mod.extraerAdjunto(comoArchivo('contrato.txt', Buffer.from('Contrato de arrendamiento.\r\nCláusula 5: hurto y despido.', 'utf8')));
        ok('navegador · TXT extrae texto', r.estado !== 'error' && /Contrato de arrendamiento\./.test(r.texto) && /hurto y despido/.test(r.texto), r.caracteres + ' car.');
        ok('navegador · TXT normaliza CRLF a LF', !/\r/.test(r.texto));
    }

    // Markdown (.md): se lee como texto plano y conserva el contenido
    {
        const md = '# Demanda laboral\n\n- Despido sin justa causa (art. 1 ley 18.620).\n- Salario: $ 45.000.';
        const r = await mod.extraerAdjunto(comoArchivo('demanda.md', Buffer.from(md, 'utf8')));
        ok('navegador · MD extrae texto', r.estado !== 'error' && /Demanda laboral/.test(r.texto) && /Despido sin justa causa/.test(r.texto), r.caracteres + ' car.');
        ok('navegador · MD conserva los encabezados', /# Demanda laboral/.test(r.texto));
    }

    // RTF
    {
        const rtf = '{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}Hola \\b negrita\\b0\\par segunda linea}';
        const r = await mod.extraerAdjunto(comoArchivo('nota.rtf', Buffer.from(rtf, 'latin1')));
        ok('navegador · RTF quita códigos y deja el texto', /Hola/.test(r.texto) && /negrita/.test(r.texto) && /segunda linea/.test(r.texto) && !/\\rtf/.test(r.texto), JSON.stringify(r.texto));
    }

    // HTML
    {
        const r = await mod.extraerAdjunto(comoArchivo('pagina.html', Buffer.from('<html><head><style>p{color:red}</style></head><body><p>Hola <b>mundo</b></p><script>alert(1)</script></body></html>')));
        ok('navegador · HTML quita etiquetas y scripts', /Hola/.test(r.texto) && /mundo/.test(r.texto) && !/<b>/.test(r.texto) && !/alert/.test(r.texto));
    }

    // JSON y CSV
    {
        const r = await mod.extraerAdjunto(comoArchivo('datos.json', Buffer.from('{"ley":"hurto","articulo":347}', 'utf8')));
        ok('navegador · JSON se lee como texto', /"ley"\s*:\s*"hurto"/.test(r.texto));
        const c = await mod.extraerAdjunto(comoArchivo('tabla.csv', Buffer.from('ley,articulo\nCódigo Penal,347', 'utf8')));
        ok('navegador · CSV se lee como texto', /Código Penal,347/.test(c.texto));
    }

    // DOCX
    {
        const buf = await docxMinimo('Artículo 1 del contrato DOCX: prueba de incisos.');
        const r = await mod.extraerAdjunto(comoArchivo('contrato.docx', buf));
        ok('navegador · DOCX extrae el texto de word/document.xml', /Artículo 1 del contrato DOCX/.test(r.texto) && r.avisos.length === 0, JSON.stringify(r.texto.slice(0, 80)));
    }

    // ODT
    {
        const buf = await odtMinimo('Párrafo uno del documento ODT.');
        const r = await mod.extraerAdjunto(comoArchivo('texto.odt', buf));
        ok('navegador · ODT extrae el texto de content.xml', /Párrafo uno del documento ODT/.test(r.texto), JSON.stringify(r.texto.slice(0, 80)));
    }

    // XLSX
    {
        const buf = await xlsxMinimo();
        const r = await mod.extraerAdjunto(comoArchivo('calculos.xlsx', buf));
        ok('navegador · XLSX lee sharedStrings y celdas numéricas', /Concepto\tHurto/.test(r.texto) && /Hurto\t42/.test(r.texto), JSON.stringify(r.texto));
        ok('navegador · XLSX marca la hoja', /\[Hoja 1\]/.test(r.texto));
    }

    // PDF con FlateDecode
    {
        const buf = pdfMinimo('Hola desde PDF legal: contrato de hurto');
        const r = await mod.extraerAdjunto(comoArchivo('escrito.pdf', buf));
        ok('navegador · PDF extrae texto del flujo FlateDecode', /Hola desde PDF legal/.test(r.texto), JSON.stringify(r.texto.slice(0, 100)));
    }

    // ZIP con TXT + DOCX + HTML, sin imágenes: se lee completo en el navegador.
    // (Si el ZIP trae fotos, lo abre el servidor local para pasarle OCR: ver scripts/probar-ocr.mjs.)
    {
        const docx = await docxMinimo('Texto DOCX dentro del ZIP.');
        const zip = await zipDe({
            'nota.txt': 'Nota dentro del ZIP: despido injustificado.',
            'carpeta/carta.html': '<p>Carta dentro del ZIP</p>',
            'dentro.docx': docx,
            'datos.mp4': Buffer.from([0, 0, 0, 1])
        });
        const r = await mod.extraerAdjunto(comoArchivo('expediente.zip', zip));
        ok('navegador · ZIP extrae TXT interno', /Nota dentro del ZIP/.test(r.texto));
        ok('navegador · ZIP extrae HTML interno', /Carta dentro del ZIP/.test(r.texto));
        ok('navegador · ZIP extrae DOCX interno', /Texto DOCX dentro del ZIP/.test(r.texto));
        ok('navegador · ZIP nombra cada archivo interno', /\[Archivo: nota\.txt\]/.test(r.texto) && /\[Archivo: dentro\.docx\]/.test(r.texto));
        ok('navegador · ZIP sin imágenes se lee local, sin avisos', r.avisos.length === 0, JSON.stringify(r.avisos));
    }

    // Imagen directa: el OCR vive en el servidor local.
    {
        const r = await mod.extraerAdjunto(comoArchivo('foto.jpg', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])));
        ok(
            'navegador · imagen se delega al OCR del servidor',
            r.texto === '' ? r.avisos.some((a) => /OCR/.test(a)) : r.caracteres > 0,
            JSON.stringify(r.avisos)
        );
    }

    // Avisos y casos límite
    {
        const bin = Buffer.from([0, 1, 2, 3, 255, 254, 0, 7, 8, 9, 10, 11]);
        const r = await mod.extraerAdjunto(comoArchivo('cosa.bin', bin));
        ok('navegador · binario desconocido devuelve aviso legible', r.texto === '' && r.avisos.some((a) => /Formato no reconocido/.test(a)), JSON.stringify(r.avisos));

        const doc = await mod.extraerAdjunto(comoArchivo('viejo.doc', bin));
        ok('navegador · .doc antiguo avisa que no se lee', doc.texto === '' && doc.avisos.some((a) => /formato \.doc antiguo/.test(a)), JSON.stringify(doc.avisos));

        const rtf = await mod.extraerAdjunto(comoArchivo('solo.rtf', Buffer.from('{\\rtf1\\ansi }', 'latin1')));
        ok('navegador · RTF vacío no rompe', typeof rtf.texto === 'string' && rtf.caracteres === rtf.texto.length);

        // Un archivo con extensión rara NO debe lanzar: devuelve el objeto
        // normalizado con el aviso y texto vacío (contrato a1).
        let lanzo = null;
        let raro = null;
        try {
            raro = await mod.extraerAdjunto(comoArchivo('expediente.xyz', bin));
        } catch (e) {
            lanzo = e;
        }
        ok('navegador · extensión desconocida no lanza excepción', lanzo === null, lanzo ? String(lanzo.message || lanzo) : 'sin excepción');
        ok('navegador · extensión desconocida devuelve aviso legible',
            raro && typeof raro.texto === 'string' && raro.texto === '' && Array.isArray(raro.avisos) && raro.avisos.some((a) => /Formato no reconocido/.test(a)),
            JSON.stringify(raro && raro.avisos));
        ok('navegador · el resultado tiene la forma esperada',
            raro && typeof raro.nombre === 'string' && typeof raro.tipo === 'string' && typeof raro.caracteres === 'number' && typeof raro.recortado === 'boolean');

        const zip = await zipDe({ 'video.mp4': Buffer.from([0, 0, 0, 1]), 'programa.exe': Buffer.from([0x4d, 0x5a, 0, 0]) });
        const rz = await mod.extraerAdjunto(comoArchivo('solo-video.zip', zip));
        ok('navegador · ZIP sin texto avisa', rz.texto === '' && rz.avisos.some((a) => /no tiene archivos de texto legibles/.test(a)), JSON.stringify(rz.avisos));

        const grande = { name: 'enorme.txt', size: 9 * 1024 * 1024, arrayBuffer: async () => { throw new Error('no se debe leer'); } };
        const rg = await mod.extraerAdjunto(grande);
        ok('navegador · archivo > 8 MB se rechaza sin leerlo', rg.texto === '' && rg.avisos.some((a) => /supera 8 MB/.test(a)), JSON.stringify(rg.avisos));
    }

    // Contexto para el modelo
    {
        const listos = [
            { nombre: 'a.txt', tipo: 'txt', texto: 'Texto del contrato A', caracteres: 19 },
            { nombre: 'b.docx', tipo: 'docx', texto: 'Texto del contrato B', caracteres: 19 }
        ];
        const ctx = mod.construirContextoAdjuntos(listos, 100000);
        ok('contexto · incluye cada adjunto con su nombre', /--- Archivo adjunto: a\.txt \(txt\) ---/.test(ctx) && /--- Archivo adjunto: b\.docx \(docx\) ---/.test(ctx));
        ok('contexto · incluye el texto', /Texto del contrato A/.test(ctx) && /Texto del contrato B/.test(ctx));
        const corto = mod.construirContextoAdjuntos(listos, 25);
        ok('contexto · respeta el máximo de caracteres', /\[recortado\]/.test(corto) && !corto.includes('Texto del contrato B'), JSON.stringify(corto.slice(-80)));
        ok('contexto · sin adjuntos devuelve cadena vacía', mod.construirContextoAdjuntos([], 100) === '');
    }

    // Aceptación y acept
    ok('acept · .pdf/.docx/.zip se aceptan', mod.aceptaArchivo('x.pdf') && mod.aceptaArchivo('x.docx') && mod.aceptaArchivo('x.zip'));
    ok('acept · .exe no se acepta', mod.aceptaArchivo('virus.exe') === false);
    ok('acept · ACCEPT_ATRIBUTO incluye extensiones y text/*', /\.docx/.test(mod.ACCEPT_ATRIBUTO) && /text\/\*/.test(mod.ACCEPT_ATRIBUTO));
    ok('iconos · distintos por tipo', mod.iconoAdjunto('a.pdf') === '📕' && mod.iconoAdjunto('a.docx') === '📝' && mod.iconoAdjunto('a.zip') === '📦' && mod.iconoAdjunto('a.xlsx') === '📊');
}

// ---------------------------------------------------------------- 3. Servidor HTTP

async function probarServidor() {
    const puerto = 4119;
    const srv = spawn(process.execPath, ['server.js', '--puerto=' + puerto], { cwd: raiz, stdio: 'ignore' });
    const base = 'http://127.0.0.1:' + puerto;
    try {
        let arriba = false;
        const t0 = Date.now();
        while (Date.now() - t0 < 45000 && !arriba) {
            await new Promise((r) => setTimeout(r, 250));
            try {
                const r = await fetch(base + '/api/salud');
                if (r.ok) arriba = true;
            } catch (e) { /* todavía no */ }
        }
        ok('servidor · arrancó en :' + puerto, arriba);
        if (!arriba) return;

        const docx = await docxMinimo('Texto DOCX desde el servidor.');
        const zip = await zipDe({
            'contrato.txt': 'Contrato recibido por el servidor: cláusula penal.',
            'dentro.docx': docx
        });

        const r1 = await fetch(base + '/api/adjunto/extraer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3500' },
            body: JSON.stringify({ nombre: 'expediente.zip', base64: zip.toString('base64') })
        });
        const d1 = await r1.json();
        ok('servidor · POST /api/adjunto/extraer ZIP → 200', r1.status === 200, 'status ' + r1.status);
        ok('servidor · CORS local en /api/adjunto/extraer', r1.headers.get('access-control-allow-origin') === 'http://localhost:3500', r1.headers.get('access-control-allow-origin'));
        ok('servidor · extrae TXT y DOCX del ZIP', /Contrato recibido por el servidor/.test(d1.texto || '') && /Texto DOCX desde el servidor/.test(d1.texto || ''), (d1.caracteres || 0) + ' car.');
        ok('servidor · devuelve el formato esperado', d1.nombre === 'expediente.zip' && d1.tipo === 'zip' && typeof d1.caracteres === 'number' && Array.isArray(d1.avisos));

        const r2 = await fetch(base + '/api/adjunto/extraer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nombre: 'contrato.docx', base64: docx.toString('base64') })
        });
        const d2 = await r2.json();
        ok('servidor · DOCX directo → 200 con texto', r2.status === 200 && /Texto DOCX desde el servidor/.test(d2.texto || ''));

        const r3 = await fetch(base + '/api/adjunto/extraer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nombre: 'sin-contenido.txt' })
        });
        const d3 = await r3.json();
        ok('servidor · sin base64 → 400 con mensaje claro', r3.status === 400 && /Falta el contenido del archivo/.test(d3.error || ''), JSON.stringify(d3));

        const r4 = await fetch(base + '/api/adjunto/extraer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3500' },
            body: JSON.stringify({ base64: zip.toString('base64') })
        });
        const d4 = await r4.json();
        ok('servidor · sin nombre → 400 con mensaje claro', r4.status === 400 && /Falta el nombre del archivo/.test(d4.error || ''), JSON.stringify(d4));

        const r5 = await fetch(base + '/api/adjunto/extraer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3500' },
            body: JSON.stringify({ nombre: 'nota.txt', base64: Buffer.from('Hola servidor: despido.').toString('base64') })
        });
        const d5 = await r5.json();
        ok('servidor · TXT plano → 200 con texto', r5.status === 200 && /Hola servidor: despido/.test(d5.texto || ''));
    } finally {
        srv.kill();
    }
}

/** Los dos helpers nuevos que resumen los formatos admitidos (navegador y servidor). */
async function probarFormatosLegibles() {
    const mod = await import('../js/adjuntos.js');
    const texto = mod.tiposAceptadosLegibles();
    ok('formatos · el navegador lista los formatos admitidos',
        texto.includes('docx') && texto.includes('zip') && texto.includes('OCR'), texto.slice(0, 90));
    const srv = require('../servidor/adjuntos.cjs');
    const suyo = srv.formatosAdmitidosLegibles();
    ok('formatos · el servidor lista los formatos admitidos',
        suyo.includes('docx') && suyo.includes('zip') && suyo.includes('png'), suyo.slice(0, 90));
}

async function main() {
    probarEstatica();
    if (!JSZip) {
        console.log('FALLA jszip no está instalado: ejecuta «npm install»');
        process.exit(1);
    }
    await probarFormatosLegibles();
    await probarNavegador();
    await probarServidor();

    const fallos = resultados.filter((r) => !r.bien).length;
    console.log('\n' + (resultados.length - fallos) + '/' + resultados.length + ' OK' + (fallos ? '  (' + fallos + ' FALLAS)' : ''));
    process.exit(fallos ? 1 : 0);
}

main().catch((e) => {
    console.error('ERROR en la prueba:', e && e.message ? e.message : e);
    process.exit(2);
});
