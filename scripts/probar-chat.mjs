// probar-chat.mjs — pruebas del arreglo del chat y del tiempo de espera.
//
// Cubre tres cosas que se rompieron en la app:
//   1. La conversación quedaba en 4 renglones con scroll: la página estaba
//      clavada a 100vh con overflow:hidden y #chat-output terminaba en ~120px.
//   2. El proveedor cortaba a los 60 s («El proveedor no respondió en 60 s»).
//   3. Z.ai (GLM 4.5/4.6) «piensa» antes de contestar y se pasaba del límite.
//
// Ejecuta:  node scripts/probar-chat.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '..');
const require = createRequire(import.meta.url);
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');

const resultados = [];
const ok = (nombre, cond, detalle) => {
    resultados.push({ nombre, bien: !!cond });
    console.log((cond ? 'OK   ' : 'FALLA') + ' ' + nombre + (detalle ? ' — ' + String(detalle).slice(0, 200) : ''));
};

/** Devuelve el cuerpo (entre llaves) de la primera regla cuyo selector coincida. */
function bloque(css, selectorRegex) {
    const m = css.match(selectorRegex);
    if (!m) return '';
    const desde = css.indexOf('{', m.index);
    const hasta = css.indexOf('}', desde);
    return desde < 0 || hasta < 0 ? '' : css.slice(desde + 1, hasta);
}

/**
 * Regla cuya lista de selectores es EXACTAMENTE `body` (no «html, body»).
 * Evita confundirla con la regla compartida del arranque del archivo.
 */
