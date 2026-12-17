# Instalador Windows — Tribunal Virtual Uruguay / DERECHO-JURISPRUDENCIA-UY
#
# Uso (en el proyecto, después de npm install):
#   powershell -ExecutionPolicy Bypass -File scripts\instalador-win.ps1
#
# Qué hace:
#   1. Genera el icono de la balanza si falta (npm run icono).
#   2. Genera el ZIP de entrega (npm run dist).
#   3. Deja dist\<carpeta>\ con la app + el acceso directo y el icono.
#   4. Compila un .exe de arranque con csc.exe (incluido en Windows, sin instalar nada).
#      Si csc.exe no aparece, deja un .lnk + .vbs equivalentes y lo dice, sin fallar.

$ErrorActionPreference = 'Stop'

$Raiz = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $Raiz

# --- Instalador moderno (preferido) -----------------------------------------
# scripts/instalador.mjs arma UN solo .exe: dist\instalador\JuezLeyUY-Setup-<v>.exe
# con la app + 6.510 leyes + índices + node_modules + node.exe + el lanzador.
# Es lo que hay que entregar: se instala sin internet y sin Node aparte.
# Si falla (falta csc.exe, etc.), el script sigue con el flujo anterior de abajo.
Write-Host '== Instalador (JuezLeyUY-Setup .exe) ==' -ForegroundColor Cyan
& node scripts/instalador.mjs
if ($LASTEXITCODE -eq 0) {
    Write-Host ''
    Write-Host 'Listo. Ejecutables en dist\instalador:' -ForegroundColor Green
    Get-ChildItem -LiteralPath (Join-Path $Raiz 'dist\instalador') -File -ErrorAction SilentlyContinue |
        ForEach-Object { Write-Host ("  {0}  ({1:N1} MB)" -f $_.Name, ($_.Length / 1MB)) }
    Write-Host '  Doble clic en JuezLeyUY-Setup-*.exe para instalar.'
    exit 0
}
Write-Host 'El instalador moderno falló; se intenta el flujo anterior (ZIP + carpeta).' -ForegroundColor Yellow

Write-Host '== Icono de la balanza ==' -ForegroundColor Cyan
$Ico = Join-Path $Raiz 'assets\icono-balanza.ico'
if (-not (Test-Path $Ico)) {
    node scripts/icono-balanza.mjs
} else {
    Write-Host "  ya existe: $Ico"
}

Write-Host '== Paquete de entrega ==' -ForegroundColor Cyan
node scripts/empaquetar.mjs

$Dist = Join-Path $Raiz 'dist'
# npm run dist deja el paquete en dist\entrega\ (juez-ley-uy-completo.zip por
# defecto, o juez-ley-uy.zip con --sin-leyes). Se buscan ambos nombres y la
# ubicación vieja dist\juez-ley-uy.zip por si el ZIP se movió a mano.
$CandidatosZip = @(
    (Join-Path $Dist 'entrega\juez-ley-uy-completo.zip'),
    (Join-Path $Dist 'entrega\juez-ley-uy.zip'),
    (Join-Path $Dist 'juez-ley-uy-completo.zip'),
    (Join-Path $Dist 'juez-ley-uy.zip')
)
$Zip = $CandidatosZip | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $Zip) { throw 'No se encontró el ZIP de entrega en dist\entrega. Corré primero: npm run dist' }

$Carpeta = Join-Path $Dist 'instalador'
if (Test-Path $Carpeta) { Remove-Item $Carpeta -Recurse -Force }
New-Item -ItemType Directory -Path $Carpeta | Out-Null
Expand-Archive -LiteralPath $Zip -DestinationPath $Carpeta -Force

$Version = (Get-Content (Join-Path $Raiz 'package.json') -Raw | ConvertFrom-Json).version
$Nombre = 'Juez Ley UY'
$Node = (Get-Command node -ErrorAction SilentlyContinue)
if (-not $Node) { throw 'Node.js no está en el PATH. Instalalo antes de compilar el instalador.' }
$NodeExe = $Node.Source
$ServerJs = Join-Path $Carpeta 'server.js'

