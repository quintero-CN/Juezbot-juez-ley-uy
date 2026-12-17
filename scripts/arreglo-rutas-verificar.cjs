// Ancla las rutas relativas de verificar.js a su propio directorio.
// Trabaja por número de línea para no depender del escapado de saltos.
const fs = require('fs');
const p = 'C:/Cerebronico/.proyectos/juez-ley-uy/verificar.js';
const lineas = fs.readFileSync(p, 'utf8').split(/\r?\n/);

if (lineas.some(l => l.includes('path.isAbsolute(ruta) ? ruta : path.join(__dirname, ruta)'))) {
  console.log('YA APLICADO (idempotente)');
  process.exit(0);
}

let cambios = 0;
for (let i = 0; i < lineas.length; i++) {
  const l = lineas[i];
  // verificarArchivo: justo tras "try {" dentro de la función
  if (l.trim() === 'try {' && lineas[i + 1] && lineas[i + 1].includes('if (!fs.existsSync(ruta))')) {
    lineas.splice(i + 1, 0, '    ruta = path.isAbsolute(ruta) ? ruta : path.join(__dirname, ruta);');
    cambios++;
    i++;
    continue;
  }
  // verificarModulo: justo tras "try {" antes de readFileSync(ruta
  if (l.trim() === 'try {' && lineas[i + 1] && lineas[i + 1].includes("fs.readFileSync(ruta, 'utf8')")) {
    lineas.splice(i + 1, 0, '    ruta = path.isAbsolute(ruta) ? ruta : path.join(__dirname, ruta);');
    cambios++;
    i++;
    continue;
  }
  // directorios: dentro del forEach
  if (l.includes('directoriosEsperados.forEach(dir => {') && lineas[i + 1] && lineas[i + 1].includes('if (fs.existsSync(dir))')) {
    lineas.splice(i + 1, 0, '    const rutaDir = path.isAbsolute(dir) ? dir : path.join(__dirname, dir);');
    lineas[i + 2] = lineas[i + 2].replace('fs.existsSync(dir)', 'fs.existsSync(rutaDir)');
    cambios++;
    continue;
  }
}

if (!cambios) {
  console.log('NO SE ENCONTRÓ NINGUNA ANCLA — no se toca nada');
  process.exit(1);
}
fs.writeFileSync(p, lineas.join('\n'), 'utf8');
console.log('OK: ' + cambios + ' ancla(s) aplicada(s)');
