// probar-cierre.mjs — pruebas de cierre para t1, t6 y t7.
// Ejecuta:  node scripts/probar-cierre.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '..');
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');

const resultados = [];
const ok = (nombre, cond, detalle) => {
    resultados.push({ nombre, bien: !!cond });
    console.log((cond ? 'OK   ' : 'FALLA') + ' ' + nombre + (detalle ? ' — ' + String(detalle).slice(0, 200) : ''));
};

async function main() {
    // ---------------------------------------------------------------- t1
    const html = leer('index.html');
    const app = leer('js/app.js');

    const idsUsados = new Set();
    for (const m of app.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)) idsUsados.add(m[1]);
    const idsHtml = new Set();
    for (const m of html.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)) idsHtml.add(m[1]);
    const faltantes = [...idsUsados].filter((id) => !idsHtml.has(id));
    ok('t1 · todos los ids de app.js existen en index.html', faltantes.length === 0,
        faltantes.length ? 'faltan: ' + faltantes.join(', ') : idsUsados.size + ' ids comprobados');
    ok('t1 · index.html carga app.js como módulo', /<script[^>]*type=["']module["'][^>]*src=["']js\/app\.js["']/.test(html));
    ok('t1 · index.html enlaza styles.css', /<link[^>]*rel=["']stylesheet["'][^>]*href=["']styles\.css["']/.test(html));
    const titulo = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
    ok('t1 · el título lleva v1.2.1', titulo.includes('v1.2.1'), JSON.stringify(titulo));

    // ---------------------------------------------------------------- t6 (servidor arriba)
    const srv = spawn(process.execPath, ['server.js', '--puerto=4100'], { cwd: raiz, stdio: 'ignore' });
    const fetchReal = globalThis.fetch;

    try {
        const t0 = Date.now();
        let arriba = false;
        while (Date.now() - t0 < 60000 && !arriba) {
            await new Promise((r) => setTimeout(r, 250));
            try {
                const r = await fetch('http://127.0.0.1:4100/api/salud');
                if (r.ok) arriba = true;
            } catch (e) { /* todavía no */ }
        }
        ok('servidor de prueba arriba en :4100', arriba);
        if (!arriba) throw new Error('sin servidor');

        const rOpt = await fetch('http://127.0.0.1:4100/api/llm/chat', {
            method: 'OPTIONS',
            headers: {
                Origin: 'http://localhost:3500',
                'Access-Control-Request-Method': 'POST',
                'Access-Control-Request-Headers': 'content-type'
            }
        });
        const m = rOpt.headers.get('access-control-allow-methods');
        const h = rOpt.headers.get('access-control-allow-headers');
        const o = rOpt.headers.get('access-control-allow-origin');
        ok('t6 · OPTIONS /api/llm/chat → 204', rOpt.status === 204, 'status ' + rOpt.status);
        ok('t6 · OPTIONS trae cabeceras CORS', /POST/.test(m || '') && /content-type/i.test(h || '') && o === 'http://localhost:3500',
            'allow-origin=' + o + ' | methods=' + m + ' | headers=' + h);

        // otro origen (previsualizador en :3500) con el servidor REAL arriba
        globalThis.location = { protocol: 'http:', host: 'localhost:3500' };
        const srvMod = await import('../js/servidor.js?v=otro');
        const baseOtro = await srvMod.baseServidor({ forzar: true });
        ok('t6 · baseServidor() desde otro origen = http://127.0.0.1:4100', baseOtro === 'http://127.0.0.1:4100', JSON.stringify(baseOtro));

        // chat con proveedor zai y sin clave: error de clave, no de CORS
        const rc = await fetch('http://127.0.0.1:4100/api/llm/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3500' },
            body: JSON.stringify({ proveedor: 'zai', modelo: 'glm-4.5-flash', clave: '', pregunta: 'hola' })
        });
        const texto = await rc.text();
        ok('t6 · /api/llm/chat con proveedor zai y sin clave da error de clave, no de CORS',
            rc.status === 400 && /API Key/i.test(texto) && !/CORS/i.test(texto), texto.slice(0, 120));

        // ------------------------------------------------------------ servidor caído
        // No depende de que el puerto 4100 esté libre (el usuario o el
        // previsualizador pueden tenerlo arrancado): se simula el servidor
        // apagado haciendo que TODO fetch a /api y a 127.0.0.1 falle.
        srv.kill();
        await new Promise((r) => setTimeout(r, 900));
        globalThis.fetch = async (url) => {
            throw new TypeError('fetch failed (servidor local apagado): ' + String(url));
        };

        const mem = new Map();
        globalThis.localStorage = {
            getItem: (k) => (mem.has(k) ? mem.get(k) : null),
            setItem: (k, v) => mem.set(k, String(v)),
            removeItem: (k) => mem.delete(k)
        };
        mem.set('AI_PROVIDER', 'zai');
        mem.set('AI_KEY_zai', 'clave-de-prueba');
        mem.set('AI_MODEL_zai', 'glm-4.5-flash');

        const api = await import('../js/api.js');
        let mensaje = '';
        try {
            await api.chat('¿Qué es el hurto?', '');
        } catch (e) {
            mensaje = String(e && e.message ? e.message : e);
        }
        ok('t6 · zai sin servidor: el error manda a «npm start» y nombra el puerto 4100',
            /npm start/i.test(mensaje) && /4100/.test(mensaje), mensaje);
        ok('t6 · zai sin servidor: NO vuelve a pedir la API Key',
            !/falta la api ?key/i.test(mensaje) && !/pega tu clave/i.test(mensaje));

        // ------------------------------------------------------------ mismo origen
        globalThis.location = { protocol: 'http:', host: '127.0.0.1:4100' };
        const llamadas = [];
        globalThis.fetch = async (url) => {
            llamadas.push(String(url));
            if (String(url) === '/api/salud') {
                return {
                    ok: true,
                    status: 200,
                    headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? 'application/json' : null) },
                    json: async () => ({ estado: 'ok', fragmentos: 1, leyes: 1 })
                };
            }
            throw new Error('no debía pedir ' + url);
        };
        const srvMismo = await import('../js/servidor.js?v=mismo');
        const baseMismo = await srvMismo.baseServidor({ forzar: true });
        ok('t6 · baseServidor() con la página servida por el propio servidor = "" (rutas relativas)',
            baseMismo === '' && llamadas.includes('/api/salud'), JSON.stringify(baseMismo) + ' llamadas=' + JSON.stringify(llamadas));

        // ------------------------------------------------------------ t7 · Reintentar
        const iReintentar = app.indexOf("reintentar.textContent = '🔄 Reintentar'");
        const trozo = iReintentar >= 0 ? app.slice(iReintentar, iReintentar + 900) : '';
        ok('t7 · el botón Reintentar está en app.js y vuelve a sondear sin recargar',
            iReintentar >= 0 && /olvidarServidor\(\)/.test(trozo) && /baseServidor\(\{\s*forzar:\s*true\s*\}\)/.test(trozo) &&
            /pintarEstadoServidor\(b\)/.test(trozo) && !/location\.reload/.test(app),
            'encontrado=' + (iReintentar >= 0) + ' reload=' + /location\.reload/.test(app));

        globalThis.location = { protocol: 'http:', host: 'localhost:3500' };
        let intentos4100 = 0;
        globalThis.fetch = async (url) => {
            const u = String(url);
            if (u.startsWith('/')) throw new TypeError('ruta relativa sin servidor');
            if (u === 'http://127.0.0.1:4100/api/salud') {
                intentos4100++;
                if (intentos4100 === 1) throw new Error('servidor caído');
                return {
                    ok: true,
                    status: 200,
                    headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? 'application/json' : null) },
                    json: async () => ({ estado: 'ok' })
                };
            }
            throw new Error('puerto cerrado');
        };
        const srvRe = await import('../js/servidor.js?v=reintento');
        const antes = await srvRe.baseServidor({ forzar: true });
        const despues = await srvRe.baseServidor({ forzar: true });
        ok('t7 · reintentar: 1.ª vez sin servidor → null; 2.ª vez con servidor → http://127.0.0.1:4100',
            antes === null && despues === 'http://127.0.0.1:4100',
            'antes=' + JSON.stringify(antes) + ' despues=' + JSON.stringify(despues) + ' intentos=' + intentos4100);
    } catch (e) {
        console.log('ERROR en la prueba: ' + (e && e.message ? e.message : e));
        resultados.push({ nombre: 'ejecución', bien: false });
    } finally {
        try { srv.kill(); } catch (e) { /* ya cerrado */ }
        globalThis.fetch = fetchReal;
    }

    const fallas = resultados.filter((r) => !r.bien);
    console.log('\n' + (fallas.length ? 'CON FALLAS: ' + fallas.length : 'TODO OK') + ' (' + resultados.length + ' comprobaciones)');
    process.exit(fallas.length ? 1 : 0);
}

main().catch((e) => {
    console.log('ERROR general: ' + (e && e.message ? e.message : e));
    process.exit(1);
});
