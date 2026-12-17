#!/usr/bin/env node
/**
 * ingesta-impo.mjs — Baja leyes de IMPO y construye el índice RAG local.
 *
 * Uso:
 *   node scripts/ingesta-impo.mjs                 (baja todas las del catálogo)
 *   node scripts/ingesta-impo.mjs --solo=codigo-civil
 *   node scripts/ingesta-impo.mjs --listar        (muestra el catálogo sin bajar)
 *
 * Salida:
 *   leyes/<id>.txt        texto plano limpio de la ley
 *   leyes/indice.json     fragmentos con metadatos para el buscador del chat
 *
 * Honestidad: IMPO puede cambiar su HTML. Si un documento no se puede parsear,
 * se informa y se sigue con el resto; nunca se inventa texto legal.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const DIR_LEYES = path.join(RAIZ, 'leyes');

// Catálogo: id -> { titulo, url, ley }
const CATALOGO = {
    'constitucion': {
        titulo: 'Constitución de la República',
        ley: '1967',
        url: 'https://www.impo.com.uy/bases/constitucion/1967-1967'
    },
    'codigo-civil': {
        titulo: 'Código Civil',
        ley: '16.603',
        url: 'https://www.impo.com.uy/bases/codigo-civil/16603-1994'
    },
    'codigo-penal': {
        titulo: 'Código Penal',
        ley: '9.155',
        url: 'https://www.impo.com.uy/bases/codigo-penal/9155-1933'
    },
    'codigo-general-proceso': {
        titulo: 'Código General del Proceso',
        ley: '15.982',
        url: 'https://www.impo.com.uy/bases/codigo-general-proceso/15982-1988'
    },
    'codigo-ninez-adolescencia': {
        titulo: 'Código de la Niñez y la Adolescencia',
        ley: '17.823',
        url: 'https://www.impo.com.uy/bases/codigo-ninez-adolescencia/17823-2004'
    },
    'codigo-tributario': {
        titulo: 'Código Tributario',
        ley: '14.306',
        url: 'https://www.impo.com.uy/bases/codigo-tributario/14306-1974'
    },

    // ── Ampliación (URLs verificadas contra IMPO el 2026-11-14) ──────────────
    'ley-19889-uruguay-consideracion': {
        titulo: 'Aprobacion de la ley de urgente consideracion',
        ley: '19.889',
        url: 'https://www.impo.com.uy/bases/leyes/19889-2020'
    },
    'ley-18172-rendicion-cuentas-2006': {
        titulo: 'Aprobacion de rendicion de cuentas y balance de ejecucion presupuestal',
        ley: '18.172',
        url: 'https://www.impo.com.uy/bases/leyes/18172-2007'
    },
    'ley-16713-seguridad-social': {
        titulo: 'Ley de la seguridad social',
        ley: '16.713',
        url: 'https://www.impo.com.uy/bases/leyes/16713-1995'
    },
    'ley-18651-discapacidad': {
        titulo: 'Ley de proteccion integral de personas con discapacidad',
        ley: '18.651',
        url: 'https://www.impo.com.uy/bases/leyes/18651-2010'
    },
    'ley-19574-lavado-activos': {
        titulo: 'Ley integral contra el lavado de activos',
        ley: '19.574',
        url: 'https://www.impo.com.uy/bases/leyes/19574-2017'
    },
    'ley-19210-inclusion-financiera': {
        titulo: 'Ley de inclusion financiera',
        ley: '19.210',
        url: 'https://www.impo.com.uy/bases/leyes/19210-2014'
    },
    'ley-19580-violencia-genero': {
        titulo: 'Ley de violencia hacia las mujeres basada en genero',
        ley: '19.580',
        url: 'https://www.impo.com.uy/bases/leyes/19580-2017'
    },
    'ley-18331-datos-personales': {
        titulo: 'Ley de proteccion de datos personales',
        ley: '18.331',
        url: 'https://www.impo.com.uy/bases/leyes/18331-2008'
    },
    'ley-19121-estatuto-funcionario': {
        titulo: 'Regulacion del estatuto del funcionario publico de la administracion central',
        ley: '19.121',
        url: 'https://www.impo.com.uy/bases/leyes/19121-2013'
    },
    'ley-18250-migraciones': {
        titulo: 'Ley de migraciones',
        ley: '18.250',
        url: 'https://www.impo.com.uy/bases/leyes/18250-2008'
    },
    'ley-17250-relaciones-consumo': {
        titulo: 'Ley de relaciones de consumo',
        ley: '17.250',
        url: 'https://www.impo.com.uy/bases/leyes/17250-2000'
    },
    'ley-10449-laboral': {
        titulo: 'Negociacion colectiva',
        ley: '10.449',
        url: 'https://www.impo.com.uy/bases/leyes/10449-1943'
    },
    'ley-12590-laboral': {
        titulo: 'Actividad privada. regimen de licencias anuales',
        ley: '12.590',
        url: 'https://www.impo.com.uy/bases/leyes/12590-1958'
    },
    'ley-16045-laboral': {
        titulo: 'Ley sobre igualdad de trato y oportunidades para ambos sexos en la actividad laboral',
        ley: '16.045',
        url: 'https://www.impo.com.uy/bases/leyes/16045-1989'
    },
    'ley-18395-flexibilizacion-jubilatoria': {
        titulo: 'Modificaciones a la ley 16.713 de seguridad social',
        ley: '18.395',
        url: 'https://www.impo.com.uy/bases/leyes/18395-2008'
    },
    'ley-18345-licencias-especiales': {
        titulo: 'Licencias especiales con goce de sueldo para los trabajadores de la actividad privada',
        ley: '18.345',
        url: 'https://www.impo.com.uy/bases/leyes/18345-2008'
    },
    'ley-18104-interes-general-igualdad': {
        titulo: 'Declaracion de interes general',
        ley: '18.104',
        url: 'https://www.impo.com.uy/bases/leyes/18104-2007'
    },
    'ley-18065-trabajo-domestico': {
        titulo: 'Regulacion del trabajo domestico',
        ley: '18.065',
        url: 'https://www.impo.com.uy/bases/leyes/18065-2006'
    },
    'ley-19161-subsidios-maternidad-paternidad': {
        titulo: 'Modificacion del subsidio por maternidad y fijacion de subsidio por paternidad y subsidio para cuidado del recien nacido',
        ley: '19.161',
        url: 'https://www.impo.com.uy/bases/leyes/19161-2013'
    },
    'ley-19978-teletrabajo': {
        titulo: 'Ley de Teletrabajo',
        ley: '19.978',
        url: 'https://www.impo.com.uy/bases/leyes/19978-2021'
    },
    'ley-18246-concubinato': {
        titulo: 'Ley de Unión Concubinaria',
        ley: '18.246',
        url: 'https://www.impo.com.uy/bases/leyes/18246-2007'
    },
    'ley-18620-identidad-genero': {
        titulo: 'Regulacion del derecho a la identidad de genero, cambio de nombre y sexo registral',
        ley: '18.620',
        url: 'https://www.impo.com.uy/bases/leyes/18620-2009'
    },
    'ley-16343-medicina-especializada': {
        titulo: 'Instalacion y funcionamiento de los institutos de medicina altamente especializada',
        ley: '16.343',
        url: 'https://www.impo.com.uy/bases/leyes/16343-1992'
    },
    'ley-17139-asignaciones-familiares': {
        titulo: 'Asignaciones familiares',
        ley: '17.139',
        url: 'https://www.impo.com.uy/bases/leyes/17139-1999'
    }
};

const args = process.argv.slice(2);
const soloArg = args.find((a) => a.startsWith('--solo='));
const solo = soloArg ? soloArg.split('=')[1] : null;
const listar = args.includes('--listar');
const nuevas = args.includes('--nuevas');

if (listar) {
    console.log('Catálogo de leyes:');
    for (const [id, info] of Object.entries(CATALOGO)) {
        console.log(`  ${id.padEnd(28)} ${info.titulo} (Ley ${info.ley})`);
    }
    process.exit(0);
}

/** Quita etiquetas HTML y normaliza espacios. */
function limpiarHtml(html) {
    return html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<\/(p|div|h[1-6]|li|tr|br)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** Parte el texto en fragmentos por artículo, con solape para no cortar ideas. */
function fragmentar(texto, id, titulo) {
    const fragmentos = [];
    // Intenta cortar por "Artículo N" / "ARTÍCULO N"; si no hay, corta por párrafos.
    const porArticulo = texto.split(/(?=(?:Art[íi]culo|ART[ÍI]CULO)\s+\d+)/g);

    if (porArticulo.length > 3) {
        porArticulo.forEach((bloque, i) => {
            const limpio = bloque.trim();
            if (limpio.length < 40) return;
            // IMPO escribe «Artículo 1º», «ARTÍCULO 1», «Artículo 1 bis»… y a veces
            // el encabezado del documento precede al primer artículo: se busca
            // dentro del bloque, no sólo al principio.
            const m = limpio.match(/(?:Art[íi]culo|ART[ÍI]CULO)\s+(\d+)/);
            fragmentos.push({
                ley: id,
                titulo,
                articulo: m ? m[1] : null,
                orden: i,
                texto: limpio.slice(0, 4000)
            });
        });
    } else {
        // Sin artículos reconocibles: trozos de ~1200 caracteres con solape de 200.
        const paso = 1000;
        for (let i = 0; i < texto.length; i += paso) {
            const trozo = texto.slice(i, i + paso + 200).trim();
            if (trozo.length < 60) continue;
            fragmentos.push({ ley: id, titulo, articulo: null, orden: i, texto: trozo });
        }
    }
    return fragmentos;
}

async function bajarUna(id, info) {
    console.log(`→ ${info.titulo} …`);
    let html;
    try {
        const res = await fetch(info.url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; CerebroNico-RAG/1.0; +local)',
                'Accept': 'text/html,application/xhtml+xml'
            }
        });
        if (!res.ok) {
            console.error(`  ✗ HTTP ${res.status} — ${info.url}`);
            return null;
        }
        // IMPO sirve ISO-8859-1 (verificado: con utf-8 se pierden 5574 caracteres
        // y «Artículo» desaparece). Se decodifica con el charset declarado.
        const buffer = Buffer.from(await res.arrayBuffer());
        const charset = (res.headers.get('content-type') || '').toLowerCase();
        const esUtf8 = charset.includes('utf-8');
        html = buffer.toString(esUtf8 ? 'utf8' : 'latin1');
    } catch (err) {
        console.error(`  ✗ Red: ${err.message}`);
        return null;
    }

    const texto = limpiarHtml(html);
    if (texto.length < 500) {
        console.error(`  ✗ Texto insuficiente (${texto.length} chars). IMPO pudo cambiar el formato.`);
        return null;
    }

    await fs.writeFile(path.join(DIR_LEYES, `${id}.txt`), texto, 'utf8');
    const frags = fragmentar(texto, id, info.titulo);
    console.log(`  ✓ ${texto.length} caracteres · ${frags.length} fragmentos`);
    return frags;
}

