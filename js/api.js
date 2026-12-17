/**
 * api.js — Puente entre la interfaz y los proveedores de IA.
 *
 * Regla de oro: la petición la hace el SERVIDOR LOCAL (POST /api/llm/chat),
 * no el navegador. Así Z.ai, Anthropic, DeepSeek y compañía funcionan aunque
 * su API no permita CORS. Si la app se abrió sin servidor (archivo suelto o
 * sandbox estático), se intenta la llamada directa y, si el navegador la
 * bloquea, el mensaje lo dice con claridad en vez de «Failed to fetch».
 */

import { responderExtractivo, responderConModeloLocal, modeloLocalDisponible, NOMBRE_MOTOR } from './motorLocal.js';
import { PROVEEDORES_RESPALDO, proveedorDeLista } from './proveedores.js';
import { baseServidor } from './servidor.js';

/** URL de la API: misma si la app la sirve el servidor local, o el puerto 4100. */
async function api(ruta) {
    const b = await baseServidor();
    return b ? b + ruta : ruta;
}

/** Mensaje único cuando no hay servidor local y el proveedor no admite CORS. */
function sinServidorMsg(nombre) {
    return (
        nombre +
        ' no permite llamadas directas desde el navegador (CORS) y el servidor local de la app (puerto 4100) no está respondiendo. ' +
        'Tus datos ya están guardados: abre una terminal en la carpeta de la app y ejecuta «npm start» (o abre JuezLeyUY.exe), ' +
        'y vuelve a intentar. Si estás usando el previsualizador, abre http://127.0.0.1:4100/ en el navegador.'
    );
}

export const SISTEMA = 'Eres un asistente jurídico especializado en derecho uruguayo. Responde con precisión, citando normativa cuando corresponda, y aclara cuando no estés seguro. Si no conoces una norma vigente, dilo en vez de inventarla.';

/** Catálogo activo (se reemplaza por el del servidor cuando responde). */
export let CATALOGO = PROVEEDORES_RESPALDO.slice();

const CLAVE_POR_DEFECTO = 'API_KEY';
const prefijoClave = (id) => 'AI_KEY_' + id;
const prefijoModelo = (id) => 'AI_MODEL_' + id;
const prefijoBase = (id) => 'AI_BASE_' + id;

export async function cargarCatalogo() {
    try {
        const r = await fetch(await api('/api/llm/proveedores'), { cache: 'no-store' });
        const tipo = r.headers.get('content-type') || '';
        if (!r.ok || !tipo.includes('json')) return CATALOGO;
        const d = await r.json();
        if (Array.isArray(d.proveedores) && d.proveedores.length) CATALOGO = d.proveedores;
    } catch (e) {
        // sin servidor: se queda la lista de respaldo
    }
    return CATALOGO;
}

export function proveedor(id) {
    return proveedorDeLista(CATALOGO, id);
}

export function modeloActual(id) {
    if (id === 'local') return '';
    const guardado = localStorage.getItem(prefijoModelo(id));
    if (guardado) return guardado;
    const p = proveedor(id);
    return (p && p.modeloDefecto) || '';
}

/** La ranura única de API Key: una por proveedor, con la última usada como respaldo. */
export function claveDe(id) {
    return (localStorage.getItem(prefijoClave(id)) || localStorage.getItem(CLAVE_POR_DEFECTO) || '').trim();
}

export function guardarClave(id, valor) {
    const v = String(valor || '').trim();
    if (v) {
        localStorage.setItem(prefijoClave(id), v);
        localStorage.setItem(CLAVE_POR_DEFECTO, v);
    } else {
        localStorage.removeItem(prefijoClave(id));
    }
}

export function baseDe(id) {
    return (localStorage.getItem(prefijoBase(id)) || '').trim();
}

function esRespuestaDeServidor(r) {
    const tipo = (r.headers && r.headers.get && r.headers.get('content-type')) || '';
    return tipo.includes('application/json');
}

