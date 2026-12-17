// scripts/verificar-instalador.mjs — prueba del instalable de Windows sin ejecutarlo.
// Lee el .exe por dentro: cabecera MZ, pie JLUYPAK1, y el directorio central del ZIP
// adjunto (6.510 leyes, índices, node.exe, lanzador, node_modules, OCR; y que NO
// entren dist/ ni temporales "_"). También valida el .ps1 y el npm script.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
let ok = 0;
let fallos = 0;
function check(nombre, condicion, detalle) {
    if (condicion) { ok++; console.log('  OK  ' + nombre + (detalle ? ' — ' + detalle : '')); }
    else { fallos++; console.log('  FALLA  ' + nombre + (detalle ? ' — ' + detalle : '')); }
}
function version() {
    const crudo = fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8');
    const m = crudo.match(/"version"\s*:\s*"([^"]+)"/);
    return (m && m[1]) || '0.0.0';
}
function leerDirectorioCentral(fd, inicioZip, largoZip) {
    const fin = inicioZip + largoZip;
    const ventana = Math.min(70000, largoZip);
    const bufFin = Buffer.alloc(ventana);
    fs.readSync(fd, bufFin, 0, ventana, fin - ventana);
    let posEocd = -1;
    for (let i = ventana - 22; i >= 0; i--) {
        if (bufFin.readUInt32LE(i) === 0x06054b50) { posEocd = i; break; }
    }
    if (posEocd < 0) throw new Error('No se encontro el fin del ZIP (EOCD).');
    const entradas = bufFin.readUInt16LE(posEocd + 10);
    const cdTam = bufFin.readUInt32LE(posEocd + 12);
    const cdOff = bufFin.readUInt32LE(posEocd + 16);
    if (cdTam === 0 || cdOff === 0) throw new Error('Directorio central vacio.');
    if (cdOff + cdTam > largoZip) throw new Error('El directorio central se sale del paquete.');
    const cd = Buffer.alloc(cdTam);
    fs.readSync(fd, cd, 0, cdTam, inicioZip + cdOff);
    const nombres = [];
    let p = 0;
    while (p + 46 <= cd.length && cd.readUInt32LE(p) === 0x02014b50) {
        const nl = cd.readUInt16LE(p + 28);
        const el = cd.readUInt16LE(p + 30);
        const cl = cd.readUInt16LE(p + 32);
        nombres.push(cd.toString('utf8', p + 46, p + 46 + nl));
        p += 46 + nl + el + cl;
    }
    return { entradas, nombres };
}
function main() {
    console.log('VERIFICAR INSTALADOR — Juez Ley UY v' + version());
    const ruta = path.join(RAIZ, 'dist', 'instalador', 'JuezLeyUY-Setup-' + version() + '.exe');
    check('el instalador existe', fs.existsSync(ruta), ruta);
    if (!fs.existsSync(ruta)) { fin(); return; }
    const tam = fs.statSync(ruta).size;
    const fd = fs.openSync(ruta, 'r');
    const cab = Buffer.alloc(2);
    fs.readSync(fd, cab, 0, 2, 0);
    check('cabecera MZ (es un .exe de Windows)', cab.toString('latin1') === 'MZ');
    const pie = Buffer.alloc(24);
    fs.readSync(fd, pie, 0, 24, tam - 24);
    const magia = pie.toString('ascii', 0, 8);
    const offsetZip = Number(pie.readBigInt64LE(8));
    const largoZip = Number(pie.readBigInt64LE(16));
    check('pie JLUYPAK1', magia === 'JLUYPAK1', magia);
    check('pie coherente con el tamano del archivo', offsetZip > 0 && largoZip > 0 && offsetZip + largoZip + 24 === tam,
        'offset ' + offsetZip + ' + ' + (largoZip / 1048576).toFixed(2) + ' MB + 24 = ' + tam);
    check('pesa mas de 130 MB (trae node.exe)', tam > 130 * 1048576, (tam / 1048576).toFixed(2) + ' MB');
    let dir = null;
    try { dir = leerDirectorioCentral(fd, offsetZip, largoZip); }
    catch (e) { check('directorio central legible', false, e.message); }
    fs.closeSync(fd);
    if (dir) {
        const n = dir.nombres;
        check('directorio central legible', n.length > 10000, n.length + ' entradas');
        const txt = n.filter((x) => x.startsWith('leyes/') && x.endsWith('.txt')).length;
        check('6.510 leyes .txt', txt === 6510, String(txt));
        check('indices leyes/busqueda.json|indice.json|textos.json',
            ['leyes/busqueda.json', 'leyes/indice.json', 'leyes/textos.json'].every((f) => n.includes(f)));
        check('lanzador JuezLeyUY.exe', n.includes('JuezLeyUY.exe'));
        check('node.exe incluido', n.includes('node.exe'));
        check('server.js e index.html', n.includes('server.js') && n.includes('index.html'));
        check('node_modules (express)', n.includes('node_modules/express/package.json'));
        check('OCR (tessdata spa)', n.includes('servidor/tessdata/spa.traineddata.gz'));
        const dist = n.filter((x) => x.startsWith('dist/'));
        check('NO entra dist/ dentro del instalador', dist.length === 0, dist.slice(0, 3).join(', ') || '0');
        const temp = n.filter((x) => path.basename(x).startsWith('_'));
        check('NO entran temporales "_"', temp.length === 0, temp.slice(0, 3).join(', ') || '0');
        const zips = n.filter((x) => /\.(zip|rar|7z)$/i.test(x));
        check('NO entran ZIP sueltos', zips.length === 0, zips.slice(0, 3).join(', ') || '0');
    }
    const ps1 = fs.readFileSync(path.join(RAIZ, 'scripts', 'instalador-win.ps1'), 'utf8');
    check('instalador-win.ps1 llama a node scripts/instalador.mjs', /node\s+scripts[\\/]instalador\.mjs/.test(ps1));
    const instaladorMjs = fs.readFileSync(path.join(RAIZ, 'scripts', 'instalador.mjs'), 'utf8');
    check('scripts/instalador.mjs arma JuezLeyUY-Setup-<version>.exe',
        instaladorMjs.includes('JuezLeyUY-Setup-') && instaladorMjs.includes('JLUYPAK1'));
    check('scripts/instalador.mjs excluye dist/ y temporales "_"',
        instaladorMjs.includes("'dist'") && instaladorMjs.includes("startsWith('_')"));
    fin();
}
function fin() {
    console.log('');
    if (fallos === 0) console.log('TODO OK — ' + ok + ' comprobaciones del instalador');
    else console.log(fallos + ' FALLAS de ' + (ok + fallos) + ' comprobaciones');
    process.exit(fallos === 0 ? 0 : 1);
}
main();
