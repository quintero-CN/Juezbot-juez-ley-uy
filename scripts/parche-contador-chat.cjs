// parche-contador-chat.cjs — aplica el contador de espera en js/app.js
// respetando los saltos CRLF del archivo (edit_file los mezclaba y el
// Quirófano revertía la tanda).
const fs = require('node:fs');
const path = require('node:path');

const ruta = path.join(__dirname, '..', 'js', 'app.js');
let s = fs.readFileSync(ruta, 'utf8');

const ancla = "const esperando = agregar('system', 'Consultando\u2026');";
if (!s.includes(ancla)) {
    console.error('No se encontró el ancla del indicador «Consultando…». Sin cambios.');
    process.exit(1);
}
if (s.includes('relojEspera')) {
    console.log('Ya aplicado antes; nada que hacer.');
    process.exit(0);
}

const nuevo = [
    ancla,
    "            const t0 = Date.now();",
    "            const relojEspera = setInterval(() => {",
    "                const s = Math.round((Date.now() - t0) / 1000);",
    "                if (esperando.isConnected) {",
    "                    esperando.textContent = 'Consultando\u2026 ' + s + ' s (un modelo con \u00abpensar\u00bb puede tardar hasta 3 min)';",
    "                }",
    "            }, 1000);"
].join('\r\n');

s = s.replace(ancla, nuevo);

// Limpieza del temporizador en el finally del envío.
const anclaFinally = 'sendBtn.disabled = false;';
let n = 0;
s = s.replace(/finally \{\r\n(\s+)sendBtn\.disabled = false;/, (m, esp) => {
    n++;
    return 'finally {\r\n' + esp + 'clearInterval(relojEspera);\r\n' + esp + 'sendBtn.disabled = false;';
});
if (n !== 1) {
    console.error('No se pudo insertar clearInterval en el finally (coincidencias: ' + n + ').');
    process.exit(1);
}

fs.writeFileSync(ruta, s, 'utf8');
console.log('js/app.js parcheado: contador en vivo + clearInterval en finally.');
