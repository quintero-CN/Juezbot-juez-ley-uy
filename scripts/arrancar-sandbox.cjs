// Arranca el sandbox :3500 apuntando al proyecto real y reporta qué sirve.
const http = require('http');

function pedir(metodo, ruta, cuerpo) {
  return new Promise((resolve, reject) => {
    const datos = cuerpo ? JSON.stringify(cuerpo) : null;
    const req = http.request(
      {
        host: '127.0.0.1',
        port: 3000,
        path: ruta,
        method: metodo,
        headers: datos
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(datos) }
          : {}
      },
      res => {
        let buf = '';
        res.on('data', c => (buf += c));
        res.on('end', () => resolve({ status: res.statusCode, cuerpo: buf }));
      }
    );
    req.on('error', reject);
    if (datos) req.write(datos);
    req.end();
  });
}

(async () => {
  console.log('--- POST /api/sandbox/start {destino:"juez-ley-uy"} ---');
  try {
    const r = await pedir('POST', '/api/sandbox/start', { destino: 'juez-ley-uy' });
    console.log(r.status, r.cuerpo.slice(0, 800));
  } catch (e) {
    console.log('ERROR start:', e.message);
  }

  console.log('\n--- GET /api/sandbox/status ---');
  try {
    const r = await pedir('GET', '/api/sandbox/status');
    console.log(r.status, r.cuerpo.slice(0, 1200));
  } catch (e) {
    console.log('ERROR status:', e.message);
  }
})();
