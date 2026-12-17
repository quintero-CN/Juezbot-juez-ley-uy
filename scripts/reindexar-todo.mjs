// REINDEXADOR v2 — convierte todos los .txt de leyes/ en leyes/indice.json.
//
// El corte por lineas en blanco falla: los archivos viejos traen lineas con
// espacios y el Código Civil perdia 2400 articulos. Aqui se parte por el
// marcador "Articulo N", que es el unico fiable en TODOS los formatos.
//
// Uso: node scripts/reindexar-todo.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '..');
const DIR_LEYES = path.join(RAIZ, 'leyes');
const SALIDA = path.join(DIR_LEYES, 'indice.json');

const MAX_TEXTO = 4000;   // tope por fragmento
const MIN_TEXTO = 25;     // por debajo es ruido

/** Limpia el texto de un articulo: colapsa espacios, quita ruido de IMPO. */
function limpiar(s) {
    return String(s)
        .replace(/\r/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/^\s*Referencias al art[ií]culo\s*$/gim, '')
        .replace(/^\s*Ayuda\s*$/gim, '')
        .replace(/^\s*Volver\s*$/gim, '')
        .trim();
}

/**
 * Parte un .txt en articulos buscando cada "Articulo N".
 * Devuelve [{numero, texto}].
 */
function partirArticulos(contenido) {
    // Localiza todas las posiciones donde empieza un articulo.
    const marcas = [];
    const re = /Art[ií]culo\s+(\d+)\s*(?:[º°]|\.-|\.|\(|-|:|\s)/gi;
    let m;
    while ((m = re.exec(contenido)) !== null) {
        marcas.push({ numero: Number(m[1]), inicio: m.index });
    }

    if (!marcas.length) {
        // Sin articulos: el archivo entero es un fragmento unico.
        const texto = limpiar(contenido);
        return texto.length >= MIN_TEXTO ? [{ numero: null, texto: texto.slice(0, MAX_TEXTO) }] : [];
    }

    const salida = [];
    for (let i = 0; i < marcas.length; i++) {
        const desde = marcas[i].inicio;
        const hasta = i + 1 < marcas.length ? marcas[i + 1].inicio : contenido.length;
        const texto = limpiar(contenido.slice(desde, hasta));
        if (texto.length >= MIN_TEXTO) {
            salida.push({ numero: marcas[i].numero, texto: texto.slice(0, MAX_TEXTO) });
        }
    }
    return salida;
}

/** Titulo: primera linea no vacia que no sea subrayado ni "Volver". */
function extraerTitulo(contenido, archivo) {
    for (const linea of contenido.split('\n').slice(0, 40)) {
        const t = linea.trim();
        if (!t) continue;
        if (/^[=\-\s]+$/.test(t)) continue;
        if (/^(Volver|Ayuda|Referencias al art)/i.test(t)) continue;
        if (t.length > 3) return t.slice(0, 160);
    }
    return archivo.replace(/\.txt$/, '');
}

// Los índices generados viven en leyes/ pero NO son leyes: si se cuelan, el
// reindexado se lee a sí mismo y cuenta archivos de más.
const NO_SON_LEYES = new Set(['indice.json', 'busqueda.json', 'textos.json']);

// Lee los .txt en subcarpetas (leyes/, leyes/impo/, etc.) sin recorrer los
// índices ni bajar más de dos niveles.
function listarTxt(dir, base = '') {
    const salida = [];
    if (!fs.existsSync(dir)) return salida;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const rel = base ? base + '/' + e.name : e.name;
        if (e.isDirectory()) {
            if (base) continue;              // un solo nivel de subcarpeta
            salida.push(...listarTxt(path.join(dir, e.name), e.name));
            continue;
        }
        if (!e.name.toLowerCase().endsWith('.txt')) continue;
        if (NO_SON_LEYES.has(e.name.toLowerCase())) continue;
        salida.push(rel);
    }
    return salida;
}

const archivos = listarTxt(DIR_LEYES).sort();

