// Arregla el falso negativo del validador: reconocía solo "export X" y
// "export const X", no "export function X" ni "export async function X".
// Con eso marcaba como faltantes TODAS las funciones exportadas.
const fs = require('fs');
const p = 'C:/Cerebronico/.proyectos/juez-ley-uy/verificar.js';
let s = fs.readFileSync(p, 'utf8');

const ancla = `      if (contenido.includes(\`export \${exp}\`) || contenido.includes(\`export const \${exp}\`)) {
        exportacionesEncontradas.push(exp);
      }`;

const nuevo = `      // Reconoce las cuatro formas reales de exportar un símbolo.
      const formas = [
        \`export \${exp}\`,
        \`export const \${exp}\`,
        \`export function \${exp}\`,
        \`export async function \${exp}\`
      ];
      if (formas.some(f => contenido.includes(f))) {
        exportacionesEncontradas.push(exp);
      }`;

if (s.includes('export async function ${exp}')) {
  console.log('YA APLICADO (idempotente)');
  process.exit(0);
}
if (!s.includes(ancla)) {
  console.log('ANCLA NO ENCONTRADA — no se toca nada');
  process.exit(1);
}
s = s.replace(ancla, nuevo);
fs.writeFileSync(p, s, 'utf8');
console.log('OK: el validador ahora reconoce export function y export async function');
