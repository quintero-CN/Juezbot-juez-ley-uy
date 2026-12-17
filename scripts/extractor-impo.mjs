// Extractor de artículos de IMPO por ESTRUCTURA HTML, no por texto plano.
// IMPO marca cada artículo así:
//   <a name="1" id="1"></a><h4><a href="/bases/.../1"> Artículo 1</a></h4><pre>texto...</pre>
// Este módulo convierte ese HTML en [{numero, texto}] limpio.
// Uso: import { extraerArticulos, limpiarHtml } from './extractor-impo.mjs'

/** Quita etiquetas, entidades y ruido de IMPO. */
export function limpiarHtml(s) {
    return String(s)
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * Extrae los artículos de una página de IMPO.
 * Estrategia: localizar cada ancla <a name="N" id="N"> y cortar hasta la siguiente.
 * Si no hay anclas, cae al patrón <h4>...Artículo N...</h4>.
 * @param {string} html
 * @returns {{numero:number|null, texto:string}[]}
 */
export function extraerArticulos(html) {
    const articulos = [];

    // 1) Estrategia por anclas: <a name="12" id="12"></a> ... hasta el siguiente ancla
    const anclas = [...html.matchAll(/<a\s+name=["'](\d+)["']\s+id=["']\1["']\s*><\/a>/gi)];
    if (anclas.length >= 3) {
        for (let i = 0; i < anclas.length; i++) {
            const desde = anclas[i].index + anclas[i][0].length;
            const hasta = i + 1 < anclas.length ? anclas[i + 1].index : html.length;
            const bloque = html.slice(desde, hasta);
            const numero = Number(anclas[i][1]);
            const texto = limpiarHtml(bloque);
            if (texto.length > 15) articulos.push({ numero, texto });
        }
        return articulos;
    }

    // 2) Respaldo: <h4>...Artículo N...</h4> seguido de contenido.
    //    Acepta también «Artículo Unico», «Artículo 1º», «Artículo 1ro» y
    //    «Artículo 1 bis»: las leyes de un solo artículo usan esas formas y
    //    antes se descartaban enteras.
    const marcas = [...html.matchAll(/<h4[^>]*>[\s\S]{0,200}?Art[ií]culo\s+([\wº°]+)[\s\S]{0,200}?<\/h4>/gi)];
    for (let i = 0; i < marcas.length; i++) {
        const desde = marcas[i].index + marcas[i][0].length;
        const hasta = i + 1 < marcas.length ? marcas[i + 1].index : html.length;
        const texto = limpiarHtml(html.slice(desde, hasta));
        if (texto.length > 15) {
            const etiqueta = marcas[i][1];
            const num = /^\d+$/.test(etiqueta) ? Number(etiqueta) : null;
            articulos.push({ numero: num, texto: 'Artículo ' + etiqueta + '. ' + texto });
        }
    }

    // 3) Último recurso: la página trae el texto pero sin <h4> de artículo
    //    (leyes de un artículo único servidas en <pre> suelto).
    if (!articulos.length) {
        const cuerpo = html.match(/<pre[^>]*>([\s\S]{80,}?)<\/pre>/i);
        if (cuerpo) {
            const texto = limpiarHtml(cuerpo[1]);
            if (texto.length > 40) articulos.push({ numero: null, texto });
        }
    }

    return articulos;
}

/** Extrae el título real de la norma desde <title> o el primer <h1>/<h2>. */
export function extraerTitulo(html) {
    const t = html.match(/<title>([^<]*)<\/title>/i);
    if (t) {
        const limpio = limpiarHtml(t[1]).replace(/^IMPO\s*[-–]\s*/i, '').trim();
        if (limpio) return limpio;
    }
    const h = html.match(/<h[12][^>]*>([\s\S]{0,200}?)<\/h[12]>/i);
    return h ? limpiarHtml(h[1]) : '';
}