console.log('Reindexando', archivos.length, 'archivos...');
if (archivos.length <= 6) {
    console.log('');
    console.log('AVISO: sólo hay', archivos.length, 'archivos .txt en leyes/.');
    console.log('El paquete de entrega incluye únicamente los 6 códigos troncales.');
    console.log('Para tener todo el corpus:  npm run leyes:masiva   (descarga ~4.800 leyes de IMPO)');
    console.log('');
}

const entradas = [];
const resumen = [];

// La ingesta masiva dejó dos copias de la misma ley (ley-16001-1988.txt y
// leyes-16001-1988.txt, idénticas byte a byte: 1.004 pares). Sin deduplicar,
// cada artículo aparece dos veces en los resultados. Se normaliza el id y se
// guarda la primera copia del orden alfabético.
// Clave de deduplicación: ley-18719-2010, leyes-18719-2010 y ley-18719-2010-2
// son la misma norma; codigo-penal y codigo-penal-v2 no.
function huellaDe(id) {
    const h = id.replace(/^leyes?[-_]/, '');   // quita el prefijo pesado
    // 16001-1988 / 16001-1988-2 / 16001 -> ley-16001
    const m = h.match(/^(\d+)-\d{4}(?:-\d+)?$/);
    return m ? 'ley-' + m[1] : h;
}

const vistos = new Set();
const duplicados = [];

for (const archivo of archivos) {
    try {
        const contenido = fs.readFileSync(path.join(DIR_LEYES, archivo), 'utf8');
        // id plano: las subcarpetas dejan de importar para la búsqueda
        const id = path.basename(archivo).replace(/\.txt$/i, '');
        const huella = huellaDe(id);
        if (vistos.has(huella)) {
            duplicados.push(archivo);
            continue;
        }
        vistos.add(huella);
        const titulo = extraerTitulo(contenido, archivo);
        const arts = partirArticulos(contenido);

        if (!arts.length) {
            console.log('  (sin texto util)', archivo);
            continue;
        }

        for (const a of arts) {
            entradas.push({
                ley: id,
                titulo,
                articulo: a.numero,
                texto: a.texto
            });
        }

        resumen.push({
            id,
            titulo,
            fragmentos: arts.length,
            conNumero: arts.filter(a => a.numero !== null).length
        });
    } catch (e) {
        console.log('  ERROR', archivo, e.message);
    }
}

const indice = {
    generado: new Date().toISOString(),
    leyes: resumen.map(r => r.id),
    totalLeyes: resumen.length,
    fragmentos: entradas.length,
    conArticulo: entradas.filter(e => e.articulo !== null).length,
    entradas
};

fs.writeFileSync(SALIDA, JSON.stringify(indice), 'utf8');

// El paso siguiente vive en construir-indice-busqueda.mjs. Si existe, se corre
// aquí mismo: antes había que acordarse de dos comandos y, si faltaba el
// segundo, el navegador se quedaba sin índice de búsqueda sin decirlo.
const CONSTRUCTOR = path.join(AQUI, 'construir-indice-busqueda.mjs');
if (fs.existsSync(CONSTRUCTOR) && !process.argv.includes('--sin-busqueda')) {
    console.log('');
    console.log('Construyendo índice de búsqueda del navegador...');
    try {
        execFileSync(process.execPath, [CONSTRUCTOR], { stdio: 'inherit' });
    } catch (e) {
        console.error('Falló construir-indice-busqueda.mjs:', e.message);
        process.exitCode = 1;
    }
}

if (duplicados.length) {
    console.log('Omitidos por duplicados:', duplicados.length, '(misma ley con otro nombre)');
}

console.log('\n=== INDICE GENERADO ===');
console.log('Leyes:', indice.totalLeyes);
console.log('Fragmentos:', indice.fragmentos);
console.log('Con numero de articulo:', indice.conArticulo);
console.log('Tamano:', (fs.statSync(SALIDA).size / 1024 / 1024).toFixed(2), 'MB');

console.log('\n--- LEYES CON MAS ARTICULOS ---');
resumen.sort((a, b) => b.fragmentos - a.fragmentos);
resumen.slice(0, 12).forEach(r => {
    console.log(String(r.fragmentos).padStart(6), r.id);
});
