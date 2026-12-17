// scripts/instalador.mjs — arma el INSTALABLE de Windows: JuezLeyUY-Setup-<version>.exe
//
// Qué hace, en orden:
//   1. Copia el proyecto completo al paquete: código + las 6.510 leyes + índices +
//      node_modules + node.exe (runtime portátil) + el lanzador JuezLeyUY.exe.
//      Nada de dist/, .git, .cerebro-db, logs ni temporales con "_".
//   2. Comprime ese árbol en un ZIP (deflate propio con zlib + CRC32).
//   3. Compila el stub de instalador (scripts/exe/instalador.cs -> winexe con csc.exe)
//      y el lanzador (scripts/exe/lanzador.cs -> JuezLeyUY.exe, con el icono).
//   4. Pega: [stub .exe] + [ZIP] + [pie de 24 bytes: "JLUYPAK1" + offset + largo].
//   5. Verifica el resultado leyendo el pie y el ZIP por dentro.
//
// Uso:
//   npm run instalador                -> dist/instalador/JuezLeyUY-Setup-<version>.exe
//   node scripts/instalador.mjs --sin-node   -> no incluye node.exe (usa el Node del sistema)
//   node scripts/instalador.mjs --salida=archivo.exe
//
// El .exe resultante instala en %LOCALAPPDATA%\JuezLeyUY y queda listo sin internet.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DIR_SALIDA = path.join(RAIZ, 'dist', 'instalador');

const SIN_NODE = process.argv.includes('--sin-node');
const ARG_SALIDA = process.argv.find((a) => a.startsWith('--salida='));

const EXCLUIR_DIR = new Set([
    'dist', '.git', '.cache', 'coverage', '_prueba_entrega', '.vscode',
    '.cerebro-db', '.mcp-descargas', '.cerebro-papelera', '.idea'
]);
const EXCLUIR_EXT = ['.log', '.tmp', '.bak', '.zip', '.rar', '.7z', '.msi'];
const EXCLUIR_NOMBRE = new Set(['MANIFIESTO-ENTREGA.json', 'VERSION-INSTALADA.txt', 'nueva.txt']);

function excluir(nombre) {
    if (EXCLUIR_NOMBRE.has(nombre)) return true;
    if (nombre.startsWith('_') || nombre.startsWith('.')) return true;
    const bajo = nombre.toLowerCase();
    if (EXCLUIR_EXT.some((e) => bajo.endsWith(e))) return true;
    return false;
}

function listar(dir, base, salida) {
    let entradas;
    try { entradas = fs.readdirSync(dir, { withFileTypes: true }); }
    catch { return; }
    for (const e of entradas) {
        const abs = path.join(dir, e.name);
        const rel = base ? base + '/' + e.name : e.name;
        if (e.isSymbolicLink()) continue;
        if (e.isDirectory()) {
            if (base === '' && EXCLUIR_DIR.has(e.name)) continue;
            if (e.name === '.bin') continue;
            listar(abs, rel, salida);
            continue;
        }
        if (excluir(e.name)) continue;
        salida.push({ abs, rel });
    }
}

// ---------- CRC32 ----------
const TABLA_CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c >>> 0;
    }
    return t;
})();

function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ TABLA_CRC[(c ^ buf[i]) & 0xFF];
    return (c ^ 0xFFFFFFFF) >>> 0;
}

function fechaDos(d) {
    const hora = ((d.getHours() & 0x1F) << 11) | ((d.getMinutes() & 0x3F) << 5) | ((Math.floor(d.getSeconds() / 2)) & 0x1F);
    const fecha = (((d.getFullYear() - 1980) & 0x7F) << 9) | (((d.getMonth() + 1) & 0x0F) << 5) | (d.getDate() & 0x1F);
    return { hora, fecha };
}