# --- Lanzador .exe con csc.exe (C# de la framework, viene con Windows) ---
$Csc = $null
foreach ($ruta in @(
    "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
    "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)) {
    if (Test-Path $ruta) { $Csc = $ruta; break }
}

$fuente = @"
using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

class Lanzador {
    [STAThread]
    static void Main() {
        string baseDir = AppDomain.CurrentDomain.BaseDirectory;
        string node = @"$NodeExe";
        string server = Path.Combine(baseDir, "server.js");
        if (!File.Exists(server)) {
            MessageBox.Show("No se encontró server.js junto a este acceso.", "Juez Ley UY", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }
        ProcessStartInfo psi = new ProcessStartInfo(node, "\"" + server + "\"");
        psi.WorkingDirectory = baseDir;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        try { Process.Start(psi); }
        catch (Exception e) {
            MessageBox.Show("No se pudo iniciar: " + e.Message, "Juez Ley UY", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }
        System.Threading.Thread.Sleep(1500);
        try { Process.Start("http://127.0.0.1:4100/"); } catch { }
    }
}
"@

$fuenteCs = Join-Path $Dist 'lanzador.cs'
Set-Content -LiteralPath $fuenteCs -Value $fuente -Encoding UTF8

$ExeSalida = Join-Path $Carpeta 'JuezLeyUY.exe'
$generadoExe = $false
if ($Csc) {
    Write-Host '== Compilando lanzador .exe ==' -ForegroundColor Cyan
    $args = @(
        '/nologo', '/target:winexe', '/optimize+',
        "/out:$ExeSalida",
        "/win32icon:$Ico",
        '/reference:System.Windows.Forms.dll',
        $fuenteCs
    )
    & $Csc @args | Out-Null
    if (Test-Path $ExeSalida) { $generadoExe = $true }
}

if (-not $generadoExe) {
    Write-Host 'csc.exe no disponible: se deja un acceso directo + .vbs (mismo efecto).' -ForegroundColor Yellow
    $vbs = Join-Path $Carpeta 'JuezLeyUY.vbs'
    $lineas = @(
        'Set sh = CreateObject("WScript.Shell")',
        'Set fso = CreateObject("Scripting.FileSystemObject")',
        'base = fso.GetParentFolderName(WScript.ScriptFullName)',
        'sh.CurrentDirectory = base',
        "sh.Run ""\"" & "$NodeExe" & "\" \""" & base & "\server.js\"""", 0, False",
        'WScript.Sleep 1500',
        'sh.Run "http://127.0.0.1:4100/"'
    )
    Set-Content -LiteralPath $vbs -Value ($lineas -join "`r`n") -Encoding ASCII

    $ws = New-Object -ComObject WScript.Shell
    $lnk = $ws.CreateShortcut((Join-Path $Carpeta "$Nombre.lnk"))
    $lnk.TargetPath = "$env:WINDIR\System32\wscript.exe"
    $lnk.Arguments = '"' + $vbs + '"'
    $lnk.WorkingDirectory = $Carpeta
    $lnk.IconLocation = $Ico
    $lnk.Description = "$Nombre $Version"
    $lnk.Save()
}

Remove-Item -LiteralPath $fuenteCs -Force

Write-Host ''
Write-Host "Instalador listo en: dist\instalador" -ForegroundColor Green
Write-Host "  Version:  $Version"
Write-Host "  Icono:    assets\icono-balanza.ico"
Write-Host "  Lanzador: $(if ($generadoExe) { 'JuezLeyUY.exe' } else { 'JuezLeyUY.lnk (+ .vbs)' })"
Write-Host '  Para instalar en otra PC: copiar dist\instalador completo y ejecutar el lanzador.'
