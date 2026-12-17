// probar-ocr.mjs — pruebas del motor OCR (lectura de imágenes y escaneos).
//
// Verifica:
//   1. El motor local (servidor/ocr.cjs, tesseract.js + servidor/tessdata) está
//      listo y lee texto de una imagen PNG generada aquí mismo.
//   2. El extractor del servidor (servidor/adjuntos.cjs) pasa a texto:
//      imágenes PNG/JPEG, imágenes dentro de ZIP y PDF que es un escaneo.
//   3. El navegador (js/adjuntos.js) acepta imágenes y, sin servidor local, avisa
//      que el OCR vive en el servidor y que hay que arrancar «npm start».
//   4. La interfaz (index.html) ofrece elegir imágenes y explica el OCR.
//   5. El servidor HTTP real: GET /api/ocr/estado, POST /api/adjunto/extraer
//      con una imagen y /api/salud con el estado del OCR.
//
// Ejecuta:  node scripts/probar-ocr.mjs
import fs from 'node:fs';
import path from 'node:path';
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
const omitir = (nombre, detalle) => {
    console.log('OMIT ' + nombre + (detalle ? ' — ' + detalle : ''));
};

const ocr = require(path.join(raiz, 'servidor', 'ocr.cjs'));
const adjuntos = require(path.join(raiz, 'servidor', 'adjuntos.cjs'));
const { pngConTexto, rgbaConTexto } = await import('./imagen-ocr-prueba.mjs');

let jpegJs = null;
try {
    jpegJs = require('jpeg-js');
} catch (e) {
    jpegJs = null;
}
let JSZip = null;
try {
    JSZip = require('jszip');
} catch (e) {
    JSZip = null;
}

const TEXTO = 'HURTO AGRAVADO';
const esperaTexto = (t) => /HURT/i.test(String(t || ''));

// ---------------------------------------------------------------- PDF escaneado

