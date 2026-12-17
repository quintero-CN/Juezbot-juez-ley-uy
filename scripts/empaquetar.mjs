// Empaqueta el proyecto en un ZIP listo para entregar.
//
// Modos:
//   node scripts/empaquetar.mjs      -> código + los .txt que existan en leyes/ +
//                                       índices ya generados (viaja TODO lo que hay)
//   --completo                       -> idéntico, forzado línea por línea
//   --sin-leyes                      -> sólo los 6 códigos troncales (paquete mínimo)
//
// ANTES esto era al revés y era la causa de "sólo 6 leyes": el modo por defecto
// copiaba a mano los 6 códigos troncales y nada más, así que aunque el corpus
// completo estuviera en leyes/ (4.830 leyes, 63 MB) el ZIP salía con 6.
//
// QUÉ SE ENTREGA: el ZIP mismo del proyecto (código + leyes + índices). Si lo
// que querés es el instalador de escritorio, ese se arma aparte con
// scripts/instalador-win.ps1 después de descomprimir.

// BUCLE QUE ESTO CORRIGE: antes se hacía fs.mkdirSync(dist) y DESPUÉS se listaba
// la raíz recursivamente, así que el ZIP de la corrida anterior entraba dentro
// del ZIP nuevo (dist/juez-ley-uy.zip metido en sí mismo). Y como mientras se
// escribía el archivo éste seguía creciendo en la lista, la compresión no
// terminaba nunca. Ahora: el listado se hace ANTES de crear dist/, dist/ nunca
// se recorre, y el ZIP se escribe en un temporal fuera del árbol y se mueve al
// final (escritura atómica).

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
// La salida va a dist/ entrega/ (subcarpeta propia): un dist/juez-ley-uy.zip
// suelto parecía "el ZIP dentro de dist" y además se confundía con el dist de
// la corrida anterior.
const SALIDA = path.join(RAIZ, 'dist', 'entrega');
const SIN_LEYES = process.argv.includes('--sin-leyes');
const COMPLETO = process.argv.includes('--completo') || !SIN_LEYES;

// Índices que el navegador necesita. Si existen, viajan: así la app responde
// desde el primer arranque sin que el usuario tenga que reindexar nada.
const INDICES = ['indice.json', 'busqueda.json', 'textos.json'];

const TRONCALES = [
    'constitucion.txt',
    'codigo-civil.txt',
    'codigo-penal.txt',
    'codigo-general-proceso.txt',
    'codigo-ninez-adolescencia.txt',
    'codigo-tributario.txt'
];

// Carpetas y archivos que nunca van al paquete.
const EXCLUIR_DIR = new Set(['node_modules', 'dist', '.git', '.cache', 'coverage', '_prueba_entrega', '.vscode']);
// package-lock.json SÍ se entrega: sin él, `npm install` re-resuelve versiones
// y una instalación puede quedar distinta a la que se validó.
// El manifiesto lo genera este script: si ya está en la raíz de una corrida
// anterior no debe listarse otra vez (entraba DUPLICADO en el ZIP).
const EXCLUIR_ARCHIVO = new Set(['MANIFIESTO-ENTREGA.json']);
const EXCLUIR_EXT = ['.log', '.tmp', '.zip', '.rar', '.7z', '.exe', '.msi', '.bak'];

function debeExcluir(nombre) {
    if (EXCLUIR_ARCHIVO.has(nombre)) return true;
    // Los guiones bajos son scripts temporales de trabajo: nunca al paquete.
    if (String(nombre).startsWith('_')) return true;
    const bajo = nombre.toLowerCase();
    if (EXCLUIR_EXT.some((e) => bajo.endsWith(e))) return true;
    // Cualquier artefacto de empaquetado previo, con cualquier nombre.
    if (/^(juez-ley-uy|tribunal|entrega).*\.zip$/i.test(nombre)) return true;
    if (/^juez-ley-uy.*\.zip\.part[a-z]+$/i.test(nombre)) return true;
    return false;
}

