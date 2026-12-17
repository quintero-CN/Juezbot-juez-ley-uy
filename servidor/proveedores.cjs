// proveedores.cjs — Catálogo único de proveedores de IA y adaptadores de llamada.
//
// LO QUE ESTABA ROTO (Z.ai en «Custom»)
// 1. El panel «custom» pedía escribir «URL|CLAVE» en un solo campo. Si la URL
//    no llevaba «/chat/completions» o la barra vertical faltaba, la petición se
//    armaba mal y el modelo caía en «openai/gpt-4o-mini», que Z.ai no conoce.
// 2. La llamada salía desde el NAVEGADOR. api.z.ai no devuelve cabeceras CORS,
//    así que el navegador bloquea la respuesta aunque la clave sea válida: se
//    veía «Failed to fetch» y parecía que la clave no servía.
// 3. Z.ai usa su propio endpoint (/api/paas/v4/chat/completions) y su propia
//    familia de modelos (glm-4.6, glm-4.5, …).
//
// AHORA: el catálogo vive aquí, el servidor local hace la petición (sin CORS) y
// el navegador sólo manda proveedor + modelo + clave. Un único botón en la
// interfaz lista TODOS los proveedores con una sola ranura de API Key.

const { pedirJson, mensajeDeError, tiempoMaxLlm } = require('./http.cjs');

/** Añade contexto útil cuando el proveedor se queda callado demasiado tiempo. */
function explicarEspera(e, p, modelo) {
    const m = String((e && e.message) || 'Error de red');
    if (/no respondi[óo]/i.test(m)) {
        return new Error(
            m + ' con ' + p.nombre + ' (' + modelo + '). ' +
            'Los modelos con modo «pensar» tardan más: probá un modelo rápido ' +
            '(flash, lite o mini), reducí el contexto o subí el límite con LLM_TIMEOUT_MS=300000.'
        );
    }
    return new Error(m + ' (proveedor ' + p.nombre + ', modelo ' + modelo + ')');
}

