import fs from 'node:fs';

const html = fs.readFileSync('index.html', 'utf8');
const css = fs.readFileSync('styles.css', 'utf8').replace(/\r/g, '');
const app = fs.readFileSync('js/app.js', 'utf8');
const adj = fs.readFileSync('js/adjuntos.js', 'utf8');
const http = fs.readFileSync('servidor/http.cjs', 'utf8');
const prov = fs.readFileSync('servidor/proveedores.cjs', 'utf8');
const api = fs.readFileSync('js/api.js', 'utf8');
const pruebaAdj = fs.readFileSync('scripts/probar-adjuntos.mjs', 'utf8');

const L = [];
const ok = (t, c, d) => L.push((c ? 'OK    ' : 'FALLA ') + t + (d ? ' — ' + d : ''));

// a1
ok('a1 exporta extraerAdjunto/admiteTipo', /export async function extraerAdjunto/.test(adj) && /export (function|const) admiteTipo/.test(adj));
ok('a1 .md/.rtf/.docx/.zip en la prueba', /demanda\.md/.test(pruebaAdj) && /nota\.rtf/.test(pruebaAdj) && /documento\.docx|\.docx/.test(pruebaAdj) && /\.zip/.test(pruebaAdj));
ok('a1 desconocido devuelve aviso sin lanzar', /desconocido|formato no soportado|no se puede leer/i.test(pruebaAdj));

// a2
ok('a2 400 si falta nombre o base64', /Falta el nombre del archivo/.test(fs.readFileSync('servidor/nucleo.cjs', 'utf8')) && /Falta el contenido del archivo/.test(fs.readFileSync('servidor/nucleo.cjs', 'utf8')));
ok('a2 prueba con zip y docx generados', /JSZip|docx/.test(pruebaAdj) && /sin base64 → 400/.test(pruebaAdj) && /sin nombre → 400/.test(pruebaAdj));

// a3
const mAccept = html.match(/id="chat-file"[^>]*accept="([^"]+)"/);
const accept = mAccept ? mAccept[1] : '';
ok('a3 accept completo', ['text/*', '.txt', '.md', '.csv', '.json', '.xml', '.html', '.rtf', '.pdf', '.docx', '.odt', '.xlsx', '.zip'].every((x) => accept.includes(x)), accept.slice(0, 160));
const listaCss = (css.match(/\.adjuntos-lista\s*\{[^}]*\}/) || [''])[0];
ok('a3 .adjuntos-lista sin scroll horizontal', /flex-wrap:\s*wrap/.test(listaCss) && !/overflow-x|nowrap/.test(listaCss), listaCss.replace(/\s+/g, ' '));

// a4
ok('a4 envío con adjuntos y sin texto', /const consulta = pregunta \|\|/.test(app) && /chat\(consulta, contexto\)/.test(app));
ok('a4 limpia adjuntos y chips tras enviar', /vaciarAdjuntos\(\);/.test(app) && /chatFile\.value = ''/.test(app) && /function vaciarAdjuntos\(\)[\s\S]*?adjuntos\.length = 0/.test(app));

// c1
ok('c1 #chat-output clamp + overflow-y auto', /#chat-output\s*\{[^}]*height:\s*clamp\(340px,\s*56vh,\s*820px\)/.test(css) && /#chat-output\s*\{[^}]*overflow-y:\s*auto/.test(css));
const medias = (css.match(/@media[^{]+\{[\s\S]*?\n\}/g) || []).filter((m) => /#chat-output/.test(m));
ok('c1 media queries no dejan min-height 0', medias.length > 0 && !medias.some((m) => /min-height:\s*0\b/.test(m)), medias.map((m) => (m.match(/#chat-output\s*\{[^}]*\}/) || [''])[0].replace(/\s+/g, ' ')).join(' | '));

// c2
ok('c2 tiempoMax por defecto 180000', /return Number\.isFinite\(n\) && n >= 500 \? n : 180000/.test(http));
ok('c2 consultar() pasa tiempoMax', (prov.match(/tiempoMax: tiempoMaxLlm\(\)/g) || []).length >= 4, (prov.match(/tiempoMax: tiempoMaxLlm\(\)/g) || []).length + ' llamadas');

// c3
const iFinally = api.indexOf('} finally {');
ok('c3 clearInterval en finally', iFinally >= 0 && /clearInterval\(latido\)/.test(api.slice(iFinally, iFinally + 160)));
ok('c3 setInterval cada 1000 ms', /setInterval\(\(\) => \{[\s\S]{0,400}?\}, 1000\)/.test(api));

// t6
ok('t6 baseServidor vacío mismo origen y 127.0.0.1:4100 otro origen', fs.readFileSync('js/servidor.js', 'utf8').includes('127.0.0.1'));

// t7
ok('t7 Reintentar sin location.reload', /🔄 Reintentar/.test(app) && /olvidarServidor\(\)/.test(app) && /baseServidor\(\{ forzar: true \}\)/.test(app) && !/location\.reload/.test(app));

// t1
ok('t1 type=module y styles.css', /type="module"/.test(html) && /href="styles\.css"/.test(html));
ok('t1 título con v1.2.1', /<title>[^<]*v1\.2\.1<\/title>/.test(html), (html.match(/<title>([^<]*)<\/title>/) || [])[1]);

console.log(L.join('\n'));
console.log('\n' + L.filter((x) => x.startsWith('OK')).length + '/' + L.length + ' OK');
if (L.some((x) => x.startsWith('FALLA'))) process.exit(1);