const vistos = new Set();

function listar(dir, base) {
    const salida = [];
    if (!fs.existsSync(dir)) return salida;

    let real;
    try {
        real = fs.realpathSync(dir);
    } catch {
        return salida;
    }
    // Corta enlaces simbólicos circulares (otra fuente de bucle).
    if (vistos.has(real)) return salida;
    vistos.add(real);

    for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
        const absoluto = path.join(dir, entrada.name);
        const relativo = path.join(base, entrada.name).replace(/\\/g, '/');

        if (entrada.isSymbolicLink()) continue;

        if (entrada.isDirectory()) {
            if (EXCLUIR_DIR.has(entrada.name)) continue;
            salida.push(...listar(absoluto, relativo));
            continue;
        }
        if (debeExcluir(entrada.name)) continue;
        salida.push({ absoluto, relativo });
    }
    return salida;
}

function comprimir(archivos, rutaZip, listaTemporal, contenidoManifiesto) {
    // Todo en un archivo de trabajo, sin argumentos gigantes: en Windows la
    // línea de comandos tiene ~32 KB y el manifiesto en base64 la desbordaba
    // (spawnSync powershell ENAMETOOLONG). Formato de cada línea:
    //   D<TAB>ruta relativa<TAB>ruta absoluta   (desde disco)
    //   M<TAB>ruta relativa<TAB>base64          (contenido en memoria)
    const enDisco = archivos.filter((a) => a.absoluto);
    const lineas = enDisco.map((a) => 'D\t' + a.relativo + '\t' + a.absoluto);
    if (contenidoManifiesto) {
        lineas.push('M\tMANIFIESTO-ENTREGA.json\t' + Buffer.from(contenidoManifiesto).toString('base64'));
    }
    fs.writeFileSync(listaTemporal, lineas.join('\n') + '\n', 'utf8');

    if (fs.existsSync(rutaZip)) fs.unlinkSync(rutaZip);

    if (process.platform === 'win32') {
        // El script va en un .ps1 temporal: nada de código dentro del comando.
        const rutaScript = listaTemporal + '.ps1';
        const ps = [
            '$ErrorActionPreference = "Stop";',
            'Add-Type -AssemblyName System.IO.Compression.FileSystem;',
'Add-Type -AssemblyName System.IO.Compression;',
            '$zip = [System.IO.Compression.ZipFile]::Open("' + escaparPs(rutaZip) + '", "Create");',
            '$lineas = Get-Content -LiteralPath "' + escaparPs(listaTemporal) + '" -Encoding UTF8;',
            'foreach ($l in $lineas) {',
            '  if (-not $l) { continue }',
            '  $t = $l.Split([char]9, 3);',
            '  if ($t.Length -lt 3) { continue }',
            '  if ($t[0] -eq "D") {',
            '    if (-not (Test-Path -LiteralPath $t[2])) { continue }',
            '    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $t[2], $t[1], [System.IO.Compression.CompressionLevel]::Optimal);',
            '  } else {',
            '    $e = $zip.CreateEntry($t[1]);',
            '    $ms = $e.Open();',
            '    $bytes = [Convert]::FromBase64String($t[2]);',
            '    $ms.Write($bytes, 0, $bytes.Length);',
            '    $ms.Close();',
            '  }',
            '}',
            '$zip.Dispose();'
        ].join('\n');
        fs.writeFileSync(rutaScript, ps, 'utf8');
        try {
            execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', rutaScript], { stdio: 'inherit' });
        } finally {
            if (fs.existsSync(rutaScript)) fs.unlinkSync(rutaScript);
        }
        return;
    }

    // Linux / macOS: zip -@ lee la lista de entrada estándar.
    const argfile = listaTemporal + '.names';
    fs.writeFileSync(argfile, enDisco.map((a) => a.relativo).join('\n') + '\n', 'utf8');
    try {
        execFileSync('zip', ['-q', '-9', '-@', rutaZip], {
            cwd: RAIZ,
            input: fs.readFileSync(argfile),
            stdio: ['pipe', 'inherit', 'inherit']
        });
        if (contenidoManifiesto) {
            // El manifiesto no está en disco: se comprime desde un temporal con
            // el nombre ya definitivo, en una carpeta de trabajo aparte.
            const dirMan = fs.mkdtempSync(path.join(os.tmpdir(), 'cn-man-'));
            const rutaMan = path.join(dirMan, 'MANIFIESTO-ENTREGA.json');
            fs.writeFileSync(rutaMan, contenidoManifiesto);
            try {
                execFileSync('zip', ['-q', '-9', '-j', rutaZip, rutaMan], { stdio: 'inherit' });
            } finally {
                fs.rmSync(dirMan, { recursive: true, force: true });
            }
        }
    } finally {
        if (fs.existsSync(argfile)) fs.unlinkSync(argfile);
    }
}

