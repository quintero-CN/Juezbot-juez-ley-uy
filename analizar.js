const fs = require('fs');
const filePath = 'C:/Users/BirdBox/Downloads/nueva vercion/juez-ley-uy-completo/index.html';
const html = fs.readFileSync(filePath, 'utf8');
console.log("Longitud HTML:", html.length);
const lines = html.split('\n');
lines.forEach((l, i) => {
    if (l.includes('IMPO') || l.includes('Mario') || l.includes('proveedor') || l.includes('Proveedores') || l.includes('panel') || l.includes('Creado')) {
        console.log(`Línea ${i+1}: ${l.trim()}`);
    }
});
