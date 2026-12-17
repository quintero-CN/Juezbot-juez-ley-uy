// Mide la basura del proyecto: .txt diminutos, duplicados ley-/leyes- y _prueba_entrega.
// SOLO INFORMA: no borra nada.
const fs = require('fs');
const path = require('path');

const DIR = 'C:/Cerebronico/.proyectos/juez-ley-uy';
const LEYES = path.join(DIR, 'leyes');

const txt = fs.readdirSync(LEYES).filter(f => f.toLowerCase().endsWith('.txt'));
console.log('Total .txt en leyes/: ' + txt.length);

// 1) Archivos diminutos (<200 bytes) = descargas fallidas
const diminutos = [];
for (const f of txt) {
  const st = fs.statSync(path.join(LEYES, f));
  if (st.size < 200) diminutos.push({ f, size: st.size });
}
console.log('\n--- .txt de menos de 200 bytes: ' + diminutos.length + ' ---');
diminutos.slice(0, 15).forEach(d => console.log('  ' + d.size + ' b  ' + d.f));
if (diminutos.length > 15) console.log('  ... y ' + (diminutos.length - 15) + ' mas');

// 2) Duplicados ley-NNNNN vs leyes-NNNNN
const porNorma = new Map();
for (const f of txt) {
  const m = f.match(/^leyes?-(.+)$/i);
  if (!m) continue;
  const clave = m[1].toLowerCase();
  if (!porNorma.has(clave)) porNorma.set(clave, []);
  porNorma.get(clave).push(f);
}
const duplicados = [...porNorma.entries()].filter(([, v]) => v.length > 1);
console.log('\n--- Normas con nombre duplicado: ' + duplicados.length + ' ---');
duplicados.slice(0, 10).forEach(([k, v]) => console.log('  ' + k + ' -> ' + v.join(' | ')));
if (duplicados.length > 10) console.log('  ... y ' + (duplicados.length - 10) + ' mas');

// 3) _prueba_entrega
const prueba = path.join(DIR, '_prueba_entrega');
if (fs.existsSync(prueba)) {
  let n = 0, bytes = 0;
  (function contar(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) contar(p);
      else { n++; bytes += fs.statSync(p).size; }
    }
  })(prueba);
  console.log('\n--- _prueba_entrega: ' + n + ' archivos, ' + (bytes / 1048576).toFixed(1) + ' MB ---');
} else {
  console.log('\n--- _prueba_entrega: NO EXISTE ---');
}

// 4) Tamaño total del corpus
let total = 0;
for (const f of txt) total += fs.statSync(path.join(LEYES, f)).size;
console.log('\nCorpus: ' + (total / 1048576).toFixed(1) + ' MB');
console.log('\nRESUMEN: ' + diminutos.length + ' diminutos · ' + duplicados.length + ' duplicados');
