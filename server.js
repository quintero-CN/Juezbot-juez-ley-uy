/**
 * server.js — arranque de desarrollo de DERECHO/JURISPRUDENCIA-UY.
 *
 * Reutiliza servidor/nucleo.cjs (el mismo código que usa el .exe):
 *   - sirve index.html, styles.css, js/, leyes/
 *   - GET  /api/salud          estado del índice IMPO
 *   - GET  /api/buscar?q=...   búsqueda BM25 en el corpus
 *   - GET  /api/cobertura      resumen de leyes indexadas
 *   - GET  /api/llm/proveedores            catálogo de proveedores
 *   - POST /api/llm/modelos               lista real de modelos
 *   - POST /api/llm/chat                  puente con el proveedor elegido
 *
 * Puerto por defecto: 4100 (el 3000 es del IDE y nunca sirve obra).
 * Se cambia con: node server.js --puerto=4300
 */

import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const nucleo = require('./servidor/nucleo.cjs');

function leerPuerto(argv) {
    const deArg = argv.find((a) => String(a).startsWith('--puerto='));
    const deEnv = process.env.PORT || process.env.JUEZ_PUERTO;
    const n = Number(deArg ? String(deArg).split('=')[1] : deEnv);
    return Number.isFinite(n) && n > 0 ? n : 4100;
}

function leerVersion() {
    try {
        const crudo = fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8');
        const m = crudo.match(/"version"\s*:\s*"([^"]+)"/);
        return (m && m[1]) || '0.0.0';
    } catch (e) {
        return '0.0.0';
    }
}

const version = leerVersion();
const puerto = leerPuerto(process.argv);

nucleo
    .iniciar({ raiz: __dirname, version, puerto })
    .then(({ puerto: usado }) => {
        console.log('');
        console.log('  DERECHO/JURISPRUDENCIA-UY - Tribunal Virtual Uruguay - v' + version);
        console.log('  ---------------------------------------------------------');
        console.log('  Abri en el navegador:  http://127.0.0.1:' + usado + '/');
        console.log('  Indice IMPO:           ' + path.join(__dirname, 'leyes'));
        console.log('  Proveedores de IA:     http://127.0.0.1:' + usado + '/api/llm/proveedores');
        console.log('  Estado del indice:     http://127.0.0.1:' + usado + '/api/salud');
        console.log('  Buscar en la normativa: http://127.0.0.1:' + usado + '/api/buscar?q=hurto');
        console.log('  Abierta desde otra pagina local (previsualizador), la app encuentra');
        console.log('  sola este servidor por CORS local.');
        console.log('');
        console.log('  Ctrl+C para detener.');
        console.log('');
        if (usado !== puerto) {
            console.log('  (El puerto ' + puerto + ' estaba ocupado; se uso el siguiente.)');
        }
    })
    .catch((e) => {
        console.error('');
        console.error('  No se pudo arrancar el servidor: ' + (e && e.message ? e.message : e));
        console.error('  Proba con otro puerto:  node server.js --puerto=4300');
        console.error('');
        process.exit(1);
    });

process.on('SIGINT', () => {
    console.log('\n  Cerrando DERECHO/JURISPRUDENCIA-UY...\n');
    process.exit(0);
});
