// parche-cors-nucleo.cjs — añade CORS para orígenes LOCALES en /api.
// La app puede abrirse desde el previsualizador (http://localhost:3500) o
// desde otro puerto local; las rutas /api tienen que responderle.
const fs = require('node:fs');

const ruta = 'servidor/nucleo.cjs';
let t = fs.readFileSync(ruta, 'utf8');

if (t.includes('Access-Control-Allow-Origin')) {
    console.log('ya tiene CORS');
    process.exit(0);
}

const marca = "    app.use(express.json({ limit: '12mb' }));";
if (!t.includes(marca)) {
    console.error('no se encontró el marcador de express.json');
    process.exit(1);
}

const cors = [
    "",
    "    // CORS para orígenes LOCALES en /api: la app abierta desde el",
    "    // previsualizador (http://localhost:3500), desde otro puerto local o como",
    "    // archivo suelto (Origin: null) tiene que poder hablar con este servidor,",
    "    // porque es él quien llama a Z.ai / Anthropic (sus API no permiten CORS).",
    "    // Cualquier otro origen queda sin cabeceras y el navegador lo bloquea.",
    "    app.use('/api', (req, res, next) => {",
    "        const origen = req.headers.origin;",
    "        const esLocal =",
    "            !origen ||",
    "            origen === 'null' ||",
    "            /^https?:\\/\\/(127\\.0\\.0\\.1|localhost|\\[::1\\])(:\\d+)?$/i.test(origen);",
    "        if (esLocal) {",
    "            res.setHeader('Access-Control-Allow-Origin', origen || '*');",
    "            res.setHeader('Vary', 'Origin');",
    "            res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');",
    "            res.setHeader('Access-Control-Allow-Headers', 'Content-Type');",
    "            res.setHeader('Access-Control-Max-Age', '600');",
    "        }",
    "        if (req.method === 'OPTIONS') return res.sendStatus(204);",
    "        next();",
    "    });",
    ""
].join('\n');

t = t.replace(marca, cors + marca);
fs.writeFileSync(ruta, t, 'utf8');
console.log('CORS añadido a ' + ruta);