const PROVEEDORES = [
    {
        id: 'local',
        nombre: 'Motor local (sin clave)',
        grupo: 'Local',
        estilo: 'local',
        base: '',
        requiereClave: false,
        modelos: [],
        modeloDefecto: '',
        nota: 'Responde con el índice IMPO y, si hay Ollama encendido, con tu modelo local. Gratis y sin configuración.'
    },
    {
        id: 'gemini',
        nombre: 'Google Gemini',
        grupo: 'Grandes nubes',
        estilo: 'gemini',
        base: 'https://generativelanguage.googleapis.com/v1beta',
        requiereClave: true,
        modelos: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'],
        modeloDefecto: 'gemini-2.5-flash',
        claveUrl: 'https://aistudio.google.com/apikey',
        nota: 'Clave de Google AI Studio (empieza por AIza). Plan gratuito: gemini-2.5-flash, gemini-2.5-flash-lite, gemini-2.0-flash y gemini-2.0-flash-lite. «Actualizar modelos» trae la lista real de tu clave.'
    },
    {
        id: 'openai',
        nombre: 'OpenAI',
        grupo: 'Grandes nubes',
        estilo: 'openai',
        base: 'https://api.openai.com/v1',
        requiereClave: true,
        modelos: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'o4-mini'],
        modeloDefecto: 'gpt-4.1-mini',
        claveUrl: 'https://platform.openai.com/api-keys',
        nota: 'Clave sk-… de la plataforma de OpenAI.'
    },
    {
        id: 'anthropic',
        nombre: 'Anthropic Claude',
        grupo: 'Grandes nubes',
        estilo: 'anthropic',
        base: 'https://api.anthropic.com/v1',
        requiereClave: true,
        modelos: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
        modeloDefecto: 'claude-sonnet-4-5',
        claveUrl: 'https://console.anthropic.com/settings/keys',
        nota: 'Clave sk-ant-…. Antes fallaba en el navegador por CORS; ahora la petición la hace el servidor local.'
    },
    {
        id: 'zai',
        nombre: 'Z.ai (GLM)',
        grupo: 'Grandes nubes',
        estilo: 'openai',
        base: 'https://api.z.ai/api/paas/v4',
        requiereClave: true,
        modelos: ['glm-4.6', 'glm-4.5-flash', 'glm-4.5', 'glm-4.5-air', 'glm-4.5-x', 'glm-4-plus', 'glm-4-flash'],
        modeloDefecto: 'glm-4.6',
        claveUrl: 'https://z.ai/manage-apikey/apikey-list',
        nota: 'Clave de z.ai. glm-4.5-flash es la opción gratuita. Plan Coding: usa la URL base https://api.z.ai/api/coding/paas/v4. Cuenta de China: https://open.bigmodel.cn/api/paas/v4.'
    },
    {
        id: 'deepseek',
        nombre: 'DeepSeek',
        grupo: 'Grandes nubes',
        estilo: 'openai',
        base: 'https://api.deepseek.com/v1',
        requiereClave: true,
        modelos: ['deepseek-chat', 'deepseek-reasoner'],
        modeloDefecto: 'deepseek-chat',
        claveUrl: 'https://platform.deepseek.com/api_keys',
        nota: 'Clave sk-… de DeepSeek.'
    },
    {
        id: 'xai',
        nombre: 'xAI (Grok)',
        grupo: 'Grandes nubes',
        estilo: 'openai',
        base: 'https://api.x.ai/v1',
        requiereClave: true,
        modelos: ['grok-4', 'grok-3', 'grok-3-mini'],
        modeloDefecto: 'grok-3-mini',
        claveUrl: 'https://console.x.ai',
        nota: 'Clave xai-… de la consola de xAI.'
    },
    {
        id: 'groq',
        nombre: 'Groq (rápido)',
        grupo: 'Rápidos y agregadores',
        estilo: 'openai',
        base: 'https://api.groq.com/openai/v1',
        requiereClave: true,
        modelos: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'qwen/qwen3-32b'],
        modeloDefecto: 'llama-3.3-70b-versatile',
        claveUrl: 'https://console.groq.com/keys',
        nota: 'Clave gsk_… . Respuestas muy rápidas y plan gratuito amplio.'
    },
    {
        id: 'mistral',
        nombre: 'Mistral AI',
        grupo: 'Rápidos y agregadores',
        estilo: 'openai',
        base: 'https://api.mistral.ai/v1',
        requiereClave: true,
        modelos: ['mistral-large-latest', 'mistral-small-latest', 'open-mistral-nemo'],
        modeloDefecto: 'mistral-large-latest',
        claveUrl: 'https://console.mistral.ai/api-keys',
        nota: 'Clave de la consola de Mistral.'
    },
    {
        id: 'openrouter',
        nombre: 'OpenRouter (multi-modelo)',
        grupo: 'Rápidos y agregadores',
        estilo: 'openai',
        base: 'https://openrouter.ai/api/v1',
        requiereClave: true,
        modelos: ['openai/gpt-4.1-mini', 'anthropic/claude-sonnet-4.5', 'google/gemini-2.5-flash', 'z-ai/glm-4.6', 'z-ai/glm-4.5', 'z-ai/glm-4.5-air:free'],
        modeloDefecto: 'openai/gpt-4.1-mini',
        claveUrl: 'https://openrouter.ai/keys',
        nota: 'Una sola clave sk-or-… para cientos de modelos, incluido GLM de Z.ai.'
    },
    {
        id: 'together',
        nombre: 'Together AI',
        grupo: 'Rápidos y agregadores',
        estilo: 'openai',
        base: 'https://api.together.xyz/v1',
        requiereClave: true,
        modelos: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'Qwen/Qwen2.5-72B-Instruct-Turbo'],
        modeloDefecto: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        claveUrl: 'https://api.together.xyz/settings/api-keys',
        nota: 'Modelos abiertos alojados. Clave de Together.'
    },
    {
        id: 'fireworks',
        nombre: 'Fireworks AI',
        grupo: 'Rápidos y agregadores',
        estilo: 'openai',
        base: 'https://api.fireworks.ai/inference/v1',
        requiereClave: true,
        modelos: ['accounts/fireworks/models/llama-v3p3-70b-instruct'],
        modeloDefecto: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
        claveUrl: 'https://fireworks.ai/account/api-keys',
        nota: 'Clave de Fireworks. El nombre del modelo lleva la ruta accounts/…'
    },
    {
        id: 'perplexity',
        nombre: 'Perplexity (con búsqueda web)',
        grupo: 'Rápidos y agregadores',
        estilo: 'openai',
        base: 'https://api.perplexity.ai',
        requiereClave: true,
        modelos: ['sonar-pro', 'sonar', 'sonar-reasoning'],
        modeloDefecto: 'sonar',
        claveUrl: 'https://www.perplexity.ai/settings/api',
        nota: 'Responde citando fuentes de la web. Útil para jurisprudencia reciente.'
    },
    {
        id: 'ollama',
        nombre: 'Ollama (local)',
        grupo: 'Local',
        estilo: 'ollama',
        base: 'http://localhost:11434',
        requiereClave: false,
        modelos: ['qwen2.5', 'llama3.1', 'mistral', 'gemma2'],
        modeloDefecto: 'qwen2.5',
        nota: 'Modelos instalados en tu equipo. No hace falta clave: sólo tener Ollama encendido.'
    },
    {
        id: 'custom',
        nombre: 'Otro endpoint (OpenAI compatible)',
        grupo: 'Avanzado',
        estilo: 'openai',
        base: '',
        requiereClave: true,
        modelos: [],
        modeloDefecto: '',
        nota: 'Cualquier servidor compatible con OpenAI (LM Studio, vLLM, proxy corporativo). Escribe la URL base completa, p. ej. https://mi-servidor/v1.'
    }
];

