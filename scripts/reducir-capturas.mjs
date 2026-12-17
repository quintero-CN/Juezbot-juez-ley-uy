// Redimensiona las capturas de assets/subidas a 800x450 en assets/capturas-reducidas
// para que la portada (README) y la galería de la app no pesen de más.
// Usa System.Drawing de Windows (PowerShell), sin dependencias externas.
//   node scripts/reducir-capturas.mjs            -> sólo las que falten
//   node scripts/reducir-capturas.mjs --forzar   -> regenera todas
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const RAIZ = process.cwd();
const ORIGEN = path.join(RAIZ, 'assets', 'subidas');
const DESTINO = path.join(RAIZ, 'assets', 'capturas-reducidas');
const ANCHO = 800;
const forzar = process.argv.includes('--forzar');

if (!fs.existsSync(ORIGEN)) {
    console.error('No existe ' + ORIGEN);
    process.exit(1);
}
fs.mkdirSync(DESTINO, { recursive: true });

const fuentes = fs.readdirSync(ORIGEN).filter((f) => /\.(png|jpg|jpeg)$/i.test(f));
const pendientes = fuentes.filter((f) => forzar || !fs.existsSync(path.join(DESTINO, f)));

// La galería se rehace siempre con TODAS las capturas reducidas que haya en disco.
function escribirGaleria() {
    const lista = fs.readdirSync(DESTINO).filter((f) => /\.png$/i.test(f)).sort().reverse();
    const escHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const tarjetas = lista.map((f) => {
        const m = f.match(/captura-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/);
        const cuando = m ? (m[3] + '/' + m[2] + '/' + m[1] + ' ' + m[4] + ':' + m[5]) : f;
        return [
            '        <figure class="captura">',
            '            <a href="../subidas/' + escHtml(f) + '" target="_blank" rel="noopener">',
            '                <img src="' + escHtml(f) + '" alt="Captura del ' + escHtml(cuando) + '" width="800" height="450" loading="lazy">',
            '            </a>',
            '            <figcaption>Captura del ' + escHtml(cuando) + ' · <a href="../subidas/' + escHtml(f) + '" target="_blank" rel="noopener">ver original</a></figcaption>',
            '        </figure>',
        ].join('\n');
    }).join('\n');

    const html = [
        '<!DOCTYPE html>',
        '<html lang="es">',
        '<head>',
        '    <meta charset="UTF-8">',
        '    <meta name="viewport" content="width=device-width, initial-scale=1.0">',
        '    <title>Capturas de Juez Ley UY</title>',
        '    <style>',
        '        body { font-family: system-ui, "Segoe UI", Arial, sans-serif; max-width: 1200px; margin: 0 auto; padding: 20px; background: #f5f5f5; color: #1f2937; }',
        '        header h1 { margin: 0 0 6px; color: #111827; }',
        '        header p { margin: 0 0 20px; color: #4b5563; }',
        '        .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 18px; }',
        '        .captura { margin: 0; background: #fff; border-radius: 8px; padding: 12px; box-shadow: 0 2px 8px rgba(0,0,0,.1); }',
        '        .captura img { width: 100%; height: auto; aspect-ratio: 16 / 9; object-fit: cover; display: block; border-radius: 4px; }',
        '        .captura figcaption { margin-top: 8px; font-size: .85rem; color: #4b5563; }',
        '        .captura a { color: #1d4ed8; }',
        '        @media (max-width: 720px) { .gallery { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; } }',
        '    </style>',
        '</head>',
        '<body>',
        '    <header>',
        '        <h1>📋 Capturas de Juez Ley UY</h1>',
        '        <p>' + lista.length + ' capturas · vista previa mediana (800×450); hacé clic para ver la original.</p>',
        '    </header>',
        '    <div class="gallery">',
        tarjetas,
        '    </div>',
        '</body>',
        '</html>',
        '',
    ].join('\n');
    fs.writeFileSync(path.join(DESTINO, 'index.html'), html, 'utf8');
    return lista.length;
}

if (!pendientes.length) {
    console.log('Todo al día: ' + fuentes.length + ' capturas ya tienen su reducida.');
    console.log('Galería escrita: ' + escribirGaleria() + ' capturas.');
    process.exit(0);
}

const esc = (p) => p.replace(/'/g, "''");
const lineas = [
    'Add-Type -AssemblyName System.Drawing',
    '$ErrorActionPreference = "Stop"',
    'function Reducir($src, $dst, $ancho) {',
    '  $img = [System.Drawing.Image]::FromFile($src)',
    '  try {',
    '    $h = [int][Math]::Round($img.Height * ($ancho / $img.Width))',
    '    $bmp = New-Object System.Drawing.Bitmap $ancho, $h',
    '    $g = [System.Drawing.Graphics]::FromImage($bmp)',
    '    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
    '    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality',
    '    $g.DrawImage($img, 0, 0, $ancho, $h)',
    '    $g.Dispose()',
    '    $bmp.Save($dst, [System.Drawing.Imaging.ImageFormat]::Png)',
    '    $bmp.Dispose()',
    '    Write-Output ("OK " + [IO.Path]::GetFileName($dst) + " " + $ancho + "x" + $h)',
    '  } finally { $img.Dispose() }',
    '}',
];
for (const f of pendientes) {
    const src = esc(path.join(ORIGEN, f));
    const dst = esc(path.join(DESTINO, f));
    lineas.push("Reducir '" + src + "' '" + dst + "' " + ANCHO);
}

const tmp = path.join(RAIZ, 'scripts', '_reducir-capturas.ps1');
fs.writeFileSync(tmp, lineas.join('\r\n'), 'utf8');
try {
    const salida = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmp], {
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
    });
    const hechos = salida.split(/\r?\n/).filter((l) => /^OK /.test(l.trim()));
    for (const l of hechos) console.log('  ' + l.trim());
    console.log('Reducidas: ' + hechos.length + ' de ' + pendientes.length + ' (ancho ' + ANCHO + ' px).');
    console.log('Galería escrita: ' + escribirGaleria() + ' capturas.');
    if (hechos.length !== pendientes.length) {
        console.error('Faltaron ' + (pendientes.length - hechos.length) + ' capturas.');
        process.exitCode = 1;
    }
} finally {
    try { fs.unlinkSync(tmp); } catch { /* ya borrado */ }
}