/** PDF mínimo de una página cuyo contenido es UNA imagen JPEG (un escaneo). */
function pdfEscaneadoCon(jpeg) {
    const partes = [];
    const objetos = [];
    const anotar = (n, cuerpo) => {
        objetos[n] = Buffer.concat([Buffer.from(n + ' 0 obj\n', 'latin1'), cuerpo, Buffer.from('\nendobj\n', 'latin1')]);
    };
    const contenido = Buffer.from('q 200 0 0 60 0 0 cm /Im0 Do Q', 'latin1');
    anotar(1, Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'));
    anotar(2, Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>', 'latin1'));
    anotar(3, Buffer.from('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 60] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>', 'latin1'));
    anotar(4, Buffer.concat([
        Buffer.from('<< /Type /XObject /Subtype /Image /Width 200 /Height 60 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n', 'latin1'),
        jpeg,
        Buffer.from('\nendstream', 'latin1')
    ]));
    anotar(5, Buffer.concat([Buffer.from('<< /Length ' + contenido.length + ' >>\nstream\n', 'latin1'), contenido, Buffer.from('\nendstream', 'latin1')]));

    partes.push(Buffer.from('%PDF-1.4\n', 'latin1'));
    const xref = [0];
    let pos = partes[0].length;
    for (let n = 1; n <= 5; n++) {
        xref[n] = pos;
        partes.push(objetos[n]);
        pos += objetos[n].length;
    }
    const tabla = ['xref', '0 6', '0000000000 65535 f '];
    for (let n = 1; n <= 5; n++) tabla.push(String(xref[n]).padStart(10, '0') + ' 00000 n ');
    tabla.push('trailer', '<< /Size 6 /Root 1 0 R >>', 'startxref', String(pos), '%%EOF');
    partes.push(Buffer.from(tabla.join('\n') + '\n', 'latin1'));
    return Buffer.concat(partes);
}

// ---------------------------------------------------------------- 1. Motor OCR

async function probarMotor() {
    const estado = ocr.estado();
    ok('motor · OCR disponible', estado.disponible === true, JSON.stringify(estado));
    ok('motor · datos de español (spa) presentes', (estado.idiomas || []).includes('spa'), (estado.idiomas || []).join('+'));
    ok('motor · reconoce el idioma inglés (eng) como apoyo', (estado.idiomas || []).includes('eng'));
    if (!estado.disponible) return;

    const png = pngConTexto(TEXTO);
    const r = await ocr.reconocer(png);
    ok('motor · lee texto de un PNG («HURTO AGRAVADO»)', esperaTexto(r.texto), JSON.stringify(r.texto));
    ok('motor · informa confianza del reconocimiento', Number(r.confianza) >= 40, 'confianza ' + r.confianza);

    let errVacia = '';
    try {
        await ocr.reconocer(Buffer.alloc(0));
    } catch (e) {
        errVacia = e.message;
    }
    ok('motor · imagen vacía se rechaza con mensaje claro', /vacía/.test(errVacia), errVacia);

    let errNoImagen = '';
    try {
        await ocr.reconocer(Buffer.from('esto no es una imagen, es texto plano'));
    } catch (e) {
        errNoImagen = e.message;
    }
    ok('motor · archivo que no es imagen se rechaza', /no parece una imagen válida/.test(errNoImagen), errNoImagen);

    const blanco = pngConTexto(' ');
    const rb = await ocr.reconocer(blanco);
    ok('motor · imagen en blanco no rompe (texto vacío)', typeof rb.texto === 'string' && rb.texto.trim() === '', JSON.stringify(rb.texto));

    ok('motor · detecta imagen por cabecera (PNG/JPEG)', ocr.esImagenPorBytes(png) === true && ocr.esImagenPorBytes(Buffer.from('hola mundo')) === false);
}

// ---------------------------------------------------------------- 2. Extractor servidor

async function probarExtractorServidor() {
    ok('servidor · extensiones admitidas incluyen imágenes', adjuntos.EXTENSIONES_ADMITIDAS.includes('png') && adjuntos.EXTENSIONES_ADMITIDAS.includes('jpg'));

    const png = pngConTexto(TEXTO);
    const r = await adjuntos.extraer({ nombre: 'escaneo.png', base64: png.toString('base64') });
    ok('servidor · extrae texto de una imagen PNG', esperaTexto(r.texto), JSON.stringify(r.texto));
    ok('servidor · avisa que la imagen se leyó con OCR', (r.avisos || []).some((a) => /OCR/.test(a)), JSON.stringify(r.avisos));

    if (jpegJs) {
        const imagen = rgbaConTexto(TEXTO);
        const jpeg = Buffer.from(jpegJs.encode({ data: Buffer.from(imagen.datos), width: imagen.ancho, height: imagen.alto }, 90).data);
        const rj = await adjuntos.extraer({ nombre: 'foto.jpg', base64: jpeg.toString('base64') });
        ok('servidor · extrae texto de una foto JPEG', esperaTexto(rj.texto), JSON.stringify(rj.texto));

        const pdf = pdfEscaneadoCon(jpeg);
        const rp = await adjuntos.extraer({ nombre: 'escaneado.pdf', base64: pdf.toString('base64') });
        ok('servidor · PDF que es un escaneo se lee con OCR', esperaTexto(rp.texto), JSON.stringify((rp.texto || '').slice(0, 80)));
        ok('servidor · avisa que el PDF es escaneado', (rp.avisos || []).some((a) => /OCR/.test(a)) || (rp.avisos || []).some((a) => /escaneada/.test(a)), JSON.stringify(rp.avisos));
    } else {
        omitir('servidor · foto JPEG y PDF escaneado', 'falta jpeg-js (npm install --include=dev)');
    }

    if (JSZip) {
        const z = new JSZip();
        z.file('demanda.txt', 'Texto de la demanda.');
        z.file('escaneo.png', png);
        const zipBuf = await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
        const rz = await adjuntos.extraer({ nombre: 'expediente.zip', base64: zipBuf.toString('base64') });
        ok('servidor · ZIP con texto + imagen lee ambos', /Texto de la demanda/.test(rz.texto || '') && esperaTexto(rz.texto), JSON.stringify((rz.texto || '').slice(0, 100)));
    } else {
        omitir('servidor · ZIP con imagen', 'falta jszip');
    }
}

// ---------------------------------------------------------------- 3. Navegador (js/adjuntos.js)

function comoArchivo(nombre, contenido) {
    const buf = Buffer.isBuffer(contenido) ? contenido : Buffer.from(String(contenido), 'utf8');
    return {
        name: nombre,
        size: buf.length,
        type: '',
        arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)
    };
}

async function probarNavegador() {
    const mod = await import('../js/adjuntos.js');
    ok('navegador · acepta .png/.jpg/.webp', mod.aceptaArchivo('foto.png') && mod.aceptaArchivo('foto.jpg') && mod.aceptaArchivo('foto.webp'));
    ok('navegador · icono de imagen (🖼️)', mod.iconoAdjunto('foto.jpg') === '🖼️');
    ok('navegador · accept del input incluye image/*', /image\/\*/.test(mod.ACCEPT_ATRIBUTO) && /\.png/.test(mod.ACCEPT_ATRIBUTO));

    // Servidor local apagado: ningún fetch local responde.
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = async () => {
        throw new TypeError('simulado: servidor apagado');
    };
    try {
        const enlace = await import('../js/servidor.js');
        if (typeof enlace.olvidarServidor === 'function') enlace.olvidarServidor();

        const png = pngConTexto(TEXTO);
        const r = await mod.extraerAdjunto(comoArchivo('escaneo.png', png));
        ok('navegador · imagen sin servidor explica que el OCR es del servidor', r.texto === '' && (r.avisos || []).some((a) => /OCR/.test(a) && /npm start/.test(a)), JSON.stringify(r.avisos));

        if (JSZip) {
            const z = new JSZip();
            z.file('foto.png', png);
            const zipBuf = await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
            const rz = await mod.extraerAdjunto(comoArchivo('con-fotos.zip', zipBuf));
            ok('navegador · ZIP con imágenes va al OCR del servidor', rz.texto === '' && (rz.avisos || []).some((a) => /OCR/.test(a)), JSON.stringify(rz.avisos));
        }
    } finally {
        globalThis.fetch = fetchOriginal;
    }
}

// ---------------------------------------------------------------- 4. Interfaz

function probarInterfaz() {
    const html = leer('index.html');
    ok('interfaz · el input de archivos acepta imágenes', /accept="[^"]*image\/\*/.test(html) && /accept="[^"]*\.png/.test(html));
    ok('interfaz · la ayuda menciona imágenes y OCR', /OCR/.test(html) && /(imagen|foto|escaneo)/i.test(html));
}

