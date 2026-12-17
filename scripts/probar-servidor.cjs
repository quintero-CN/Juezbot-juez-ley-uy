// Prueba de humo del servidor: arranca, consulta los endpoints y termina.
// Uso: node scripts/probar-servidor.cjs
const http = require('node:http');
const nucleo = require('../servidor/nucleo.cjs');

function pedir(puerto, metodo, ruta, cuerpo) {
    return new Promise((resolve, reject) => {
        const datos = cuerpo ? JSON.stringify(cuerpo) : null;
        const req = http.request({
            host: '127.0.0.1', port: puerto, path: ruta, method: metodo,
            headers: datos ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(datos) } : {}
        }, (res) => {
            const trozos = [];
            res.on('data', (c) => trozos.push(c));
            res.on('end', () => resolve({ estado: res.statusCode, tipo: res.headers['content-type'], cuerpo: Buffer.concat(trozos).toString('utf8') }));
        });
        req.on('error', reject);
        if (datos) req.write(datos);
        req.end();
    });
}

(async () => {
    const { servidor, puerto } = await nucleo.iniciar({ puerto: 4311, version: '1.2.0' });
    let fallos = 0;
    const ok = (nombre, cond, extra) => {
        console.log((cond ? '  OK  ' : '  FALLO ') + nombre + (extra ? ' — ' + extra : ''));
        if (!cond) fallos++;
    };

    try {
        const salud = await pedir(puerto, 'GET', '/api/salud');
        const s = JSON.parse(salud.cuerpo);
        ok('GET /api/salud', salud.estado === 200 && (s.estado === 'ok' || s.estado === 'cargando'), s.estado + ' · ' + s.fragmentos + ' fragmentos · ' + s.leyes + ' leyes');

        const inicio = await pedir(puerto, 'GET', '/');
        ok('GET / (index.html)', inicio.estado === 200 && inicio.cuerpo.includes('Proveedores y API Key'));

        const app = await pedir(puerto, 'GET', '/js/app.js');
        ok('GET /js/app.js', app.estado === 200 && app.cuerpo.includes('cargarCatalogo'));

        const estilos = await pedir(puerto, 'GET', '/styles.css');
        ok('GET /styles.css', estilos.estado === 200 && estilos.cuerpo.includes('.btn-config'));

        const buscar = await pedir(puerto, 'GET', '/api/buscar?q=hurto&limite=3');
        const b = JSON.parse(buscar.cuerpo);
        ok('GET /api/buscar?q=hurto', buscar.estado === 200 && Array.isArray(b.resultados) && b.resultados.length > 0, b.resultados && b.resultados[0] ? b.resultados[0].titulo + ' art. ' + b.resultados[0].articulo : 'sin resultados');
        ok('  …trae texto', !!(b.resultados && b.resultados[0] && b.resultados[0].texto.length > 40));

        const cobertura = await pedir(puerto, 'GET', '/api/cobertura');
        const c = JSON.parse(cobertura.cuerpo);
        ok('GET /api/cobertura', cobertura.estado === 200 && Array.isArray(c.leyes) && c.leyes.length > 1000, c.totalLeyes + ' leyes · ' + c.totalArticulos + ' artículos');

        const prov = await pedir(puerto, 'GET', '/api/llm/proveedores');
        const pv = JSON.parse(prov.cuerpo);
        ok('GET /api/llm/proveedores', prov.estado === 200 && pv.proveedores.length >= 10, pv.proveedores.length + ' proveedores');

        const zai = await pedir(puerto, 'POST', '/api/llm/chat', { proveedor: 'zai', modelo: 'glm-4.6', clave: '', pregunta: 'hola' });
        const z = JSON.parse(zai.cuerpo);
        ok('POST /api/llm/chat sin clave avisa', zai.estado === 400 && /clave|api key/i.test(z.error || ''), z.error);

        const custom = await pedir(puerto, 'POST', '/api/llm/chat', { proveedor: 'custom', modelo: 'x', clave: 'k', baseUrl: '', pregunta: 'hola' });
        const cu = JSON.parse(custom.cuerpo);
        ok('POST /api/llm/chat custom sin URL avisa', custom.estado === 400 && /URL/i.test(cu.error || ''), cu.error);

        const noExiste = await pedir(puerto, 'GET', '/api/nada');
        ok('404 en ruta desconocida', noExiste.estado === 404);
    } catch (e) {
        console.log('  ERROR ' + e.message);
        fallos++;
    } finally {
        servidor.close();
    }

    console.log('');
    console.log(fallos === 0 ? '  Servidor: todo en verde.' : '  Servidor: ' + fallos + ' fallo(s).');
    process.exit(fallos === 0 ? 0 : 1);
})();