async function main() {
    await fs.mkdir(DIR_LEYES, { recursive: true });

    let ids = solo ? [solo] : Object.keys(CATALOGO);
    if (solo && !CATALOGO[solo]) {
        console.error(`No existe «${solo}» en el catálogo. Usa --listar para verlos.`);
        process.exit(1);
    }

    // --nuevas: baja SOLO las leyes que aún no tienen su .txt en disco.
    // Sirve para ampliar el índice sin volver a golpear IMPO por lo ya bajado.
    if (nuevas) {
        const yaBajadas = new Set(
            (await fs.readdir(DIR_LEYES).catch(() => []))
                .filter((f) => f.endsWith('.txt'))
                .map((f) => f.replace(/\.txt$/, ''))
        );
        ids = ids.filter((id) => !yaBajadas.has(id));
        if (!ids.length) {
            console.log('Todas las leyes del catálogo ya están bajadas. Nada que hacer.');
            process.exit(0);
        }
        console.log(`Faltan ${ids.length} ley(es): ${ids.join(', ')}`);
        console.log('');
    }

    const todos = [];
    const fallidos = [];

    for (const id of ids) {
        const frags = await bajarUna(id, CATALOGO[id]);
        if (frags) todos.push(...frags);
        else fallidos.push(id);
        // Cortesía con el servidor de IMPO.
        await new Promise((r) => setTimeout(r, 800));
    }

    // FUSIÓN: conserva los fragmentos de leyes ya indexadas que no se rebajaron
    // en esta corrida. Así se puede ingerir una ley por vez sin perder las demás.
    const rutaIndice = path.join(DIR_LEYES, 'indice.json');
    let previos = [];
    let leyesPrevias = [];
    try {
        const crudo = JSON.parse(await fs.readFile(rutaIndice, 'utf8'));
        if (Array.isArray(crudo.fragmentos)) {
            const rebajadas = new Set(ids.filter((i) => !fallidos.includes(i)));
            previos = crudo.fragmentos.filter((f) => !rebajadas.has(f.ley));
            leyesPrevias = (crudo.leyes || []).filter((l) => !rebajadas.has(l));
        }
    } catch {
        // Sin índice previo: primera corrida.
    }

    const fragmentosFinales = [...previos, ...todos];
    const leyesFinales = [...new Set([...leyesPrevias, ...ids.filter((i) => !fallidos.includes(i))])];

    const indice = {
        generado: new Date().toISOString(),
        totalFragmentos: fragmentosFinales.length,
        leyes: leyesFinales,
        fallidos,
        fragmentos: fragmentosFinales
    };

    await fs.writeFile(rutaIndice, JSON.stringify(indice, null, 2), 'utf8');

    console.log('');
    console.log(`Índice escrito: leyes/indice.json`);
    console.log(`  ${fragmentosFinales.length} fragmentos de ${indice.leyes.length} ley(es)`);
    if (fallidos.length) console.log(`  Fallaron: ${fallidos.join(', ')}`);
}

main().catch((err) => {
    console.error('Error fatal:', err);
    process.exit(1);
});
