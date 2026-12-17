// parche-app-servidor.cjs — aplica los cambios de app.js respetando CRLF.
const fs = require('node:fs');

const ruta = 'js/app.js';
let t = fs.readFileSync(ruta, 'utf8');
const antes = t;
const pasos = [];

function reemplazar(nombre, buscar, poner) {
    if (!t.includes(buscar)) {
        pasos.push('NO ENCONTRADO: ' + nombre);
        return;
    }
    if (t.includes(poner)) {
        pasos.push('YA APLICADO: ' + nombre);
        return;
    }
    t = t.replace(buscar, poner);
    pasos.push('OK: ' + nombre);
}

// 1) import de servidor.js
reemplazar(
    'import servidor',
    "import { chat, cargarCatalogo, modeloActual, claveDe, guardarClave, baseDe, listarModelos, probarConexion, proveedor } from './api.js';",
    "import { chat, cargarCatalogo, modeloActual, claveDe, guardarClave, baseDe, listarModelos, probarConexion, proveedor } from './api.js';\r\nimport { baseServidor, olvidarServidor } from './servidor.js';"
);

// 2) cobertura: usar la base del servidor local
reemplazar(
    'cobertura base',
    "    async function cargarCobertura() {\r\n        const fuentes = ['/api/cobertura', 'leyes/cobertura.json', 'leyes/indice.json'];",
    "    async function cargarCobertura() {\r\n        const base = (await baseServidor()) || '';\r\n        const fuentes = [base + '/api/cobertura', 'leyes/cobertura.json', 'leyes/indice.json'];"
);

// 3) estado del servidor + estado del índice en un solo bloque
const viejoEstado = [
    "    const ragEstado = document.getElementById('rag-estado');",
    "    if (ragEstado) {",
    "        fetch('/api/salud', { cache: 'no-store' })",
    "            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('sin servidor'))))",
    "            .then((d) => {",
    "                if (d.estado === 'error') {",
    "                    ragEstado.textContent = 'Índice IMPO con problema: ' + d.error;",
    "                    return;",
    "                }",
    "                const n = (x) => Number(x || 0).toLocaleString('es-UY');",
    "                ragEstado.textContent = d.estado === 'cargando'",
    "                    ? 'Índice IMPO cargando en el servidor local…'",
    "                    : 'Índice IMPO listo: ' + n(d.fragmentos) + ' artículos de ' + n(d.leyes) + ' leyes, buscados en el servidor local.';",
    "            })",
    "            .catch(() => {",
    "                fetch('leyes/busqueda.json', { method: 'HEAD' })",
    "                    .then((r) => {",
    "                        if (!r.ok) throw new Error('sin índice');",
    "                        ragEstado.textContent = 'Índice IMPO disponible. Buscando en este navegador (sin servidor local).';",
    "                    })",
    "                    .catch(() => {",
    "                        ragEstado.textContent = 'Sin índice IMPO: ejecuta «npm run indices» y vuelve a abrir la app.';",
    "                    });",
    "            });",
    "    }"
].join('\r\n');

const nuevoEstado = [
    "    const ragEstado = document.getElementById('rag-estado');",
    "    const servidorEstado = document.getElementById('servidor-estado');",
    "",
    "    function pintarEstadoServidor(base) {",
    "        if (!servidorEstado) return;",
    "        servidorEstado.innerHTML = '';",
    "",
    "        const punto = document.createElement('span');",
    "        punto.className = 'punto ' + (base === null ? 'punto-apagado' : 'punto-encendido');",
    "        punto.setAttribute('aria-hidden', 'true');",
    "",
    "        const texto = document.createElement('span');",
    "        texto.className = 'servidor-texto';",
    "",
    "        if (base === null) {",
    "            servidorEstado.classList.add('servidor-apagado');",
    "            servidorEstado.classList.remove('servidor-conectado');",
    "            texto.textContent = 'Servidor local no encontrado (puerto 4100). Los proveedores que bloquean CORS —Z.ai, OpenRouter, DeepSeek— no pueden responder.';",
    "        } else {",
    "            servidorEstado.classList.add('servidor-conectado');",
    "            servidorEstado.classList.remove('servidor-apagado');",
    "            texto.textContent = base === ''",
    "                ? 'Servidor local conectado (esta misma página).'",
    "                : 'Servidor local conectado en ' + base.replace(/^https?:\\/\\//, '') + '.';",
    "        }",
    "",
    "        servidorEstado.appendChild(punto);",
    "        servidorEstado.appendChild(texto);",
    "",
    "        if (base === null) {",
    "            const reintentar = document.createElement('button');",
    "            reintentar.type = 'button';",
    "            reintentar.className = 'btn-mini';",
    "            reintentar.textContent = '🔄 Reintentar';",
    "            reintentar.addEventListener('click', async () => {",
    "                reintentar.disabled = true;",
    "                olvidarServidor();",
    "                const b = await baseServidor({ forzar: true });",
    "                pintarEstadoServidor(b);",
    "                await comprobarIndice(b);",
    "            });",
    "            servidorEstado.appendChild(reintentar);",
    "        }",
    "    }",
    "",
    "    async function comprobarIndice(base) {",
    "        const n = (x) => Number(x || 0).toLocaleString('es-UY');",
    "        if (base === null) {",
    "            try {",
    "                const r = await fetch('leyes/busqueda.json', { method: 'HEAD' });",
    "                if (!r.ok) throw new Error('sin índice');",
    "                if (ragEstado) ragEstado.textContent = 'Índice IMPO disponible. La búsqueda se hace en este navegador (sin servidor local).';",
    "            } catch (e) {",
    "                if (ragEstado) ragEstado.textContent = 'Sin índice IMPO: ejecuta «npm run indices» y vuelve a abrir la app.';",
    "            }",
    "            return;",
    "        }",
    "",
    "        try {",
    "            const r = await fetch(base + '/api/salud', { cache: 'no-store' });",
    "            if (!r.ok) throw new Error('sin servidor');",
    "            const d = await r.json();",
    "            if (!ragEstado) return;",
    "            if (d.estado === 'error') {",
    "                ragEstado.textContent = 'Índice IMPO con problema: ' + d.error;",
    "                return;",
    "            }",
    "            ragEstado.textContent = d.estado === 'cargando'",
    "                ? 'Índice IMPO cargando en el servidor local…'",
    "                : 'Índice IMPO listo: ' + n(d.fragmentos) + ' artículos de ' + n(d.leyes) + ' leyes, buscados en el servidor local.';",
    "        } catch (e) {",
    "            if (ragEstado) ragEstado.textContent = 'No se pudo leer /api/salud del servidor local.';",
    "        }",
    "    }",
    "",
    "    (async () => {",
    "        const base = await baseServidor();",
    "        pintarEstadoServidor(base);",
    "        await comprobarIndice(base);",
    "    })();"
].join('\r\n');

reemplazar('bloque estado', viejoEstado, nuevoEstado);

if (t !== antes) {
    fs.writeFileSync(ruta, t, 'utf8');
    console.log('escrito js/app.js');
} else {
    console.log('sin cambios');
}
for (const p of pasos) console.log(' - ' + p);