function porId(id) {
    return PROVEEDORES.find((p) => p.id === id) || null;
}

/** Catálogo público para la interfaz (sin secretos: aquí no hay ninguno). */
function catalogo() {
    return PROVEEDORES.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        grupo: p.grupo,
        estilo: p.estilo,
        base: p.base,
        requiereClave: p.requiereClave,
        modelos: p.modelos,
        modeloDefecto: p.modeloDefecto,
        claveUrl: p.claveUrl || '',
        nota: p.nota || ''
    }));
}

function recortarBase(base) {
    return String(base || '').trim().replace(/\/+$/, '');
}

function urlChat(p, baseUrl) {
    const base = recortarBase(baseUrl || p.base);
    if (!base) throw new Error('Falta la URL base del endpoint.');
    if (/\/chat\/completions$/i.test(base) || /\/messages$/i.test(base) || /\/chat$/i.test(base)) return base;
    if (p.estilo === 'anthropic') return base + '/messages';
    if (p.estilo === 'gemini') return base + '/models/' + '{modelo}' + ':generateContent';
    if (p.estilo === 'ollama') return base + '/api/chat';
    return base + '/chat/completions';
}

const SISTEMA =
    'Eres un asistente jurídico especializado en derecho uruguayo. Responde con precisión, citando ' +
    'normativa cuando corresponda, y aclara cuando no estés seguro. Si no conoces una norma vigente, ' +
    'dilo en vez de inventarla. Usa el texto legal aportado cuando exista y no cites artículos que no aparezcan.';

function mensajesDe(pregunta, contexto) {
    const usuario = contexto && String(contexto).trim()
        ? 'Texto legal aportado:\n' + String(contexto).trim() + '\n\nConsulta: ' + pregunta
        : pregunta;
    return [
        { role: 'system', content: SISTEMA },
        { role: 'user', content: usuario }
    ];
}

function textoDeRespuesta(estilo, data) {
    if (!data) return '';
    if (estilo === 'gemini') {
        const c = data.candidates && data.candidates[0];
        if (!c) return '';
        const partes = (c.content && c.content.parts) || [];
        return partes.map((p) => p.text || '').join('').trim();
    }
    if (estilo === 'anthropic') {
        const bloques = Array.isArray(data.content) ? data.content : [];
        return bloques.filter((b) => b.type === 'text' || b.text).map((b) => b.text || '').join('').trim();
    }
    if (estilo === 'ollama') {
        if (data.message && data.message.content) return String(data.message.content).trim();
        if (data.response) return String(data.response).trim();
        return '';
    }
    const c = data.choices && data.choices[0];
    if (!c) return '';
    const m = c.message || {};
    if (Array.isArray(m.content)) return m.content.map((x) => x.text || '').join('').trim();
    return String(m.content || c.text || '').trim();
}

/**
 * Envía la consulta al proveedor elegido desde el servidor local.
 * @param {{proveedor:string, modelo?:string, clave?:string, baseUrl?:string, pregunta:string, contexto?:string, maxTokens?:number}} o
 */