/** Escapa una ruta para incrustarla entre comillas dobles en PowerShell. */
function escaparPs(s) {
    return String(s).replace(/`/g, '``').replace(/"/g, '`"').replace(/\$/g, '`$');
}

function main() {
    console.log('Empaquetando Tribunal Virtual Uruguay' + (SIN_LEYES ? ' (mínimo)' : '') + '...');

    // 1) Listar PRIMERO. dist/ queda fuera por EXCLUIR_DIR: el ZIP de la corrida
    //    anterior nunca entra en el nuevo (era el bucle de la v1.0.x).
    vistos.clear();
    const archivos = [];
    for (const f of listar(RAIZ, '')) {
        if (f.relativo.startsWith('leyes/')) continue;
        archivos.push(f);
    }

    const catalogo = path.join(RAIZ, 'leyes', 'catalogo.json');
    if (fs.existsSync(catalogo)) {
        archivos.push({ absoluto: catalogo, relativo: 'leyes/catalogo.json' });
    }

    let totalTxt = 0;
    let totalIndices = 0;

    if (COMPLETO) {
        vistos.clear();
        for (const f of listar(path.join(RAIZ, 'leyes'), 'leyes')) {
            if (f.relativo.toLowerCase().endsWith('.txt')) { archivos.push(f); totalTxt++; }
        }
        for (const nombre of INDICES) {
            const ruta = path.join(RAIZ, 'leyes', nombre);
            if (fs.existsSync(ruta)) {
                archivos.push({ absoluto: ruta, relativo: 'leyes/' + nombre });
                totalIndices++;
            }
        }
        console.log('Leyes en el paquete: ' + totalTxt + ' .txt · índices: ' + totalIndices + '/' + INDICES.length);
        if (totalIndices < INDICES.length) {
            console.log('AVISO: faltan índices en leyes/. El usuario tendrá que correr «npm run leyes:reindexar».');
        }
    } else {
        for (const nombre of TRONCALES) {
            const ruta = path.join(RAIZ, 'leyes', nombre);
            if (fs.existsSync(ruta)) {
                archivos.push({ absoluto: ruta, relativo: 'leyes/' + nombre });
            }
        }
        console.log('Modo mínimo (--sin-leyes): sólo los ' + TRONCALES.length + ' códigos troncales.');
    }

    if (!archivos.length) {
        console.error('No hay archivos que empaquetar.');
        process.exit(1);
    }

    if (archivos.length > 20000) {
        console.warn('Aviso: ' + archivos.length + ' archivos. Revisá que no haya basura en la raíz.');
    }

    // 2) Manifiesto. Se escribe también en memoria para no listarlo dos veces.
    const manifiesto = {
        proyecto: 'juez-ley-uy',
        version: (fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8').match(/"version"\s*:\s*"([^"]+)"/) || [, '?'])[1],
        generado: new Date().toISOString(),
        quemado: new Date().toISOString().slice(0, 19).replace('T', ' '),
        modo: SIN_LEYES ? 'estandar' : 'completo',
        leyes: totalTxt,
        archivos: archivos.map((a) => a.relativo).sort(),
        total: archivos.length,
        nota: SIN_LEYES
            ? 'Paquete mínimo: sólo los códigos troncales.'
            : 'Incluye todos los textos de leyes descargados y los índices ya generados.'
    };
    // El manifiesto va DENTRO del ZIP, no al lado: así el paquete no se
    // contamina con archivos de la corrida anterior (que además viajaban con
    // la fecha vieja y parecían restos de otro empaquetado).
    const nombreZip0 = 'juez-ley-uy' + (SIN_LEYES ? '' : '-completo') + '.zip';
    manifiesto.paquete = nombreZip0;
    const contenidoManifiesto = Buffer.from(JSON.stringify(manifiesto, null, 2), 'utf8');
    archivos.push({ contenido: contenidoManifiesto, relativo: 'MANIFIESTO-ENTREGA.json' });
    // Además queda en la raíz del proyecto (se excluye del listado de arriba,
    // así que no se duplica dentro del ZIP).
    fs.writeFileSync(path.join(RAIZ, 'MANIFIESTO-ENTREGA.json'), contenidoManifiesto);

    // 3) Comprimir en un temporal FUERA del proyecto y mover al final.
    const nombreZip = nombreZip0;
    const rutaZip = path.join(SALIDA, nombreZip);
    const temporal = path.join(os.tmpdir(), 'cn-empaquetar-' + Date.now() + '.zip');
    const listaTemporal = path.join(os.tmpdir(), 'cn-empaquetar-' + Date.now() + '.txt');

    try {
        comprimir(archivos, temporal, listaTemporal, contenidoManifiesto);
        fs.mkdirSync(SALIDA, { recursive: true });
        // Limpia entregas anteriores: nunca deben quedar dos paquetes mezclados.
        for (const viejo of fs.readdirSync(SALIDA)) {
            if (/\.zip(\.part[a-z]+)?$/i.test(viejo)) fs.unlinkSync(path.join(SALIDA, viejo));
        }
        fs.copyFileSync(temporal, rutaZip);
    } finally {
        for (const t of [temporal, listaTemporal]) {
            if (fs.existsSync(t)) fs.unlinkSync(t);
        }
    }

    // 4) Verificación: el ZIP no puede contener otro ZIP ni a sí mismo.
    let bytes = 0;
    try {
        bytes = fs.statSync(rutaZip).size;
    } catch {
        console.error('El ZIP no se creó. Abortado.');
        process.exit(1);
    }
    const dentro = manifiesto.archivos.filter((n) => /\.zip$|\.zip\.part/i.test(n));
    if (dentro.length) {
        console.error('El paquete contiene ZIPs (bucle detectado): ' + dentro.slice(0, 5).join(', '));
        process.exit(1);
    }
    if (bytes > 300 * 1024 * 1024) {
        console.error('El paquete pesa ' + (bytes / 1048576).toFixed(1) + ' MB: sospechoso de auto-inclusión. Abortado.');
        process.exit(1);
    }

    console.log('');
    console.log('ZIP generado: dist/entrega/' + nombreZip);
    console.log('  Fecha del paquete: ' + manifiesto.quemado);
    console.log('  Archivos: ' + archivos.length);
    console.log('  Tamaño:   ' + (bytes / 1024 / 1024).toFixed(2) + ' MB');
    console.log('  Contiene algún .zip: no (verificado)');
    console.log('');
    console.log('Ese ZIP ES la entrega: ya trae el código, las ' + totalTxt + ' leyes y los índices.');
    console.log('No hace falta volver a correr npm run dist ni comprimir dist/ a mano.');
}

main();
