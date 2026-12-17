/**
 * servidor.js — Encuentra al servidor local de la app.
 *
 * ¿Por qué existe? La app puede abrirse de tres formas:
 *   1. Desde el propio servidor (http://127.0.0.1:4100/) → mismo origen.
 *   2. Desde el previsualizador o cualquier otro puerto local (http://localhost:3500).
 *   3. Como archivo suelto (file://).
 *
 * En los casos 2 y 3 las rutas relativas («/api/llm/chat») no llegan a la API:
 * el servidor estático devuelve su 404 o su index.html, y Z.ai fallaba con un
 * error de CORS. Aquí se sondean los puertos locales donde el servidor puede
 * estar escuchando (4100 y, si estaba ocupado, hasta 4109) y se usa el primero
 * que conteste /api/salud con JSON. El servidor acepta CORS de orígenes
 * locales, así que el navegador deja entrar la respuesta.
 */

const PUERTO_BASE = 4100;
const CANTIDAD_PUERTOS = 10;
const CLAVE_MANUAL = 'API_SERVIDOR';
const VIGENCIA_FALLO_MS = 8000;

/** undefined = sin averiguar · '' = mismo origen · 'http://...' = otro origen · null = no hay */
let base;
let sondeando = null;
let ultimoFallo = 0;

function manual() {
    try {
        return String(localStorage.getItem(CLAVE_MANUAL) || '').trim().replace(/\/+$/, '');
    } catch (e) {
        return '';
    }
}

/** Fija (o borra) una URL de servidor puesta a mano. */
export function servidorManual(valor) {
    try {
        const v = String(valor || '').trim().replace(/\/+$/, '');
        if (v) localStorage.setItem(CLAVE_MANUAL, v);
        else localStorage.removeItem(CLAVE_MANUAL);
    } catch (e) {
        // sin localStorage (modo privado estricto): no hay nada que guardar
    }
    base = undefined;
    ultimoFallo = 0;
}

function origenActual() {
    try {
        return (typeof location !== 'undefined' && location.protocol) || '';
    } catch (e) {
        return '';
    }
}

/**
 * Orígenes a probar, EN ORDEN:
 *   manual  → lo que el usuario puso a mano
 *   mismo   → la propia página (sólo si se sirvió por http/https)
 *   locales → 127.0.0.1:4100..4109 (la dirección propia del servidor)
 *   alias   → localhost:4100..4109 (sólo si los anteriores no contestan)
 * Con esta separación el resultado es determinista: si el servidor está en
 * su puerto, la base es http://127.0.0.1:4100 y no depende de quién conteste
 * primero en la red.
 */
function candidatos() {
    const m = manual();
    const protocolo = origenActual();
    const http = protocolo === 'http:' || protocolo === 'https:';
    const hostActual = http && typeof location !== 'undefined' ? location.host : '';

    const locales = [];
    const alias = [];
    for (let p = PUERTO_BASE; p < PUERTO_BASE + CANTIDAD_PUERTOS; p++) {
        if (hostActual !== '127.0.0.1:' + p) locales.push('http://127.0.0.1:' + p);
        if (hostActual !== 'localhost:' + p) alias.push('http://localhost:' + p);
    }

    return {
        manual: m,
        mismo: http ? '' : null,
        locales,
        alias
    };
}

async function responde(origen) {
    let control = null;
    let reloj = null;
    try {
        if (typeof AbortController !== 'undefined') {
            control = new AbortController();
            reloj = setTimeout(() => control.abort(), 1500);
        }
        const r = await fetch(origen + '/api/salud', {
            cache: 'no-store',
            signal: control ? control.signal : undefined
        });
        if (!r.ok) return false;
        const tipo = r.headers.get('content-type') || '';
        if (!tipo.includes('json')) return false;
        const d = await r.json();
        return !!(d && (d.estado === 'ok' || d.estado === 'cargando'));
    } catch (e) {
        return false;
    } finally {
        if (reloj) clearTimeout(reloj);
    }
}

/** Primer origen de la lista que contesta /api/salud, o null si ninguno. */
async function alguno(origenes) {
    if (!origenes || !origenes.length) return null;
    try {
        return await Promise.any(
            origenes.map(async (origen) => {
                if (await responde(origen)) return origen;
                throw new Error('sin respuesta');
            })
        );
    } catch (e) {
        return null;
    }
}

/**
 * Base del servidor local.
 * @returns {Promise<string|null>} '' si es el mismo origen, 'http://127.0.0.1:4100'
 *          si está en otro puerto, o null si no se encontró.
 */
export async function baseServidor({ forzar = false } = {}) {
    if (forzar) {
        base = undefined;
        ultimoFallo = 0;
    }
    if (base !== undefined) {
        // Si antes no apareció, no se repite el sondeo en cada mensaje:
        // se espera unos segundos antes de volver a probar.
        if (base !== null || Date.now() - ultimoFallo > VIGENCIA_FALLO_MS) return base;
        ultimoFallo = Date.now();
    } else {
        ultimoFallo = Date.now();
    }
    if (sondeando) return sondeando;

    sondeando = (async () => {
        const c = candidatos();

        // 1) URL puesta a mano (tiene prioridad absoluta)
        if (c.manual && (await responde(c.manual))) {
            base = c.manual;
            return base;
        }

        // 2) Mismo origen: la página la sirve nuestro propio servidor
        if (c.mismo !== null && (await responde(c.mismo))) {
            base = '';
            return base;
        }

        // 3) 127.0.0.1:4100..4109 en paralelo (la dirección propia)
        const enLocal = await alguno(c.locales);
        if (enLocal) {
            base = enLocal;
            return base;
        }

        // 4) Sólo si no hubo respuesta: localhost:4100..4109
        base = (await alguno(c.alias)) || null;
        return base;
    })();

    try {
        return await sondeando;
    } finally {
        sondeando = null;
    }
}

/** Olvida el resultado para volver a sondear en la próxima llamada. */
export function olvidarServidor() {
    base = undefined;
    ultimoFallo = 0;
}

/** URL completa para un recurso /api/... (relativa si es el mismo origen). */
export async function urlApi(ruta) {
    const b = await baseServidor();
    if (!b) return ruta;
    return b + ruta;
}

/** true si hay servidor local (mismo origen o encontrado en 127.0.0.1). */
export async function hayServidor() {
    return (await baseServidor()) !== null;
}
