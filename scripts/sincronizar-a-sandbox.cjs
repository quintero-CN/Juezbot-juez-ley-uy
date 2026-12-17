// Deja el proyecto REAL en la ruta que el :3500 sirve.
// Origen: C:\Cerebronico\.proyectos\juez-ley-uy  (la app con server.js y leyes/)
// Destino: C:\Cerebronico\juez-ley-uy            (lo que el sandbox sirve)
// Respalda el placeholder antes de pisarlo. No borra nada del origen.
const fs = require('fs');
const path = require('path');

const ORIGEN = 'C:/Cerebronico/.proyectos/juez-ley-uy';
const DESTINO = 'C:/Cerebronico/juez-ley-uy';

// Lo que NO se copia: pesa muchísimo o es artefacto.
const EXCLUIR = new Set(['node_modules', '_prueba_entrega', 'dist', '.git']);

function copiarDir(desde, hasta, nivel) {
  nivel = nivel || 0;
  let copiados = 0;
  let bytes = 0;
  if (!fs.existsSync(hasta)) fs.mkdirSync(hasta, { recursive: true });

  for (const entrada of fs.readdirSync(desde, { withFileTypes: true })) {
    if (EXCLUIR.has(entrada.name)) continue;
    const src = path.join(desde, entrada.name);
    const dst = path.join(hasta, entrada.name);

    if (entrada.isDirectory()) {
      const r = copiarDir(src, dst, nivel + 1);
      copiados += r.copiados;
      bytes += r.bytes;
    } else if (entrada.isFile()) {
      const st = fs.statSync(src);
      // Los .txt del corpus se copian; el índice JSON también.
      fs.copyFileSync(src, dst);
      copiados++;
      bytes += st.size;
    }
  }
  return { copiados, bytes };
}

// 1) Respaldo del placeholder
const idxDestino = path.join(DESTINO, 'index.html');
if (fs.existsSync(idxDestino)) {
  const contenido = fs.readFileSync(idxDestino, 'utf8');
  if (contenido.includes('La ruta sirve')) {
    const respaldo = path.join(DESTINO, 'index.placeholder.bak.html');
    fs.copyFileSync(idxDestino, respaldo);
    console.log('Respaldo del placeholder -> index.placeholder.bak.html');
  }
}

// 2) Copia del proyecto real
const t0 = Date.now();
const r = copiarDir(ORIGEN, DESTINO);
const seg = ((Date.now() - t0) / 1000).toFixed(1);

console.log('Copiados: ' + r.copiados + ' archivos · ' + (r.bytes / 1048576).toFixed(1) + ' MB · ' + seg + ' s');
console.log('Destino: ' + DESTINO);

// 3) Comprobación de que lo esencial llegó
const esenciales = ['index.html', 'server.js', 'styles.css', 'package.json', 'js/app.js', 'leyes'];
for (const e of esenciales) {
  const p = path.join(DESTINO, e);
  console.log((fs.existsSync(p) ? 'OK  ' : 'FALTA') + ' ' + e);
}