// ---------- Escritura del ZIP (clásico, sin ZIP64: el total queda lejos de 4 GB) ----------
function escribirZip(fd, entradas, avance) {
    const central = [];
    let pos = 0;
    const escribir = (buf) => { fs.writeSync(fd, buf); pos += buf.length; };

    for (let i = 0; i < entradas.length; i++) {
        const e = entradas[i];
        const datos = fs.readFileSync(e.abs);
        const st = fs.statSync(e.abs);
        const { hora, fecha } = fechaDos(st.mtime);
        const crc = crc32(datos);
        const nivel = datos.length > 20 * 1024 * 1024 ? 4 : 6;
        const comprimido = zlib.deflateRawSync(datos, { level: nivel });
        const usarDeflate = comprimido.length < datos.length;
        const metodo = usarDeflate ? 8 : 0;
        const cuerpo = usarDeflate ? comprimido : datos;
        const nombre = Buffer.from(e.rel.replace(/\\/g, '/'), 'utf8');
        const desplazamiento = pos;

        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0x0800, 6); // nombres en UTF-8
        local.writeUInt16LE(metodo, 8);
        local.writeUInt16LE(hora, 10);
        local.writeUInt16LE(fecha, 12);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(cuerpo.length, 18);
        local.writeUInt32LE(datos.length, 22);
        local.writeUInt16LE(nombre.length, 26);
        local.writeUInt16LE(0, 28);
        escribir(local);
        escribir(nombre);
        escribir(cuerpo);

        central.push({ nombre, metodo, hora, fecha, crc, csize: cuerpo.length, usize: datos.length, desplazamiento });
        if (avance && (i % 500 === 0 || i === entradas.length - 1)) avance(i + 1, entradas.length, e.rel);
    }

    const inicioCentral = pos;
    for (const c of central) {
        const cab = Buffer.alloc(46);
        cab.writeUInt32LE(0x02014b50, 0);
        cab.writeUInt16LE(20, 4);
        cab.writeUInt16LE(20, 6);
        cab.writeUInt16LE(0x0800, 8);
        cab.writeUInt16LE(c.metodo, 10);
        cab.writeUInt16LE(c.hora, 12);
        cab.writeUInt16LE(c.fecha, 14);
        cab.writeUInt32LE(c.crc, 16);
        cab.writeUInt32LE(c.csize, 20);
        cab.writeUInt32LE(c.usize, 24);
        cab.writeUInt16LE(c.nombre.length, 28);
        cab.writeUInt16LE(0, 30); // extra
        cab.writeUInt16LE(0, 32); // comentario
        cab.writeUInt16LE(0, 34); // disco
        cab.writeUInt16LE(0, 36); // atributos internos
        cab.writeUInt32LE(0, 38); // atributos externos
        cab.writeUInt32LE(c.desplazamiento, 42);
        escribir(cab);
        escribir(c.nombre);
    }
    const largoCentral = pos - inicioCentral;

    const fin = Buffer.alloc(22);
    fin.writeUInt32LE(0x06054b50, 0);
    fin.writeUInt16LE(0, 4);
    fin.writeUInt16LE(0, 6);
    fin.writeUInt16LE(central.length, 8);
    fin.writeUInt16LE(central.length, 10);
    fin.writeUInt32LE(largoCentral, 12);
    fin.writeUInt32LE(inicioCentral, 16);
    fin.writeUInt16LE(0, 20);
    escribir(fin);

    return { pos, central: central.length };
}

// ---------- Compilación de los dos .cs con csc.exe (framework de Windows) ----------
function csc() {
    const candidatos = [
        path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
        path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')
    ];
    for (const c of candidatos) if (fs.existsSync(c)) return c;
    return null;
}

function compilar(compilador, fuente, salidaExe, extra) {
    const args = ['/nologo', '/target:winexe', '/optimize+', '/out:' + salidaExe].concat(extra || [], [fuente]);
    const r = execFileSync(compilador, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (!fs.existsSync(salidaExe)) throw new Error('csc no generó ' + salidaExe + ': ' + r);
}

function versionProyecto() {
    const crudo = fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8');
    const m = crudo.match(/"version"\s*:\s*"([^"]+)"/);
    return (m && m[1]) || '0.0.0';
}

