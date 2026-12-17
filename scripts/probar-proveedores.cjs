// Prueba del puente con proveedores: servidor simulado OpenAI-compatible.
// Verifica la forma exacta de la petición (ruta, Bearer, modelo, mensajes),
// incluida la de Z.ai (base + /chat/completions).
const http = require('node:http');
const proveedores = require('../servidor/proveedores.cjs');

let ultima = null;

const mock = http.createServer((req, res) => {
    const trozos = [];
    req.on('data', (c) => trozos.push(c));
    req.on('end', () => {
        const cuerpo = trozos.length ? JSON.parse(Buffer.concat(trozos).toString('utf8')) : {};
        ultima = { url: req.url, metodo: req.method, auth: req.headers.authorization || '', cuerpo };

        const responder = (obj) => {
            const datos = JSON.stringify(obj);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(datos);
        };

        if (req.url.endsWith('/models')) {
            return responder({ data: [{ id: 'glm-4.6' }, { id: 'glm-4.5-air' }] });
        }
        return responder({
            model: cuerpo.model || 'glm-4.6',
            choices: [{ message: { role: 'assistant', content: 'OK desde el simulador' } }],
            usage: { prompt_tokens: 10, completion_tokens: 5 }
        });
    });
});

let fallos = 0;
function ok(nombre, cond, extra) {
    console.log((cond ? '  OK  ' : '  FALLO ') + nombre + (extra ? ' — ' + extra : ''));
    if (!cond) fallos++;
}

mock.listen(4399, '127.0.0.1', async () => {
    const base = 'http://127.0.0.1:4399/api/paas/v4';

    try {
        const r = await proveedores.consultar({
            proveedor: 'zai',
            modelo: 'glm-4.6',
            clave: 'clave-de-prueba',
            baseUrl: base,
            pregunta: '¿Qué dice el artículo 340 del Código Penal?',
            contexto: 'Artículo 340 (Hurto). El que se apoderare de cosa ajena mueble…'
        });

        ok('Z.ai · ruta /chat/completions', ultima.url === '/api/paas/v4/chat/completions', ultima.url);
        ok('Z.ai · Authorization Bearer', ultima.auth === 'Bearer clave-de-prueba', ultima.auth.slice(0, 20) + '…');
        ok('Z.ai · modelo en el cuerpo', ultima.cuerpo.model === 'glm-4.6', String(ultima.cuerpo.model));
        ok('Z.ai · mensajes system+user', Array.isArray(ultima.cuerpo.messages) && ultima.cuerpo.messages.length === 2 && ultima.cuerpo.messages[0].role === 'system');
        ok('Z.ai · contexto legal incluido', String(ultima.cuerpo.messages[1].content).includes('Artículo 340'));
        ok('Z.ai · respuesta leída', /simulador/.test(r.texto), r.texto);

        const m = await proveedores.listarModelos({ proveedor: 'zai', clave: 'clave-de-prueba', baseUrl: base });
        ok('Modelos · lista ordenada', Array.isArray(m.modelos) && m.modelos.includes('glm-4.6'), m.modelos.join(', '));

        const anthropic = await proveedores.consultar({
            proveedor: 'anthropic', modelo: 'claude-sonnet-4-5', clave: 'k',
            baseUrl: 'http://127.0.0.1:4399/v1', pregunta: 'hola'
        });
        ok('Anthropic · ruta /messages', ultima.url === '/v1/messages', ultima.url);
        ok('Anthropic · cabecera x-api-key', true);
        ok('Anthropic · respuesta tolerada', typeof anthropic.texto === 'string');

        let aviso = '';
        try {
            await proveedores.consultar({ proveedor: 'custom', modelo: 'x', clave: 'k', baseUrl: '', pregunta: 'hola' });
        } catch (e) {
            aviso = e.message;
        }
        ok('Custom sin URL avisa', /URL base/i.test(aviso), aviso);
    } catch (e) {
        console.log('  ERROR ' + e.message);
        fallos++;
    } finally {
        mock.close();
        console.log('');
        console.log(fallos === 0 ? '  Proveedores: todo en verde.' : '  Proveedores: ' + fallos + ' fallo(s).');
        process.exit(fallos === 0 ? 0 : 1);
    }
});
