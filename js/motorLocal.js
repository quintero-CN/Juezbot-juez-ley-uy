/*
 * motorLocal.js — El motor que responde SIEMPRE, sin configurar nada.
 *
 * Orden de la cadena (se usa el primero que conteste):
 *   1. Modelo local pequeño (motor local o Ollama en :11434, si está encendido)
 *   2. Respuesta extractiva sobre el índice IMPO (siempre funciona, offline)
 *
 * El modo 2 NO inventa: copia los artículos reales que el índice encontró
 * y arma un resumen con reglas. Es el piso de calidad del sistema: un
 * motor de 270M parámetros no puede razonar derecho uruguayo, pero sí se
 * puede garantizar que la app devuelva los artículos correctos citados.
 */

import { contextoLegal, cargarIndice } from './rag.js';

export const NOMBRE_MOTOR = 'Motor legal local (extractivo) · IMPO';

const MAX_TEXTO_ARTICULO = 1400;
const MAX_ARTICULOS = 4;

const LIMITES = [
    'Esto es una respuesta automática del motor local: transcribe los artículos del índice IMPO que mejor coinciden, ordenados por relevancia. No es un dictamen jurídico.',
    'No reemplaza asesoramiento profesional. Verifique la norma vigente en impo.com.uy antes de usarla en un escrito.'
];

const PALABRAS_MATERIA = [
    ['penal', ['penal', 'delito', 'hurto', 'robo', 'rappiña', 'homicidio', 'lesiones', 'estafa', 'receptación', 'cómplice', 'autor', 'pena', 'prisión']],
    ['civil', ['civil', 'contrato', 'obligación', 'daño', 'responsabilidad', 'propiedad', 'posesión', 'sucesión', 'herencia', 'prescripción']],
    ['laboral', ['laboral', 'trabajo', 'trabajador', 'empleador', 'despido', 'salario', 'jornal', 'licencia', 'sindicato']],
    ['familia', ['familia', 'matrimonio', 'divorcio', 'tenencia', 'pensión', 'alimentos', 'filiación', 'adopción', 'unión concubinaria']],
    ['procesal', ['proceso', 'demanda', 'contestación', 'prueba', 'apelación', 'recurso', 'competencia', 'nulidad', 'juicio', 'sentencia']],
    ['niñez', ['niño', 'niña', 'adolescente', 'niñez', 'menor', 'tutela', 'curatela']],
    ['tributario', ['tributario', 'impuesto', 'tributo', 'iva', 'irae', 'dgi', 'contribuyente']],
    ['constitucional', ['constitución', 'constitucional', 'garantía', 'amparo', 'inconstitucionalidad', 'derechos']]
];

export function detectarMateria(consulta) {
    const t = String(consulta || '').toLowerCase();
    let mejor = 'general';
    let puntaje = 0;
    for (const [materia, palabras] of PALABRAS_MATERIA) {
        const n = palabras.reduce((acc, p) => acc + (t.includes(p) ? 1 : 0), 0);
        if (n > puntaje) { puntaje = n; mejor = materia; }
    }
    return mejor;
}

/** Recorta un artículo al párrafo que contiene los términos buscados. */
function recortar(texto, consulta) {
    let cuerpo = String(texto || '').replace(/\s+/g, ' ').trim();
    if (!cuerpo) return '';
    if (cuerpo.length <= MAX_TEXTO_ARTICULO) return cuerpo;

    const terminos = String(consulta || '')
        .toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .split(/\s+/)
        .filter((p) => p.length > 3);

    const plano = cuerpo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    let pos = -1;
    for (const termino of terminos) {
        const i = plano.indexOf(termino);
        if (i >= 0 && (pos < 0 || i < pos)) pos = i;
    }
    if (pos < 0) return cuerpo.slice(0, MAX_TEXTO_ARTICULO) + '…';

    const desde = Math.max(0, pos - 400);
    return (desde > 0 ? '…' : '') + cuerpo.slice(desde, desde + MAX_TEXTO_ARTICULO) + '…';
}

function cita(hallado, indice) {
    const ref = hallado.articulo ? 'Art. ' + hallado.articulo : 'fragmento';
    return `[${indice}] ${hallado.titulo} — ${ref}`;
}

const TRONCALES = [
    ['codigo-penal.txt', 'Código Penal (Ley 9.155)'],
    ['codigo-civil.txt', 'Código Civil (Ley 16.603)'],
    ['codigo-general-proceso.txt', 'Código General del Proceso (Ley 15.982)'],
    ['codigo-ninez-adolescencia.txt', 'Código de la Niñez y la Adolescencia (Ley 17.823)'],
    ['codigo-tributario.txt', 'Código Tributario'],
    ['constitucion.txt', 'Constitución de la República']
];