function bloqueBody(css) {
    const re = /body\s*\{/g;
    let m;
    while ((m = re.exec(css)) !== null) {
        const antes = css.slice(0, m.index).replace(/\s+$/, '');
        if (antes.endsWith(',')) continue;          // es «html, body»
        const desde = css.indexOf('{', m.index);
        const hasta = css.indexOf('}', desde);
        return css.slice(desde + 1, hasta);
    }
    return '';
}

function probarCss() {
    const css = leer('styles.css');

    const htmlBody = bloque(css, /html\s*,\s*body\s*\{/);
    ok('c1 · html/body ya no fijan overflow:hidden', htmlBody && !/overflow\s*:\s*hidden/.test(htmlBody),
        htmlBody.replace(/\s+/g, ' ').trim().slice(0, 120));
    ok('c1 · html/body usan min-height en vez de height:100%',
        /min-height\s*:\s*100%/.test(htmlBody) && !/(^|[^-])height\s*:\s*100%/.test(htmlBody));

    const body = bloqueBody(css);
    ok('c1 · body usa min-height:100vh (no height:100vh fijo)',
        /min-height\s*:\s*100d?vh/.test(body) && !/[^-]height\s*:\s*100d?vh/.test(body));

    const main = bloque(css, /\nmain\s*\{/);
    ok('c1 · main en flujo natural (sin overflow:hidden)', /display\s*:\s*block/.test(main) && !/overflow\s*:\s*hidden/.test(main));

    const chat = bloque(css, /\n#chat-output\s*\{/);
    const alto = chat.match(/height\s*:\s*clamp\(\s*(\d+)px/);
    ok('c1 · #chat-output tiene altura generosa con clamp()', !!alto && Number(alto[1]) >= 300, alto ? alto[0] : 'sin clamp');
    const min = chat.match(/min-height\s*:\s*(\d+)px/);
    ok('c1 · #chat-output min-height >= 300px', !!min && Number(min[1]) >= 300, min ? min[0] : 'sin min-height');
    ok('c1 · #chat-output conserva su scroll interno', /overflow-y\s*:\s*auto/.test(chat));
    ok('c1 · #chat-output ya no es flex:1 (no se comprime)', !/flex\s*:\s*1/.test(chat));

    // Ninguna media query puede volver a dejar la conversación en 0/80px.
    const empequeñecen = [...css.matchAll(/#chat-output\s*\{[^}]*min-height\s*:\s*(\d+)px/g)]
        .map((m) => Number(m[1]))
        .filter((n) => n < 250);
    ok('c1 · ninguna regla deja #chat-output por debajo de 250px', empequeñecen.length === 0,
        empequeñecen.length ? 'valores: ' + empequeñecen.join(', ') : 'revisadas todas las reglas');
}

/** Servidor tonto: nunca contesta (para provocar el vencimiento del plazo). */
function servidorMudo() {
    const srv = http.createServer(() => { /* se queda callado a propósito */ });
    return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve(srv)));
}

/** Servidor que registra los cuerpos recibidos y responde según la función dada. */
function servidorEspia(responder) {
    const cuerpos = [];
    const srv = http.createServer((req, res) => {
        let bruto = '';
        req.on('data', (c) => (bruto += c));
        req.on('end', () => {
            let cuerpo = null;
            try { cuerpo = JSON.parse(bruto); } catch (e) { cuerpo = bruto; }
            cuerpos.push(cuerpo);
            const r = responder(cuerpo, cuerpos.length);
            res.writeHead(r.status || 200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(r.data));
        });
    });
    return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve({ srv, cuerpos })));
}

async function probarTiempos() {
    const httpMod = require('../servidor/http.cjs');
    const proveedores = require('../servidor/proveedores.cjs');

    const sinEnv = httpMod.tiempoMaxLlm();
    ok('c2 · el plazo por defecto pasó de 60 s a 180 s', sinEnv === 180000, sinEnv + ' ms');

    process.env.LLM_TIMEOUT_MS = '1200';
    ok('c2 · LLM_TIMEOUT_MS se respeta', httpMod.tiempoMaxLlm() === 1200, httpMod.tiempoMaxLlm() + ' ms');

    // 1) Proveedor que no contesta: debe vencer y decir el modelo y el proveedor.
    const mudo = await servidorMudo();
    const puerto = mudo.address().port;
    let error = null;
    const t0 = Date.now();
    try {
        await proveedores.consultar({
            proveedor: 'custom',
            modelo: 'modelo-lento',
            clave: 'clave-de-prueba',
            baseUrl: 'http://127.0.0.1:' + puerto + '/v1',
            pregunta: 'hola'
        });
    } catch (e) {
        error = e;
    }
    const ms = Date.now() - t0;
    mudo.close();
    ok('c2 · un proveedor mudo vence por plazo (no cuelga)', !!error && /no respondi[óo]/i.test(error.message),
        error ? error.message.slice(0, 150) : 'no lanzó error');
    ok('c2 · el error nombra al proveedor', !!error && /Otro endpoint/.test(error.message));
    ok('c2 · el error nombra el modelo', !!error && /modelo-lento/.test(error.message));
    ok('c2 · el error sugiere un modelo más rápido', !!error && /flash|lite|mini/i.test(error.message));
    ok('c2 · vence cerca del plazo configurado (1200 ms)', ms >= 900 && ms < 5000, ms + ' ms');

    // 2) Z.ai: el primer intento va con «thinking» apagado (GLM 4.5/4.6).
    const espia = await servidorEspia(() => ({
        status: 200,
        data: { choices: [{ message: { content: 'respuesta glm flash' } }] }
    }));
    const p2 = espia.srv.address().port;
    const r2 = await proveedores.consultar({
        proveedor: 'zai',
        modelo: 'glm-4.5-flash',
        clave: 'clave-de-prueba',
        baseUrl: 'http://127.0.0.1:' + p2 + '/api/paas/v4',
        pregunta: '¿qué es el hurto?'
    });
    espia.srv.close();
    ok('c2 · Z.ai acepta glm-4.5-flash', r2.texto === 'respuesta glm flash', r2.texto);
    ok('c2 · Z.ai pide thinking desactivado para GLM 4.5/4.6',
        !!espia.cuerpos[0] && espia.cuerpos[0].thinking && espia.cuerpos[0].thinking.type === 'disabled',
        JSON.stringify(espia.cuerpos[0] && espia.cuerpos[0].thinking));
    ok('c2 · solo mandó un intento (el primero funcionó)', espia.cuerpos.length === 1, espia.cuerpos.length + ' intentos');

    // 3) Endpoint que rechaza el campo thinking: debe reintentar sin él y responder.
    const espia2 = await servidorEspia((cuerpo) => {
        if (cuerpo && cuerpo.thinking) {
            return { status: 400, data: { error: { message: 'unknown field: thinking not supported' } } };
        }
        return { status: 200, data: { choices: [{ message: { content: 'respuesta sin thinking' } }] } };
    });
    const p3 = espia2.srv.address().port;
    const r3 = await proveedores.consultar({
        proveedor: 'zai',
        modelo: 'glm-4.6',
        clave: 'clave-de-prueba',
        baseUrl: 'http://127.0.0.1:' + p3 + '/api/paas/v4',
        pregunta: 'hola'
    });
    espia2.srv.close();
    ok('c2 · si el endpoint rechaza thinking, reintenta sin él', r3.texto === 'respuesta sin thinking', r3.texto);
    ok('c2 · el reintento va limpio (sin thinking ni max_tokens)',
        espia2.cuerpos.length >= 2 && espia2.cuerpos[1] && !('thinking' in espia2.cuerpos[1]) && !('max_tokens' in espia2.cuerpos[1]),
        JSON.stringify(Object.keys(espia2.cuerpos[1] || {})));

    delete process.env.LLM_TIMEOUT_MS;
}

/** c3 — el aviso «Consultando…» avanza cada segundo y se detiene al responder. */
async function probarLatido() {
    const tienda = new Map();
    globalThis.localStorage = {
        getItem: (k) => (tienda.has(k) ? tienda.get(k) : null),
        setItem: (k, v) => tienda.set(k, String(v)),
        removeItem: (k) => tienda.delete(k)
    };
    globalThis.location = { protocol: 'http:', host: '127.0.0.1:4100' };

    const nodo = { textContent: 'Consultando\u2026', isConnected: true };
    globalThis.document = {
        querySelectorAll: (sel) => (sel === '#chat-output .msg.system' ? [nodo] : [])
    };

    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = async (url) => {
        const u = String(url);
        if (u.includes('/api/salud')) {
            return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ estado: 'ok' }) };
        }
        if (u.includes('/api/llm/chat')) {
            await new Promise((r) => setTimeout(r, 2400));
            return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ texto: 'respuesta del modelo', modelo: 'glm-4.5-flash' }) };
        }
        throw new TypeError('sin red en la prueba');
    };

    try {
        const apiMod = await import(pathToFileURL(path.join(raiz, 'js', 'api.js')).href);
        localStorage.setItem('AI_PROVIDER', 'zai');
        localStorage.setItem('AI_MODEL_zai', 'glm-4.5-flash');
        apiMod.guardarClave('zai', 'clave-de-prueba');

        const enCurso = apiMod.chat('¿qué es el hurto?', '');
        await new Promise((r) => setTimeout(r, 1300));
        const durante = nodo.textContent;
        const r = await enCurso;
        const alCerrar = nodo.textContent;
        await new Promise((r2) => setTimeout(r2, 1300));
        const despues = nodo.textContent;

        ok('c3 · el chat responde con el proveedor', r && r.texto === 'respuesta del modelo', r && r.texto);
        ok('c3 · el aviso avanza en segundos mientras se espera', /Consultando\u2026 1 s/.test(durante), durante);
        ok('c3 · el aviso avisa que puede tardar hasta 3 min', /3 min/.test(durante));
        ok('c3 · el reloj se detiene al responder (y se auto-apaga si el aviso sale del DOM)', alCerrar === despues, JSON.stringify([alCerrar, despues]));
    } finally {
        globalThis.fetch = fetchOriginal;
        delete globalThis.document;
        delete globalThis.location;
        delete globalThis.localStorage;
    }
}

async function main() {
    probarCss();
    await probarTiempos();
    await probarLatido();

    const fallos = resultados.filter((r) => !r.bien).length;
    console.log('\n' + (resultados.length - fallos) + '/' + resultados.length + ' OK' + (fallos ? '  (' + fallos + ' FALLAS)' : ''));
    process.exit(fallos ? 1 : 0);
}

main().catch((e) => {
    console.error('ERROR en la prueba:', e && e.message ? e.message : e);
    process.exit(2);
});
