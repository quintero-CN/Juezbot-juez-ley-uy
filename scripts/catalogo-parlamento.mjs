// catalogo-parlamento.mjs
// Descarga el catálogo COMPLETO de leyes promulgadas desde el Parlamento
// (datos abiertos oficiales) y lo guarda en leyes/catalogo.json.
//
// Fuente: https://parlamento.gub.uy/transparencia/datos-abiertos/leyes-promulgadas/json
// Formato de cada entrada:
//   { Fecha, Numero_de_Ley, Texto_Original, Texto_Actualizado, Titulo }
//
// El campo Texto_Actualizado apunta a IMPO: es la URL que usa la ingesta.
// Uso:  node scripts/catalogo-parlamento.mjs

import fs from 'node:fs';
import path from 'node:path';

const URL_CATALOGO = 'https://parlamento.gub.uy/transparencia/datos-abiertos/leyes-promulgadas/json';
const DIR_LEYES = path.resolve('leyes');
const SALIDA = path.join(DIR_LEYES, 'catalogo.json');

// CloudFront del Parlamento bloquea peticiones sin User-Agent de navegador.
const CABECERAS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
    'Accept': 'application/json,text/csv,*/*'
};

function limpiarTitulo(t) {
    if (!t) return '';
    return String(t)
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

// Convierte la URL de IMPO en un id estable y seguro para nombre de archivo.
// https://www.impo.com.uy/bases/leyes/20540-2026  ->  ley-20540-2026
function idDesdeUrl(url) {
    const m = String(url || '').match(/\/bases\/([^/]+)\/([^/?#]+)/);
    if (!m) return null;
    return (m[1] + '-' + m[2]).replace(/[^a-z0-9-]/gi, '-').toLowerCase();
}

async function main() {
    if (!fs.existsSync(DIR_LEYES)) fs.mkdirSync(DIR_LEYES, { recursive: true });

    console.log('Descargando catálogo del Parlamento…');
    let texto;
    try {
        const res = await fetch(URL_CATALOGO, { headers: CABECERAS });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        texto = await res.text();
    } catch (e) {
        console.error('No se pudo descargar el catálogo:', e.message);
        process.exit(1);
    }

    let crudo;
    try {
        crudo = JSON.parse(texto);
    } catch (e) {
        console.error('El catálogo no es JSON válido:', e.message);
        process.exit(1);
    }

    if (!Array.isArray(crudo)) {
        console.error('El catálogo no es una lista.');
        process.exit(1);
    }

    const leyes = [];
    const vistos = new Set();

    for (const item of crudo) {
        const numero = String(item.Numero_de_Ley || '').trim();
        // Descartamos entradas sin número real (pensiones graciables y similares
        // llegan con "0" o vacío: no son leyes numeradas consultables).
        if (!numero || !/^\d+$/.test(numero) || Number(numero) === 0) continue;

        // Preferimos la URL actualizada de IMPO; si falta, la original del Parlamento.
        const urlImpo = String(item.Texto_Actualizado || '').trim();
        const urlParl = String(item.Texto_Original || '').trim();
        const url = /impo\.com\.uy/.test(urlImpo) ? urlImpo : (urlImpo || urlParl);
        const id = idDesdeUrl(url) || ('ley-' + numero);

        if (vistos.has(id)) continue;
        vistos.add(id);

        leyes.push({
            id,
            numero,
            fecha: String(item.Fecha || '').slice(0, 10),
            titulo: limpiarTitulo(item.Titulo) || ('Ley ' + numero),
            url,
            fuente: /impo\.com\.uy/.test(url) ? 'impo' : 'parlamento'
        });
    }

    // Orden por número descendente: las más nuevas primero.
    leyes.sort((a, b) => Number(b.numero) - Number(a.numero));

    const salida = {
        generado: new Date().toISOString(),
        fuente: URL_CATALOGO,
        total: leyes.length,
        conUrlImpo: leyes.filter(l => l.fuente === 'impo').length,
        leyes
    };

    fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 2), 'utf8');

    console.log('Catálogo guardado en', SALIDA);
    console.log('Total de leyes:', salida.total);
    console.log('Con URL de IMPO:', salida.conUrlImpo);
    console.log('Primera:', leyes[0] && (leyes[0].numero + ' — ' + leyes[0].titulo.slice(0, 60)));
    console.log('Última :', leyes[leyes.length - 1] && (leyes[leyes.length - 1].numero + ' — ' + leyes[leyes.length - 1].titulo.slice(0, 60)));
}

main();