function main() {
    const version = versionProyecto();
    const compilador = csc();
    if (!compilador) {
        console.error('No se encontró csc.exe (viene con Windows en Microsoft.NET\\Framework\\v4.0.30319).');
        process.exit(1);
    }
    console.log('Instalador de Juez Ley UY v' + version);

    fs.mkdirSync(DIR_SALIDA, { recursive: true });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jluy-setup-'));

    // 1) Compilar lanzador y stub.
    console.log('  compilando lanzador y stub...');
    const ico = path.join(RAIZ, 'assets', 'icono-balanza.ico');
    const extraIco = fs.existsSync(ico) ? ['/win32icon:' + ico] : [];

    const lanzadorExe = path.join(tmp, 'JuezLeyUY.exe');
    compilar(compilador, path.join(__dirname, 'exe', 'lanzador.cs'), lanzadorExe, extraIco);

    const stubCs = path.join(tmp, 'instalador.cs');
    const fuenteStub = fs.readFileSync(path.join(__dirname, 'exe', 'instalador.cs'), 'utf8')
        .replace(/VERSION = "@VERSION@"/, 'VERSION = "' + version + '"');
    fs.writeFileSync(stubCs, fuenteStub, 'utf8');
    const stubExe = path.join(tmp, 'stub.exe');
    compilar(compilador, stubCs, stubExe, extraIco.concat([
        '/r:System.Windows.Forms.dll',
        '/r:System.Drawing.dll',
        '/r:System.IO.Compression.dll',
        '/r:System.IO.Compression.FileSystem.dll'
    ]));

    // 2) Listar el árbol que viaja: proyecto + node_modules + leyes + índices.
    const entradas = [];
    listar(RAIZ, '', entradas);
    // La raíz tiene node_modules y leyes dentro (listar ya entró: no estaban excluidas).
    // Añadidos especiales:
    entradas.push({ abs: lanzadorExe, rel: 'JuezLeyUY.exe' });
    let nodeIncluido = false;
    if (!SIN_NODE) {
        const nodePropio = process.execPath;
        if (nodePropio && fs.existsSync(nodePropio)) {
            entradas.push({ abs: nodePropio, rel: 'node.exe' });
            nodeIncluido = true;
        }
    }
    // Un solo nombre por ruta (por si algo quedó duplicado).
    const unicos = [];
    const vistos = new Set();
    for (const e of entradas) {
        if (vistos.has(e.rel)) continue;
        vistos.add(e.rel);
        unicos.push(e);
    }

    // Control duro: dentro del instalador no puede entrar dist/ (se autoincluiría)
    // ni temporales con "_" ni ZIPs sueltos.
    const dentroDist = unicos.filter((e) => e.rel.startsWith('dist/'));
    const temporales = unicos.filter((e) => path.basename(e.rel).startsWith('_'));
    const zipsSueltos = unicos.filter((e) => /\.(zip|rar|7z|msi)$/i.test(e.rel));
    if (dentroDist.length || temporales.length || zipsSueltos.length) {
        console.error('Contaminación en el paquete: dist/=' + dentroDist.length +
            ' temporales=' + temporales.length + ' zip=' + zipsSueltos.length);
        process.exit(1);
    }
    console.log('  control: dist/ dentro=0 · temporales=0 · zip sueltos=0');

    const hayLeyes = unicos.some((e) => e.rel === 'leyes/busqueda.json');
    const txt = unicos.filter((e) => e.rel.startsWith('leyes/') && e.rel.endsWith('.txt')).length;
    console.log('  archivos: ' + unicos.length + ' · leyes: ' + txt + ' · node.exe: ' + (nodeIncluido ? 'sí' : 'no'));
    if (!hayLeyes) console.log('  AVISO: falta leyes/busqueda.json (corré npm run leyes:reindexar).');

    // 3) Armar el .exe final: stub + ZIP + pie.
    const nombreFinal = 'JuezLeyUY-Setup-' + version + '.exe';
    const rutaFinal = ARG_SALIDA ? path.resolve(ARG_SALIDA) : path.join(DIR_SALIDA, nombreFinal);
    if (fs.existsSync(rutaFinal)) fs.unlinkSync(rutaFinal);
    fs.copyFileSync(stubExe, rutaFinal);
    const offsetZip = fs.statSync(rutaFinal).size;

    const fd = fs.openSync(rutaFinal, 'r+');
    fs.ftruncateSync(fd, offsetZip);
    fs.closeSync(fd);
    const fd2 = fs.openSync(rutaFinal, 'a');
    let ultimoAviso = 0;
    const { pos, central } = escribirZip(fd2, unicos, (hechos, total, rel) => {
        const pct = Math.floor((hechos * 100) / total);
        const ahora = Date.now();
        if (pct >= ultimoAviso + 5 || hechos === total) {
            ultimoAviso = pct;
            console.log('  empaquetando ' + String(pct).padStart(3) + '% (' + hechos + '/' + total + ')');
        }
    });
    const largoZip = pos;
    const pie = Buffer.alloc(24);
    pie.write('JLUYPAK1', 0, 'ascii');
    pie.writeBigInt64LE(BigInt(offsetZip), 8);
    pie.writeBigInt64LE(BigInt(largoZip), 16);
    fs.writeSync(fd2, pie);
    fs.closeSync(fd2);

    // 4) Verificación del propio .exe.
    const tam = fs.statSync(rutaFinal).size;
    const fdv = fs.openSync(rutaFinal, 'r');
    const pieLeido = Buffer.alloc(24);
    fs.readSync(fdv, pieLeido, 0, 24, tam - 24);
    const magia = pieLeido.toString('ascii', 0, 8);
    const off = Number(pieLeido.readBigInt64LE(8));
    const lar = Number(pieLeido.readBigInt64LE(16));
    fs.closeSync(fdv);

    if (magia !== 'JLUYPAK1' || off !== offsetZip || lar !== largoZip) {
        console.error('El pie del instalador no coincide. Abortado.');
        process.exit(1);
    }

    console.log('');
    console.log('Instalador generado: ' + path.relative(RAIZ, rutaFinal).replace(/\\/g, '/'));
    console.log('  Tamaño:   ' + (tam / 1048576).toFixed(2) + ' MB');
    console.log('  Stub:     ' + (offsetZip / 1024).toFixed(0) + ' KB');
    console.log('  Paquete:  ' + (largoZip / 1048576).toFixed(2) + ' MB · ' + central + ' archivos');
    console.log('  Leyes:    ' + txt + ' .txt');
    console.log('  Node:     ' + (nodeIncluido ? 'incluido (node.exe)' : 'usa el del sistema'));
    console.log('');
    console.log('Doble clic para instalar. Silencioso: ' + nombreFinal + ' /S /D="C:\\JuezLeyUY"');
    console.log('Opciones: /NOLNK (sin accesos directos)  /NOABRIR (no abrir al terminar)');

    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { }
}

main();