/** Pide al servidor local la lista real de modelos del proveedor. */
export async function listarModelos(id, clave, baseUrl) {
    const p = proveedor(id);
    if (!p || id === 'local') return { modelos: [], nota: 'El motor local no necesita modelos.' };

    try {
        const r = await fetch(await api('/api/llm/modelos'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ proveedor: id, clave, baseUrl: baseUrl || '' })
        });
        if (r.ok && esRespuestaDeServidor(r)) return await r.json();
        if (esRespuestaDeServidor(r)) {
            const d = await r.json().catch(() => ({}));
            throw new Error(d.error || 'El servidor no pudo listar los modelos.');
        }
    } catch (e) {
        if (!(e instanceof TypeError)) throw e;
        // Sin servidor: se intenta directo donde el navegador lo permite.
    }

    if (id === 'gemini') {
        if (!clave) throw new Error('Falta la API Key de Gemini para listar los modelos.');
        // Paginado: con una sola página (pageSize=200) se perdían modelos.
        const todos = [];
        let token = '';
        for (let pagina = 0; pagina < 10; pagina++) {
            const url =
                'https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(clave) +
                '&pageSize=1000' + (token ? '&pageToken=' + encodeURIComponent(token) : '');
            const res = await fetch(url);
            const data = await res.json().catch(() => ({}));
            if (data.error) throw new Error(data.error.message || 'Error al listar modelos de Gemini');
            todos.push(...(data.models || []));
            token = data.nextPageToken || '';
            if (!token) break;
        }
        const lista = todos
            .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
            .map((m) => String(m.name || '').replace(/^models\//, ''))
            .filter((n) => n && !/embedding|aqa|imagen|veo|learnlm/i.test(n));
        const esGratis = (n) => /flash|lite/i.test(n);
        lista.sort((a, b) => {
            const fa = esGratis(a) ? 0 : 1;
            const fb = esGratis(b) ? 0 : 1;
            return fa !== fb ? fa - fb : a.localeCompare(b);
        });
        return { modelos: lista };
    }

    if (id === 'ollama') {
        const base = (baseUrl || p.base || 'http://localhost:11434').replace(/\/+$/, '');
        const res = await fetch(base + '/api/tags');
        const data = await res.json().catch(() => ({}));
        return { modelos: (data.models || []).map((m) => m.name).filter(Boolean).sort() };
    }

    return { modelos: [], nota: 'Para listar modelos hace falta el servidor local (abre la app con «npm start» o el .exe).' };
}

/**
 * Motor por defecto: no se configura nada. Usa un modelo local si existe y,
 * si no, responde con el índice IMPO (extractivo, sin claves ni costo).
 */
export async function chatPorDefecto(pregunta, contexto) {
    let info = null;
    try {
        info = await modeloLocalDisponible();
    } catch (e) {
        info = null;
    }

    if (info) {
        try {
            const r = await responderConModeloLocal(pregunta, contexto, info);
            if (r) {
                const leido = await responderExtractivo(pregunta, contexto);
                r.fuentes = leido.fuentes || [];
                return r;
            }
        } catch (e) {
            // cae al extractivo
        }
    }
    return responderExtractivo(pregunta, contexto);
}

/**
 * Envía la consulta al proveedor elegido. Devuelve un objeto homogéneo.
 *
 * Mientras el proveedor piensa, el aviso «Consultando…» del chat se actualiza
 * cada segundo: los modelos con modo «pensar» (GLM 4.5/4.6, flash, etc.) pueden
 * tardar minutos y sin esto parecía colgado.
 */
export async function chat(pregunta, contexto) {
    const latido = iniciarLatido();
    try {
        return await chatAlProveedor(pregunta, contexto);
    } finally {
        if (latido !== null) clearInterval(latido);
    }
}

/** Busca el aviso «Consultando…» más reciente y lo hace avanzar cada segundo. */
function iniciarLatido() {
    try {
        if (typeof document === 'undefined' || !document.querySelectorAll) return null;
        const nodos = document.querySelectorAll('#chat-output .msg.system');
        let nodo = null;
        for (let i = nodos.length - 1; i >= 0; i--) {
            if (/^Consultando/.test(nodos[i].textContent || '')) {
                nodo = nodos[i];
                break;
            }
        }
        if (!nodo) return null;
        const t0 = Date.now();
        const reloj = setInterval(() => {
            // Si el aviso salió del DOM (chat limpiado), se apaga solo: no deja
            // temporizadores vivos aunque el finally no llegue a ejecutarse.
            if (!nodo.isConnected) { clearInterval(reloj); return; }
            const s = Math.round((Date.now() - t0) / 1000);
            nodo.textContent = 'Consultando… ' + s + ' s (con un modelo que «piensa» puede tardar hasta 3 min)';
        }, 1000);
        return reloj;
    } catch (e) {
        return null;
    }
}

/** Cuerpo real de la consulta (sin el contador de tiempo). */
async function chatAlProveedor(pregunta, contexto) {
    const id = localStorage.getItem('AI_PROVIDER') || 'local';
    if (!id || id === 'local') return chatPorDefecto(pregunta, contexto);

    const p = proveedor(id);
    const modelo = modeloActual(id);
    const clave = claveDe(id);
    const baseUrl = baseDe(id);

    const cuerpo = { proveedor: id, modelo, clave, baseUrl, pregunta, contexto: contexto || '' };

    // Si el proveedor exige el servidor local y no hay ninguno, se avisa antes
    // de intentar una llamada directa que el navegador va a bloquear.
    const necesitaServidor = id === 'zai' || id === 'custom' || id === 'openrouter' || id === 'deepseek';
    if (necesitaServidor && (await baseServidor()) === null) {
        throw new Error(sinServidorMsg(p ? p.nombre : id));
    }

    try {
        const r = await fetch(await api('/api/llm/chat'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cuerpo)
        });
        const tipo = r.headers.get('content-type') || '';
        if (tipo.includes('json')) {
            const d = await r.json();
            if (!r.ok || d.error) throw new Error(d.error || ('HTTP ' + r.status));
            return {
                motor: (p ? p.nombre : id) + ' · ' + (d.modelo || modelo),
                proveedor: id,
                modelo: d.modelo || modelo,
                texto: d.texto,
                fuentes: [],
                aviso: ''
            };
        }
        // Sin JSON: la app no está siendo servida por el servidor local.
    } catch (e) {
        if (!(e instanceof TypeError)) throw new Error(e.message);
    }

    return chatDirecto(id, p, modelo, clave, baseUrl, pregunta, contexto);
}