let cacheTroncales = null;

function normalizarSinAcentos(t) {
    return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Busca párrafos con los términos de la consulta en los códigos que vienen con la app. */
export async function buscarEnTextosTroncales(consulta) {
    const terminos = normalizarSinAcentos(consulta)
        .replace(/[^a-z0-9ñ\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 3)
        .slice(0, 8);
    if (!terminos.length) return [];

    if (!cacheTroncales) {
        cacheTroncales = [];
        for (const [archivo, titulo] of TRONCALES) {
            try {
                const res = await fetch('leyes/' + archivo, { cache: 'no-store' });
                if (!res.ok) continue;
                const crudo = await res.text();
                const parrafos = crudo
                    .replace(/\r/g, '')
                    .split(/\n\s*\n+/)
                    .map((p) => p.replace(/[ \t]+/g, ' ').trim())
                    .filter((p) => p.length > 120 && p.length < 4000);
                cacheTroncales.push({ titulo, parrafos });
            } catch (e) {
                // archivo ausente: se salta
            }
        }
    }

    // Puntaje: nº de términos distintos + bonus por aparición en las
    // primeras 200 letras del párrafo (donde va el artículo).
    const puntuados = [];
    for (const doc of cacheTroncales) {
        for (const parrafo of doc.parrafos) {
            const plano = normalizarSinAcentos(parrafo);
            const inicio = plano.slice(0, 200);
            let aciertos = 0;
            let bonus = 0;
            for (const t of terminos) {
                if (!plano.includes(t)) continue;
                aciertos++;
                if (inicio.includes(t)) bonus += 0.5;
            }
            if (!aciertos) continue;
            {
                const m = parrafo.match(/Art[íi]culo\s+([0-9]+[^\s]{0,6})/i);
                puntuados.push({
                    titulo: doc.titulo,
                    texto: parrafo,
                    aciertos: aciertos + bonus,
                    articulo: m ? m[1] : ''
                });
            }
        }
    }

    puntuados.sort((a, b) => b.aciertos - a.aciertos);
    return puntuados.slice(0, MAX_ARTICULOS).map((p) => ({
        ley: p.titulo,
        titulo: p.titulo,
        articulo: p.articulo,
        texto: p.texto,
        puntaje: p.aciertos
    }));
}

/**
 * Respuesta extractiva: no genera lenguaje nuevo, ordena y cita lo que hay.
 * @param {string} pregunta
 * @param {string} contextoTexto contexto pegado por el usuario (opcional)
 */
export async function responderExtractivo(pregunta, contextoTexto) {
    const materia = detectarMateria(pregunta);
    let hallados = [];

    try {
        await cargarIndice();
        const res = await contextoLegal(pregunta, MAX_ARTICULOS + 2);
        hallados = Array.isArray(res && res.hallados) ? res.hallados : [];
    } catch (e) {
        hallados = [];
    }

    // Ranking por materia: la consulta "hurto" trae primero códigos de otra
    // rama (Civil art. 2279 aparece antes que Penal art. 340). Los códigos de
    // la materia detectada suben, el resto baja — sin descartar nada.
    const PREFERIDOS = {
        penal: ['codigo-penal', 'Código Penal'],
        civil: ['codigo-civil', 'Código Civil'],
        procesal: ['codigo-general-proceso', 'Código General del Proceso'],
        niñez: ['codigo-ninez-adolescencia', 'Código de la Niñez'],
        tributario: ['codigo-tributario', 'Código Tributario'],
        constitucional: ['constitucion', 'Constitución'],
        laboral: ['laboral'],
        familia: ['familia', 'civil']
    };
    const clave = normalizarSinAcentos(PREFERIDOS[materia] ? PREFERIDOS[materia].join(' ') : '');
    const aciertosMateria = (h) => {
        if (materia === 'general' || !clave) return 0;
        const etiqueta = normalizarSinAcentos((h.ley || '') + ' ' + (h.titulo || ''));
        return PREFERIDOS[materia].some((p) => etiqueta.includes(normalizarSinAcentos(p))) ? 1 : 0;
    };
    hallados = (hallados || [])
        .map((h, i) => ({ h, i, bonus: aciertosMateria(h) }))
        .sort((a, b) => b.bonus - a.bonus || a.i - b.i)
        .map((x) => x.h);

    const lineas = [];
    lineas.push('**Materia detectada:** ' + materia);
    lineas.push('');

    if (contextoTexto && contextoTexto.trim()) {
        lineas.push('**Texto que adjuntaste:**');
        lineas.push('');
        lineas.push(recortar(contextoTexto, pregunta));
        lineas.push('');
    }

    let utiles = (hallados || []).filter((h) => h && (h.texto || h.titulo));
    // Dos normas distintas pueden traer el mismo artículo: se cita una vez.
    const vistos = new Set();
    utiles = utiles.filter((h) => {
        const k = normalizarSinAcentos(h.titulo || '') + '|' + (h.articulo ?? '') + '|' + String(h.texto || '').slice(0, 80);
        if (vistos.has(k)) return false;
        vistos.add(k);
        return true;
    });
    let origenBusqueda = 'índice IMPO';

    // Última red: si el índice no está generado, se busca en los .txt troncales
    // que siempre viajan con la app. Así el motor responde igual en una
    // instalación recién descomprimida.
    if (!utiles.length) {
        const halladosTxt = await buscarEnTextosTroncales(pregunta);
        if (halladosTxt.length) {
            utiles = halladosTxt;
            origenBusqueda = 'textos troncales en disco';
        }
    }

    if (utiles.length) {
        lineas.push('**Fragmentos más cercanos a tu consulta (' + origenBusqueda + '):**');
        lineas.push('');
        utiles.slice(0, MAX_ARTICULOS).forEach((h, i) => {
            lineas.push('**' + cita(h, i + 1) + '**');
            const cuerpo = recortar(h.texto, pregunta);
            if (cuerpo) lineas.push(cuerpo);
            lineas.push('');
        });
    } else {
        lineas.push('No encontré artículos para esa consulta en el material local.');
        lineas.push('Probá con términos de la ley (por ejemplo «hurto», «despido», «apelación») o revisá la pestaña «Cobertura IMPO» para ver qué leyes están indexadas.');
        lineas.push('');
    }

    lineas.push('---');
    lineas.push(...LIMITES.map((l) => '_' + l + '_'));

    const fuentes = utiles.slice(0, MAX_ARTICULOS).map((h) => ({
        ley: h.titulo,
        articulo: h.articulo || '—',
        puntaje: h.puntaje
    }));

    return {
        motor: NOMBRE_MOTOR,
        proveedor: 'local-extractivo',
        modelo: 'sin-modelo (reglas + índice)',
        materia,
        texto: lineas.join('\n'),
        fuentes,
        verificable: true,
        aviso: 'Respuesta construida sólo con el texto de las normas indexadas. No hay razonamiento generativo.'
    };
}

/** ¿Hay un modelo local pequeño disponible para intentar primero? */
export async function modeloLocalDisponible() {
    const url = (localStorage.getItem('MOTOR_LOCAL_URL') || 'http://localhost:11434').replace(/\/+$/, '');
    try {
        const res = await fetch(url + '/api/tags', { signal: AbortSignal.timeout ? AbortSignal.timeout(1200) : undefined });
        if (!res.ok) return null;
        const data = await res.json();
        const modelos = (data.models || []).map((m) => m.name);
        if (!modelos.length) return null;
        const preferido = localStorage.getItem('MOTOR_LOCAL_MODELO');
        const elegido = (preferido && modelos.includes(preferido))
            ? preferido
            : modelos.find((m) => /gemma3|gemma2|qwen2\.5:0\.5b|llama3\.2:1b|phi3:mini/i.test(m)) || modelos[0];
        return { url, modelo: elegido, modelos };
    } catch (e) {
        return null;
    }
}

/**
 * Genera con un modelo local pequeño. Si el modelo no existe o tarda, no rompe:
 * quien llama cae al extractivo.
 */
export async function responderConModeloLocal(pregunta, contextoTexto, disponible) {
    const info = disponible || await modeloLocalDisponible();
    if (!info) return null;

    const contexto = contextoTexto ? '\n\nTexto aportado:\n' + contextoTexto.slice(0, 2500) : '';
    const prompt = 'Responde en español, en derecho uruguayo, citando artículos sólo si aparecen en el contexto. ' +
        'Si no alcanza la información, dilo.\n\nConsulta: ' + pregunta + contexto;

    const res = await fetch(info.url + '/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: info.modelo, prompt, stream: false, options: { num_predict: 400, temperature: 0.2 } })
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    const texto = (data.response || '').trim();
    if (!texto || texto.length < 40) return null;

    return {
        motor: 'Modelo local ' + info.modelo,
        proveedor: 'local-ollama',
        modelo: info.modelo,
        texto,
        fuentes: [],
        verificable: false,
        aviso: 'Generado por un modelo pequeño en tu equipo: puede equivocarse en detalles y no conoce normas posteriores a su entrenamiento.'
    };
}
