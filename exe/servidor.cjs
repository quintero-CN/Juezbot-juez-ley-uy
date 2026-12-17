// servidor.cjs — punto de entrada del JuezLeyUY.exe
//
// pkg no entiende ESM, así que el ejecutable entra por este archivo CommonJS,
// que reutiliza exactamente el mismo núcleo que `node server.js`.
//
// Uso:
//   JuezLeyUY.exe                 → abre la app en el navegador
//   JuezLeyUY.exe --sin-navegador → sólo levanta el servidor
//   JuezLeyUY.exe --puerto=4200   → puerto inicial (por defecto 4100)
//   JuezLeyUY.exe --ayuda
//
// Carpeta de leyes externa: si junto al .exe hay una carpeta `leyes` con
// busqueda.json, se usa esa (permite actualizar el corpus sin recompilar).

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const VERSION = require('../package.json').version;

function leerArgumentos(argv) {
    const opciones = { navegador: true, puerto: 4100, ayuda: false };
    for (const a of argv.slice(2)) {
        const s = String(a);
        if (s === '--sin-navegador' || s === '--no-browser') opciones.navegador = false;
        else if (s === '--ayuda' || s === '--help' || s === '-h') opciones.ayuda = true;
        else if (s.startsWith('--puerto=')) opciones.puerto = Number(s.split('=')[1]) || 4100;
        else if (/^\d+$/.test(s)) opciones.puerto = Number(s);
    }
    if (process.env.JUEZ_PUERTO) opciones.puerto = Number(process.env.JUEZ_PUERTO) || opciones.puerto;
    if (process.env.JUEZ_SIN_NAVEGADOR === '1') opciones.navegador = false;
    return opciones;
}

function ayuda() {
    console.log([
        '',
        '  Juez Ley Uruguay · Tribunal Virtual · v' + VERSION,
        '',
        '  Abre la aplicación en el navegador con todas las leyes indexadas.',
        '',
        '  Opciones:',
        '    --puerto=4100        puerto inicial (si está ocupado prueba el siguiente)',
        '    --sin-navegador      no abre el navegador',
        '    --ayuda              muestra esta ayuda',
        '',
        '  Para cerrar: Ctrl+C en esta ventana, o cerrar la ventana.',
        ''
    ].join('\n'));
}

/** Carpeta raíz de los archivos de la app (index.html, leyes/…). */
function raizApp() {
    const empaquetado = typeof process.pkg !== 'undefined';
    // Siempre usar la carpeta interna donde están los archivos del proyecto
    const interna = path.resolve(__dirname, '..');
    return interna;
}

function abrirNavegador(url) {
    try {
        if (process.platform === 'win32') {
            // `start` es un comando del intérprete: primer argumento vacío = título.
            const hijo = spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true });
            hijo.unref();
        } else if (process.platform === 'darwin') {
            const hijo = spawn('open', [url], { detached: true, stdio: 'ignore' });
            hijo.unref();
        } else {
            const hijo = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
            hijo.unref();
        }
    } catch (e) {
        console.log('  (No se pudo abrir el navegador solo. Abre esta dirección a mano: ' + url + ')');
    }
}

function main() {
    const opciones = leerArgumentos(process.argv);
    if (opciones.ayuda) {
        ayuda();
        return;
    }

    // Título de la ventana de consola (sólo Windows).
    if (process.platform === 'win32') {
        try { process.title = 'Juez Ley Uruguay v' + VERSION; } catch (e) { /* sin consola */ }
    }

    let nucleo;
    try {
        nucleo = require('../servidor/nucleo.cjs');
    } catch (e) {
        console.error('');
        console.error('  No se pudo cargar el servidor: ' + e.message);
        console.error('');
        return conPausa(1);
    }

    const raiz = raizApp();

    console.log('');
    console.log('  ⚖  Juez Ley Uruguay · Tribunal Virtual · v' + VERSION);
    console.log('  ─────────────────────────────────────────────');
    console.log('  Leyes indexadas: todas las del corpus local (IMPO).');
    console.log('  Todo queda en este equipo: no se envía nada salvo a la IA que elijas.');
    console.log('');

    nucleo.iniciar({ raiz, version: VERSION, puerto: opciones.puerto })
        .then(({ puerto }) => {
            const url = 'http://127.0.0.1:' + puerto + '/';
            console.log('  Servidor listo:  ' + url);
            console.log('  Índice:          ' + path.join(raiz, 'leyes'));
            console.log('');
            console.log('  Deja esta ventana abierta mientras uses la app.');
            console.log('  Para cerrar: Ctrl+C o cierra esta ventana.');
            console.log('');
            if (opciones.navegador) {
                console.log('  Abriendo el navegador…');
                setTimeout(() => abrirNavegador(url), 400);
            }
        })
        .catch((e) => {
            console.error('');
            console.error('  No se pudo arrancar el servidor: ' + e.message);
            console.error('  Si el puerto está ocupado, prueba: JuezLeyUY.exe --puerto=4300');
            console.error('');
            conPausa(1);
        });
}

/** En Windows, si se lanzó con doble clic, no cerrar la ventana de golpe. */
function conPausa(codigo) {
    if (process.platform === 'win32' && process.stdin.isTTY) {
        console.log('  Pulsa Enter para cerrar…');
        process.stdin.resume();
        process.stdin.once('data', () => process.exit(codigo));
        setTimeout(() => process.exit(codigo), 60000);
        return;
    }
    process.exit(codigo);
}

process.on('SIGINT', () => {
    console.log('\n  Cerrando Juez Ley Uruguay…\n');
    process.exit(0);
});
process.on('unhandledRejection', (e) => {
    console.error('  Error inesperado: ' + (e && e.message ? e.message : e));
});

main();