async function consultar(o) {
    const p = porId(o.proveedor);
    if (!p) throw new Error('Proveedor desconocido: ' + o.proveedor);
    if (p.estilo === 'local') throw new Error('El motor local no se llama por HTTP: se resuelve en el navegador.');

    const modelo = String(o.modelo || p.modeloDefecto || '').trim();
    const clave = String(o.clave || '').trim();
    const baseUrl = recortarBase(o.baseUrl || p.base);

    if (!baseUrl) throw new Error('Falta la URL base del endpoint (p. ej. https://api.z.ai/api/paas/v4).');
    if (p.requiereClave && !clave) throw new Error('Falta la API Key de ' + p.nombre + '.');
    if (!modelo) throw new Error('Falta el modelo. Pulsa «Actualizar modelos» o escríbelo.');

    const maxTokens = Math.min(Number(o.maxTokens) || 2048, 8000);
    let url = urlChat(p, baseUrl);
    let cabeceras = {};
    let cuerpo = null;

    if (p.estilo === 'gemini') {
        url = url.replace('{modelo}', encodeURIComponent(modelo));
        const sep = url.includes('?') ? '&' : '?';
        const destino = url + sep + 'key=' + encodeURIComponent(clave);
        cuerpo = {
            systemInstruction: { parts: [{ text: SISTEMA }] },
            contents: [{ role: 'user', parts: [{ text: o.contexto && o.contexto.trim() ? 'Texto legal aportado:\n' + o.contexto + '\n\nConsulta: ' + o.pregunta : o.pregunta }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens }
        };
        let r;
        try {
            r = await pedirJson(destino, { metodo: 'POST', cuerpo, tiempoMax: tiempoMaxLlm() });
        } catch (e) {
            throw explicarEspera(e, p, modelo);
        }
        if (!r.ok || (r.data && r.data.error)) throw new Error(mensajeDeError(r));
        const texto = textoDeRespuesta('gemini', r.data);
        return { texto: texto || 'El modelo no devolvió texto.', proveedor: p.id, modelo, uso: r.data && r.data.usageMetadata };
    }

    if (p.estilo === 'anthropic') {
        cabeceras = {
            'x-api-key': clave,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
        };
        cuerpo = {
            model: modelo,
            max_tokens: maxTokens,
            temperature: 0.2,
            system: SISTEMA,
            messages: [{ role: 'user', content: mensajesDe(o.pregunta, o.contexto)[1].content }]
        };
        let r;
        try {
            r = await pedirJson(url, { metodo: 'POST', cabeceras, cuerpo, tiempoMax: tiempoMaxLlm() });
        } catch (e) {
            throw explicarEspera(e, p, modelo);
        }
        if (!r.ok || (r.data && r.data.error)) throw new Error(mensajeDeError(r));
        const texto = textoDeRespuesta('anthropic', r.data);
        return { texto: texto || 'El modelo no devolvió texto.', proveedor: p.id, modelo, uso: r.data && r.data.usage };
    }

    if (p.estilo === 'ollama') {
        cuerpo = {
            model: modelo,
            messages: mensajesDe(o.pregunta, o.contexto),
            stream: false,
            options: { temperature: 0.2, num_predict: maxTokens }
        };
        const r = await pedirJson(url, { metodo: 'POST', cuerpo, tiempoMax: 240000 });
        if (!r.ok || (r.data && r.data.error)) throw new Error(mensajeDeError(r));
        const texto = textoDeRespuesta('ollama', r.data);
        return { texto: texto || 'El modelo no devolvió texto.', proveedor: p.id, modelo };
    }

    // Estilo OpenAI: OpenAI, Z.ai, DeepSeek, Groq, Mistral, OpenRouter, xAI,
    // Together, Fireworks, Perplexity y cualquier endpoint compatible.
    cabeceras = { Authorization: 'Bearer ' + clave };
    if (p.id === 'openrouter') {
        cabeceras['HTTP-Referer'] = 'http://127.0.0.1';
        cabeceras['X-Title'] = 'Tribunal Virtual Uruguay';
    }
    const cuerpoBase = {
        model: modelo,
        messages: mensajesDe(o.pregunta, o.contexto),
        temperature: 0.2,
        max_tokens: maxTokens,
        stream: false
    };

    // Variantes a probar, de la más rápida a la más conservadora.
    const variantes = [];
    if (p.id === 'zai' && /^glm-(4\.[56]|4-plus)/i.test(modelo)) {
        // GLM 4.5/4.6 «piensan» antes de contestar y pueden pasar del tiempo
        // límite. Con thinking apagado responden en segundos.
        variantes.push(Object.assign({}, cuerpoBase, { thinking: { type: 'disabled' } }));
    }
    variantes.push(cuerpoBase);

    let r = null;
    for (const variante of variantes) {
        try {
            r = await pedirJson(url, { metodo: 'POST', cabeceras, cuerpo: variante, tiempoMax: tiempoMaxLlm() });
        } catch (e) {
            throw explicarEspera(e, p, modelo);
        }
        if (r.ok && !(r.data && r.data.error)) break;

        // Endpoints viejos que rechazan max_tokens o el campo thinking.
        if (r.status === 400 && /max_tokens|thinking|unknown field|unsupported|not supported/i.test(r.texto || '')) {
            const limpio = Object.assign({}, variante);
            delete limpio.max_tokens;
            delete limpio.thinking;
            try {
                r = await pedirJson(url, { metodo: 'POST', cabeceras, cuerpo: limpio, tiempoMax: tiempoMaxLlm() });
            } catch (e) {
                throw explicarEspera(e, p, modelo);
            }
            if (r.ok && !(r.data && r.data.error)) break;
        }
    }

    if (!r || !r.ok || (r.data && r.data.error)) {
        const detalle = mensajeDeError(r);
        throw new Error(detalle + ' (proveedor ' + p.nombre + ', URL ' + url + ', modelo ' + modelo + ')');
    }

    const texto = textoDeRespuesta('openai', r.data);
    return {
        texto: texto || 'El modelo no devolvió texto.',
        proveedor: p.id,
        modelo,
        uso: r.data && r.data.usage
    };
}

/** Lista los modelos reales del proveedor. Si no hay endpoint, devuelve [] . */
async function listarModelos(o) {
    const p = porId(o.proveedor);
    if (!p || p.estilo === 'local') return { modelos: [], nota: 'El motor local no expone lista.' };

    const clave = String(o.clave || '').trim();
    const base = recortarBase(o.baseUrl || p.base);
    if (!base) return { modelos: [], nota: 'Falta la URL base.' };
    if (p.requiereClave && !clave) throw new Error('Falta la API Key para listar los modelos de ' + p.nombre + '.');

    try {
        if (p.estilo === 'gemini') {
            // La lista de Google viene paginada: se recorren TODAS las páginas
            // (antes se cortaba en una sola y por eso aparecían pocos modelos).
            const todos = [];
            let token = '';
            for (let pagina = 0; pagina < 10; pagina++) {
                const urlPag =
                    base + '/models?key=' + encodeURIComponent(clave) + '&pageSize=1000' +
                    (token ? '&pageToken=' + encodeURIComponent(token) : '');
                const r = await pedirJson(urlPag);
                if (!r.ok) throw new Error(mensajeDeError(r));
                const lote = (r.data && r.data.models) || [];
                todos.push(...lote);
                token = (r.data && r.data.nextPageToken) || '';
                if (!token) break;
            }
            // Sólo los que pueden conversar (generateContent) y de texto.
            const vistos = new Set();
            const modelos = todos
                .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
                .map((m) => String(m.name || '').replace(/^models\//, ''))
                .filter((n) => n && !/embedding|aqa|imagen|veo|learnlm/i.test(n))
                .filter((n) => (vistos.has(n) ? false : (vistos.add(n), true)));
            // Orden: primero los de cuota gratuita (flash / lite), después el resto.
            const esGratis = (n) => /flash|lite/i.test(n);
            modelos.sort((a, b) => {
                const fa = esGratis(a) ? 0 : 1;
                const fb = esGratis(b) ? 0 : 1;
                return fa !== fb ? fa - fb : a.localeCompare(b);
            });
            return { modelos };
        }

        if (p.estilo === 'ollama') {
            const r = await pedirJson(base + '/api/tags', { tiempoMax: 8000 });
            if (!r.ok) throw new Error(mensajeDeError(r));
            return { modelos: (r.data.models || []).map((m) => m.name).filter(Boolean).sort() };
        }

        if (p.estilo === 'anthropic') {
            const r = await pedirJson(base + '/models?limit=200', {
                cabeceras: { 'x-api-key': clave, 'anthropic-version': '2023-06-01' }
            });
            if (!r.ok) throw new Error(mensajeDeError(r));
            return { modelos: (r.data.data || []).map((m) => m.id).filter(Boolean) };
        }

        const r = await pedirJson(base + '/models', { cabeceras: { Authorization: 'Bearer ' + clave } });
        if (!r.ok) throw new Error(mensajeDeError(r));
        const crudos = Array.isArray(r.data) ? r.data : (r.data.data || r.data.models || []);
        const modelos = crudos
            .map((m) => (typeof m === 'string' ? m : m.id || m.name || m.model))
            .filter(Boolean);
        return { modelos };
    } catch (e) {
        return { modelos: [], nota: 'El proveedor no publica lista de modelos (' + e.message + '). Se usa la lista de respaldo.' };
    }
}

module.exports = { PROVEEDORES, catalogo, porId, consultar, listarModelos, SISTEMA };