/** Reserva sin servidor: sólo los proveedores que permiten CORS desde el navegador. */
async function chatDirecto(id, p, modelo, clave, baseUrl, pregunta, contexto) {
    const texto = SISTEMA + (contexto ? '\n\nTexto legal aportado por el usuario:\n' + contexto : '') + '\n\nConsulta: ' + pregunta;

    if (id === 'gemini') {
        if (!clave) throw new Error('Falta la API Key de Gemini. Abre «Proveedores y API Key» y pégala.');
        const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo || 'gemini-2.5-flash') + ':generateContent?key=' + encodeURIComponent(clave);
        let res;
        try {
            res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: texto }] }] }) });
        } catch (e) {
            throw new Error('No se pudo conectar con Gemini (red/CORS): ' + e.message);
        }
        const data = await res.json().catch(() => ({}));
        if (data.error) throw new Error(data.error.message || 'Error de Gemini');
        const t = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
        return { motor: 'Google Gemini · ' + (modelo || 'gemini-2.5-flash'), proveedor: id, modelo, texto: t || 'Sin respuesta.', fuentes: [] };
    }

    if (id === 'ollama') {
        const base = (baseUrl || (p && p.base) || 'http://localhost:11434').replace(/\/+$/, '');
        let res;
        try {
            res = await fetch(base + '/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ model: modelo || 'qwen2.5', messages: [{ role: 'system', content: SISTEMA }, { role: 'user', content: contexto ? 'Texto legal:\n' + contexto + '\n\n' + pregunta : pregunta }], stream: false })
            });
        } catch (e) {
            throw new Error('No se pudo conectar con Ollama en ' + base + ': ' + e.message);
        }
        const data = await res.json().catch(() => ({}));
        if (data.error) throw new Error(typeof data.error === 'string' ? data.error : 'Error de Ollama');
        const t = (data.message && data.message.content) || data.response;
        return { motor: 'Ollama · ' + (modelo || 'qwen2.5'), proveedor: id, modelo, texto: t || 'Sin respuesta de Ollama.', fuentes: [] };
    }

    if (id === 'anthropic' && clave) {
        try {
            const res = await fetch((baseUrl || p.base) + '/messages', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
                body: JSON.stringify({ model: modelo, max_tokens: 2048, system: SISTEMA, messages: [{ role: 'user', content: contexto ? 'Texto legal:\n' + contexto + '\n\n' + pregunta : pregunta }] })
            });
            const data = await res.json().catch(() => ({}));
            if (data.error) throw new Error(data.error.message || 'Error de Anthropic');
            const t = (data.content || []).map((b) => b.text || '').join('');
            return { motor: 'Anthropic · ' + modelo, proveedor: id, modelo, texto: t || 'Sin respuesta.', fuentes: [] };
        } catch (e) {
            throw new Error(e.message + ' — Abre la app con «npm start» o el .exe para que la petición la haga el servidor local.');
        }
    }

    if (id === 'custom' || id === 'zai' || id === 'openrouter' || id === 'deepseek') {
        throw new Error(sinServidorMsg(id === 'zai' ? 'Z.ai' : (p ? p.nombre : 'Este proveedor')));
    }

    throw new Error(sinServidorMsg(p ? p.nombre : 'Este proveedor'));
}

/** Prueba corta de conexión: sirve para saber si la clave y el modelo responden. */
export async function probarConexion() {
    const id = localStorage.getItem('AI_PROVIDER') || 'local';
    if (id === 'local') {
        const info = await modeloLocalDisponible();
        return info
            ? 'Motor local listo: ' + info.modelo + ' en ' + info.url
            : 'Motor local en modo extractivo (índice IMPO). Funciona sin claves.';
    }
    const p = proveedor(id);
    const r = await chat('Responde únicamente: OK', '');
    const t = String(r && r.texto ? r.texto : r).trim().slice(0, 120);
    return 'Conexión correcta con ' + (p ? p.nombre : id) + ': «' + t + '»';
}

export { NOMBRE_MOTOR };
