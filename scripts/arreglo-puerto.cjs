// Arreglo quirúrgico: el servidor del proyecto escuchaba en :3000 (el IDE).
// Lo pasa a :4100, configurable con PORT. Idempotente.
const fs = require('fs');
const p = 'C:/Cerebronico/.proyectos/juez-ley-uy/server.js';
let s = fs.readFileSync(p, 'utf8');

const antes = 'const PUERTO = Number(process.env.PORT || 3000);';
const despues = [
  '// Puerto propio del proyecto. NUNCA 3000 (es el IDE) ni 3500 (el sandbox).',
  '// Se puede forzar con PORT=xxxx al arrancar.',
  'const PUERTO = Number(process.env.PORT || 4100);'
].join('\n');

if (s.includes(despues)) {
  console.log('YA APLICADO (idempotente): el puerto ya es 4100');
  process.exit(0);
}
if (!s.includes(antes)) {
  console.log('ANCLA NO ENCONTRADA — no se toca nada');
  process.exit(1);
}
s = s.replace(antes, despues);
fs.writeFileSync(p, s, 'utf8');
console.log('OK: puerto 3000 -> 4100 en server.js');
