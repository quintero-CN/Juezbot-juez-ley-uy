// http.cjs — Cliente HTTP mínimo (sin dependencias) para hablar con los
// proveedores de IA desde el servidor local.
//
// POR QUÉ NO `fetch`: el proyecto tiene que arrancar también en Node 16, donde
// `fetch` no existe. `https.request` funciona en Node 16, 18, 20 y 22, y permite
// poner tiempo límite y leer la respuesta como texto sin sorpresas.

const http = require('node:http');
const https = require('node:https');
const { URL } = require('node:url');

/**
 * Tiempo de espera por defecto del proveedor de IA. Los modelos con modo
 * «pensar» (GLM 4.5/4.6, o3, sonar-reasoning…) pueden tardar minutos: 60 s
 * se quedaba corto y el chat cortaba con «El proveedor no respondió en 60 s».
 * Se puede cambiar sin tocar código: LLM_TIMEOUT_MS=300000 npm start
 */
function tiempoMaxLlm() {
    const n = Number(process.env.LLM_TIMEOUT_MS);
    return Number.isFinite(n) && n >= 500 ? n : 180000;
}

/**
 * Petición HTTP con cuerpo JSON opcional.
 * @returns {Promise<{status:number, ok:boolean, data:any, texto:string}>}
 */
function pedirJson(url, opciones = {}) {
    const { metodo = 'GET', cabeceras = {}, cuerpo = null, tiempoMax = tiempoMaxLlm() } = opciones;

    return new Promise((resolve, reject) => {
        let u;
        try {
            u = new URL(url);
        } catch (e) {
            reject(new Error('URL inválida: ' + url));
            return;
        }

        const esHttps = u.protocol === 'https:';
        const modulo = esHttps ? https : http;
        const payload = cuerpo === null ? null : Buffer.from(JSON.stringify(cuerpo), 'utf8');

        const cab = Object.assign({ Accept: 'application/json' }, cabeceras);
        if (payload) {
            cab['Content-Type'] = cab['Content-Type'] || 'application/json';
            cab['Content-Length'] = String(payload.length);
        }

        const req = modulo.request(
            {
                protocol: u.protocol,
                hostname: u.hostname,
                port: u.port || (esHttps ? 443 : 80),
                path: u.pathname + u.search,
                method: metodo,
                headers: cab
            },
            (res) => {
                const trozos = [];
                res.on('data', (c) => trozos.push(c));
                res.on('end', () => {
                    const texto = Buffer.concat(trozos).toString('utf8');
                    let data = null;
                    try {
                        data = texto ? JSON.parse(texto) : null;
                    } catch (e) {
                        data = null;
                    }
                    resolve({
                        status: res.statusCode || 0,
                        ok: (res.statusCode || 0) >= 200 && (res.statusCode || 0) < 300,
                        data,
                        texto
                    });
                });
            }
        );

        let vencido = false;
        // Mensaje de vencimiento con la salida concreta: subir el plazo por entorno.
        const textoVencido = 'El proveedor no respondió en ' + Math.round(tiempoMax / 1000) +
            ' s (se puede ampliar con LLM_TIMEOUT_MS, por ejemplo 300000 para 5 min)';
        req.setTimeout(tiempoMax, () => {
            vencido = true;
            req.destroy(new Error(textoVencido));
        });
        req.on('error', (e) => {
            const msg = (e && e.message) || 'Error de red';
            reject(vencido ? new Error(textoVencido) : new Error(msg));
        });
        if (payload) req.write(payload);
        req.end();
    });
}

/** Mensaje de error legible a partir de una respuesta del proveedor. */
function mensajeDeError(r) {
    const d = r && r.data;
    if (d && d.error) {
        if (typeof d.error === 'string') return d.error;
        if (d.error.message) return d.error.message;
    }
    if (d && Array.isArray(d) && d[0] && d[0].error && d[0].error.message) return d[0].error.message;
    if (d && d.message) return d.message;
    const t = (r && r.texto) || '';
    return 'HTTP ' + (r ? r.status : '?') + (t ? ': ' + t.slice(0, 300) : '');
}

module.exports = { pedirJson, mensajeDeError, tiempoMaxLlm };