// ---------------------------------------------------------------- 5. Servidor HTTP

/** Busca un puerto libre en 127.0.0.1 para no chocar con servidores ya abiertos. */
function puertoLibre() {
    return new Promise((resolve, reject) => {
        const net = require('node:net');
        const s = net.createServer();
        s.once('error', reject);
        s.listen(0, '127.0.0.1', () => {
            const p = s.address().port;
            s.close(() => resolve(p));
        });
    });
}

async function probarServidorHttp() {
    const puerto = await puertoLibre();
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
        ok('http · servidor arrancó en :' + puerto, arriba);
        if (!arriba) return;

        const rs = await fetch(base + '/api/salud');
        const ds = await rs.json();
        ok('http · /api/salud informa el estado del OCR', !!(ds.ocr && ds.ocr.disponible === true), JSON.stringify(ds.ocr));

        const re = await fetch(base + '/api/ocr/estado', { headers: { Origin: 'http://localhost:3500' } });
        const de = await re.json();
        ok('http · GET /api/ocr/estado → 200 con idiomas', re.status === 200 && de.disponible === true && (de.idiomas || []).includes('spa'), JSON.stringify(de));
        ok('http · CORS local en /api/ocr/estado', re.headers.get('access-control-allow-origin') === 'http://localhost:3500', String(re.headers.get('access-control-allow-origin')));

        const png = pngConTexto(TEXTO);
        const rx = await fetch(base + '/api/adjunto/extraer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3500' },
            body: JSON.stringify({ nombre: 'escaneo.png', base64: png.toString('base64') })
        });
        const dx = await rx.json();
        ok('http · POST /api/adjunto/extraer con PNG → 200', rx.status === 200, 'status ' + rx.status);
        ok('http · la imagen llega como texto al chat', esperaTexto(dx.texto), JSON.stringify((dx.texto || '').slice(0, 80)));
        ok('http · el aviso de OCR viaja en la respuesta', (dx.avisos || []).some((a) => /OCR/.test(a)), JSON.stringify(dx.avisos));
    } finally {
        try {
            srv.kill('SIGKILL');
        } catch (e) {
            /* ya estaba muerto */
        }
    }
}

async function main() {
    await probarMotor();
    await probarExtractorServidor();
    await probarNavegador();
    probarInterfaz();
    await probarServidorHttp();

    await ocr.apagarMotor();
    const fallos = resultados.filter((r) => !r.bien).length;
    console.log('\n' + (resultados.length - fallos) + '/' + resultados.length + ' OK' + (fallos ? '  (' + fallos + ' FALLAS)' : ''));
    process.exit(fallos ? 1 : 0);
}

main().catch((e) => {
    console.error('ERROR en la prueba:', e && e.message ? e.message : e);
    process.exit(2);
});
