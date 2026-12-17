import { chat, cargarCatalogo, modeloActual, claveDe, guardarClave, baseDe, listarModelos, probarConexion, proveedor } from './api.js';
import { baseServidor, olvidarServidor } from './servidor.js';
import { modeloLocalDisponible } from './motorLocal.js';
import { contextoLegal } from './rag.js';
import { crearBotonEscucha, detener, soportado, vozActual } from './tts.js';
import { extraerAdjunto, construirContextoAdjuntos, formatearBytes, iconoAdjunto, ACCEPT_ATRIBUTO, MAX_CARACTERES_TOTAL } from './adjuntos.js';

const CLAVE_HISTORIAL = 'HISTORIAL_CONSULTAS';

document.addEventListener('DOMContentLoaded', async () => {
    const menuLinks = document.querySelectorAll('nav#menu a');
    const secciones = document.querySelectorAll('main > section');

    menuLinks.forEach((link) => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const targetId = link.getAttribute('data-target');
            secciones.forEach((s) => { s.hidden = s.id !== targetId; });
            menuLinks.forEach((l) => l.classList.toggle('active', l === link));
            if (targetId === 'historial-section') pintarHistorial();
        });
    });

    // ----------------------------------------------------------------
    // Panel único: todos los proveedores + una ranura de API Key
    // ----------------------------------------------------------------
    const panel = document.getElementById('ai-panel');
    const btnConfig = document.getElementById('btn-config');
    const btnCerrarPanel = document.getElementById('btn-cerrar-panel');
    const providerSelect = document.getElementById('ai-provider');
    const modelSelect = document.getElementById('ai-model');
    const apiKeyInput = document.getElementById('api-key-input');
    const apiKeyLabel = document.getElementById('api-key-label');
    const apiKeyHint = document.getElementById('api-key-hint');
    const baseInput = document.getElementById('ai-base');
    const baseHint = document.getElementById('base-hint');
    const claveLink = document.getElementById('clave-link');
    const btnGuardar = document.getElementById('btn-guardar-config');
    const btnModelos = document.getElementById('btn-modelos');
    const btnProbar = document.getElementById('btn-probar-ia');
    const btnVerClave = document.getElementById('btn-ver-clave');
    const estadoModelos = document.getElementById('modelos-estado');

    await cargarCatalogo();

    const CATALOGO = (await import('./api.js')).CATALOGO;

    if (btnConfig && panel) {
        btnConfig.addEventListener('click', () => {
            const abierto = !panel.hidden;
            panel.hidden = abierto;
            btnConfig.setAttribute('aria-expanded', String(!abierto));
            if (!abierto) refrescarModelos();
        });
    }

    // Botón de cerrar panel
    if (btnCerrarPanel && panel) {
        btnCerrarPanel.addEventListener('click', () => {
            panel.hidden = true;
            btnConfig.setAttribute('aria-expanded', 'false');
        });
    }

    // Cerrar panel con Escape
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && panel && !panel.hidden) {
            panel.hidden = true;
            if (btnConfig) btnConfig.setAttribute('aria-expanded', 'false');
        }
    });

    // Cerrar panel al hacer clic fuera
    document.addEventListener('click', (e) => {
        if (panel && !panel.hidden && 
            !panel.contains(e.target) && 
            btnConfig && 
            !btnConfig.contains(e.target)) {
            panel.hidden = true;
            btnConfig.setAttribute('aria-expanded', 'false');
        }
    });

    if (btnVerClave && apiKeyInput) {
        btnVerClave.addEventListener('click', () => {
            const oculta = apiKeyInput.type === 'password';
            apiKeyInput.type = oculta ? 'text' : 'password';
            btnVerClave.textContent = oculta ? '🙈' : '👁';
        });
    }

    function pintarProveedores() {
        if (!providerSelect) return;
        providerSelect.innerHTML = '';
        const grupos = new Map();
        for (const p of CATALOGO) {
            if (!grupos.has(p.grupo)) {
                const g = document.createElement('optgroup');
                g.label = p.grupo;
                grupos.set(p.grupo, g);
                providerSelect.appendChild(g);
            }
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = p.nombre;
            grupos.get(p.grupo).appendChild(opt);
        }
        providerSelect.value = localStorage.getItem('AI_PROVIDER') || 'local';
        if (!providerSelect.value || !proveedor(providerSelect.value)) providerSelect.value = 'local';
    }

    function pintarModelos(lista, id) {
        if (!modelSelect) return;
        modelSelect.innerHTML = '';
        const base = Array.isArray(lista) && lista.length ? lista.slice() : [];
        const guardado = modeloActual(id);
        if (guardado && !base.includes(guardado)) base.unshift(guardado);
        if (!base.length) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = '(sin modelos: pulsa «Actualizar modelos»)';
            modelSelect.appendChild(opt);
            return;
        }
        base.forEach((m) => {
            const opt = document.createElement('option');
            opt.value = m;
            opt.textContent = m;
            if (m === guardado) opt.selected = true;
            modelSelect.appendChild(opt);
        });
    }

    function ajustarPanel() {
        const id = providerSelect ? providerSelect.value : 'local';
        const p = proveedor(id);
        if (!p) return;

        providerSelect.title = p.nombre;

        if (apiKeyLabel) {
            apiKeyLabel.textContent = p.requiereClave
                ? 'API Key de ' + p.nombre.replace(/\s*\(.*\)\s*/, '')
                : 'API Key (no hace falta) / URL de Ollama';
        }
        if (apiKeyInput) {
            apiKeyInput.disabled = !p.requiereClave && (id === 'local' || id === 'ollama');
            apiKeyInput.placeholder = p.requiereClave
                ? 'Pega aquí la API Key de ' + p.nombre.replace(/\s*\(.*\)\s*/, '')
                : (id === 'ollama' ? 'http://localhost:11434 (opcional)' : 'No hace falta clave');
            apiKeyInput.value = claveDe(id);
        }
        if (apiKeyHint) {
            apiKeyHint.textContent = p.requiereClave
                ? 'Se guarda sólo en este navegador. La petición la hace el servidor local de la app, no la web del proveedor: por eso Z.ai y Anthropic funcionan aunque su API no permita CORS.'
                : (p.nota || 'Este proveedor no necesita API Key.');
        }
        if (claveLink) {
            claveLink.innerHTML = '';
            if (p.claveUrl) {
                const a = document.createElement('a');
                a.href = p.claveUrl;
                a.target = '_blank';
                a.rel = 'noopener';
                a.textContent = 'Obtener una clave de ' + p.nombre.replace(/\s*\(.*\)\s*/, '') + ' ↗';
                claveLink.appendChild(a);
            } else if (p.nota) {
                claveLink.textContent = p.nota;
            }
        }
        if (baseInput) {
            baseInput.value = baseDe(id);
            baseInput.placeholder = p.base
                ? p.base
                : 'https://mi-endpoint/v1 (OpenAI compatible)';
        }
        if (baseHint) {
            baseHint.textContent = id === 'zai'
                ? 'Z.ai normal: https://api.z.ai/api/paas/v4 · Plan Coding: https://api.z.ai/api/coding/paas/v4 · China: https://open.bigmodel.cn/api/paas/v4'
                : (p.base ? 'Vacío = ' + p.base : 'Escribe la URL base completa del endpoint, terminada en /v1.');
        }

        pintarModelos((p.modelos || []).slice(), id);
        if (estadoModelos && !estadoModelos.dataset.fijo) {
            estadoModelos.textContent = p.modelos && p.modelos.length
                ? p.modelos.length + ' modelos sugeridos · «Actualizar modelos» consulta los reales'
                : '';
        }
    }

    async function refrescarModelos() {
        const id = providerSelect ? providerSelect.value : 'local';
        const p = proveedor(id);
        if (!p) return;

        if (id === 'local') {
            const info = await modeloLocalDisponible();
            pintarModelos([], 'local');
            if (estadoModelos) {
                estadoModelos.dataset.fijo = '1';
                estadoModelos.textContent = info
                    ? 'Modelo local detectado: ' + info.modelo + ' — se usa primero; el índice IMPO va de respaldo.'
                    : 'Ningún modelo local encendido: responde igual con el índice IMPO (extractivo, sin claves).';
            }
            return;
        }

        if (estadoModelos) {
            delete estadoModelos.dataset.fijo;
            estadoModelos.textContent = 'Consultando modelos de ' + p.nombre + '…';
        }
        try {
            const r = await listarModelos(id, apiKeyInput ? apiKeyInput.value.trim() : '', baseInput ? baseInput.value.trim() : '');
            const lista = (r && r.modelos) || [];
            if (lista.length) {
                pintarModelos(lista, id);
                if (modelSelect && modelSelect.value) localStorage.setItem('AI_MODEL_' + id, modelSelect.value);
                if (estadoModelos) {
                    estadoModelos.dataset.fijo = '1';
                    estadoModelos.textContent = lista.length + ' modelos disponibles en ' + p.nombre;
                }
            } else {
                pintarModelos(p.modelos || [], id);
                if (estadoModelos) {
                    estadoModelos.dataset.fijo = '1';
                    estadoModelos.textContent = (r && r.nota) || 'El proveedor no publicó la lista; se usa la de respaldo.';
                }
            }
        } catch (e) {
            pintarModelos(p.modelos || [], id);
            if (estadoModelos) {
                estadoModelos.dataset.fijo = '1';
                const faltaClave = /falta la api ?key/i.test(String(e && e.message));
                estadoModelos.textContent = faltaClave
                    ? (p.modelos || []).length + ' modelos sugeridos (pega tu clave y pulsa «Actualizar modelos» para ver todos los de tu cuenta).'
                    : 'No se pudo consultar: ' + e.message + ' (lista de respaldo)';
            }
        }
    }

    pintarProveedores();
    ajustarPanel();

    if (providerSelect) {
        providerSelect.addEventListener('change', () => {
            localStorage.setItem('AI_PROVIDER', providerSelect.value);
            ajustarPanel();
            refrescarModelos();
            actualizarEstadoMotor();
        });
    }

    if (modelSelect) {
        modelSelect.addEventListener('change', () => {
            const id = providerSelect ? providerSelect.value : 'local';
            if (modelSelect.value) localStorage.setItem('AI_MODEL_' + id, modelSelect.value);
            actualizarEstadoMotor();
        });
    }

    if (btnModelos) btnModelos.addEventListener('click', refrescarModelos);

    if (btnGuardar) {
        btnGuardar.addEventListener('click', () => {
            const id = providerSelect ? providerSelect.value : 'local';
            localStorage.setItem('AI_PROVIDER', id);
            if (modelSelect && modelSelect.value) localStorage.setItem('AI_MODEL_' + id, modelSelect.value);
            if (apiKeyInput) guardarClave(id, apiKeyInput.value);
            if (baseInput) {
                const b = baseInput.value.trim();
                if (b) localStorage.setItem('AI_BASE_' + id, b);
                else localStorage.removeItem('AI_BASE_' + id);
            }
            btnGuardar.textContent = 'Guardado ✓';
            setTimeout(() => { btnGuardar.textContent = 'Guardar'; }, 1400);
            actualizarEstadoMotor();
        });
    }

    if (btnProbar) {
        btnProbar.addEventListener('click', async () => {
            const id = providerSelect ? providerSelect.value : 'local';
            localStorage.setItem('AI_PROVIDER', id);
            if (apiKeyInput) guardarClave(id, apiKeyInput.value);
            if (baseInput) {
                const b = baseInput.value.trim();
                if (b) localStorage.setItem('AI_BASE_' + id, b);
                else localStorage.removeItem('AI_BASE_' + id);
            }
            if (modelSelect && modelSelect.value) localStorage.setItem('AI_MODEL_' + id, modelSelect.value);

            btnProbar.disabled = true;
            if (estadoModelos) {
                estadoModelos.dataset.fijo = '1';
                estadoModelos.textContent = 'Probando conexión…';
            }
            try {
                const r = await probarConexion();
                if (estadoModelos) estadoModelos.textContent = '✅ ' + r;
            } catch (e) {
                if (estadoModelos) estadoModelos.textContent = '❌ ' + e.message;
            } finally {
                btnProbar.disabled = false;
            }
        });
    }

    function actualizarEstadoMotor() {
        const id = localStorage.getItem('AI_PROVIDER') || 'local';
        const p = proveedor(id);
        const motorEstado = document.getElementById('motor-estado');
        if (!motorEstado) return;
        if (id === 'local') {
            modeloLocalDisponible().then((info) => {
                motorEstado.textContent = info
                    ? 'Motor por defecto: modelo local «' + info.modelo + '» en ' + info.url + ', con el índice IMPO de respaldo. Sin claves ni costo.'
                    : 'Motor por defecto: extracción del índice IMPO (funciona sin nada instalado, sin claves ni costo). Si encendés Ollama en localhost:11434, se usa el modelo pequeño automáticamente.';
            }).catch(() => {});
        } else {
            motorEstado.textContent = 'Motor activo: ' + (p ? p.nombre : id) + ' · ' + (modeloActual(id) || 'modelo por defecto') +
                ' · los artículos del índice IMPO se envían como contexto.';
        }
    }

    // ----------------------------------------------------------------
    // Chat
    // ----------------------------------------------------------------
    const chatInput = document.getElementById('chat-input');
    const sendBtn = document.getElementById('send-btn');
    const chatOutput = document.getElementById('chat-output');
    const leyContexto = document.getElementById('ley-contexto');
    const btnLimpiar = document.getElementById('btn-limpiar-chat');
    const btnDetenerTts = document.getElementById('btn-detener-tts');
    const ttsVoz = document.getElementById('tts-voz');

    actualizarEstadoMotor();

    if (ttsVoz) ttsVoz.textContent = soportado() ? vozActual() : 'no disponible en este navegador';
    if (btnDetenerTts) btnDetenerTts.addEventListener('click', detener);

    // ----------------------------------------------------------------
    // Adjuntos del chat
    // ----------------------------------------------------------------
    const btnAdjuntar = document.getElementById('chat-adjuntar');
    const chatFile = document.getElementById('chat-file');
    const adjuntosLista = document.getElementById('adjuntos-lista');
    const adjuntosAyuda = document.getElementById('adjuntos-ayuda');

    /** Lista viva de adjuntos: { id, nombre, bytes, estado, texto, caracteres, aviso, error } */
    const adjuntos = [];
    let siguienteIdAdjunto = 1;

    if (chatFile) chatFile.accept = ACCEPT_ATRIBUTO;

    function pintarAdjuntos() {
        if (!adjuntosLista) return;
        adjuntosLista.innerHTML = '';
        if (!adjuntos.length) {
            adjuntosLista.hidden = true;
            return;
        }
        adjuntosLista.hidden = false;
        for (const a of adjuntos) {
            const chip = document.createElement('span');
            chip.className = 'chip-adjunto';
            if (a.estado === 'leyendo') chip.classList.add('leyendo');
            if (a.estado === 'error') chip.classList.add('con-error');
            else if (a.aviso) chip.classList.add('con-aviso');

            const icono = document.createElement('span');
            icono.className = 'chip-icono';
            icono.textContent = iconoAdjunto(a.nombre);
            icono.setAttribute('aria-hidden', 'true');
            chip.appendChild(icono);

            const nombre = document.createElement('span');
            nombre.className = 'chip-nombre';
            nombre.textContent = a.nombre;
            chip.appendChild(nombre);

            const meta = document.createElement('span');
            meta.className = 'chip-meta';
            if (a.estado === 'leyendo') meta.textContent = 'leyendo… ' + formatearBytes(a.bytes);
            else if (a.estado === 'error') meta.textContent = a.error || 'no legible';
            else meta.textContent = (a.caracteres ? a.caracteres.toLocaleString('es-UY') + ' car. · ' : '') + formatearBytes(a.bytes);
            chip.appendChild(meta);
            if (a.error || a.aviso) chip.title = a.error || a.aviso;

            const quitar = document.createElement('button');
            quitar.type = 'button';
            quitar.className = 'chip-quitar';
            quitar.textContent = '×';
            quitar.setAttribute('aria-label', 'Quitar adjunto ' + a.nombre);
            quitar.title = 'Quitar ' + a.nombre;
            quitar.addEventListener('click', () => quitarAdjunto(a.id));
            chip.appendChild(quitar);

            adjuntosLista.appendChild(chip);
        }
    }

    function quitarAdjunto(id) {
        const i = adjuntos.findIndex((a) => a.id === id);
        if (i >= 0) adjuntos.splice(i, 1);
        pintarAdjuntos();
    }

    function vaciarAdjuntos() {
        adjuntos.length = 0;
        pintarAdjuntos();
        if (adjuntosAyuda) adjuntosAyuda.classList.remove('con-aviso');
    }

    function agregarArchivos(lista) {
        const files = Array.from(lista || []);
        if (!files.length) return;
        for (const file of files) {
            const item = {
                id: siguienteIdAdjunto++,
                nombre: file.name || 'archivo',
                bytes: Number(file.size) || 0,
                estado: 'leyendo',
                texto: '',
                caracteres: 0,
                aviso: '',
                error: ''
            };
            adjuntos.push(item);
            pintarAdjuntos();
            extraerAdjunto(file)
                .then((r) => {
                    item.texto = r.texto || '';
                    item.caracteres = r.caracteres || 0;
                    item.aviso = (r.avisos || []).join(' ');
                    item.estado = item.texto ? 'listo' : 'error';
                    if (!item.texto) item.error = item.aviso || 'sin texto legible';
                    if (item.aviso) agregar('system', 'Adjunto «' + item.nombre + '»: ' + item.aviso);
                    pintarAdjuntos();
                })
                .catch((e) => {
                    item.estado = 'error';
                    item.error = e && e.message ? e.message : 'No se pudo leer';
                    pintarAdjuntos();
                    agregar('error', 'No se pudo leer «' + item.nombre + '»: ' + item.error);
                });
        }
    }

    /** Mensaje del usuario con la línea de adjuntos debajo. */
    function agregarUsuario(texto, nombresAdjuntos) {
        const div = document.createElement('div');
        div.className = 'msg user';
        div.textContent = texto;
        if (Array.isArray(nombresAdjuntos) && nombresAdjuntos.length) {
            const linea = document.createElement('span');
            linea.className = 'msg-adjuntos';
            linea.textContent = '📎 ' + nombresAdjuntos.join(' · ');
            div.appendChild(linea);
        }
        chatOutput.appendChild(div);
        chatOutput.scrollTop = chatOutput.scrollHeight;
        return div;
    }

    if (btnAdjuntar && chatFile) {
        btnAdjuntar.addEventListener('click', () => chatFile.click());
        chatFile.addEventListener('change', () => {
            agregarArchivos(chatFile.files);
            chatFile.value = '';
        });
    }

    // Arrastrar y soltar archivos sobre la sección del chat.
    const chatSeccion = document.getElementById('chat-container');
    const chatEntrada = document.querySelector('.chat-input');
    if (chatSeccion && chatEntrada) {
        let arrastrando = 0;
        const tieneArchivos = (e) => {
            const dt = e.dataTransfer;
            return !!(dt && Array.from(dt.types || []).indexOf('Files') >= 0);
        };
        chatSeccion.addEventListener('dragenter', (e) => {
            if (!tieneArchivos(e)) return;
            e.preventDefault();
            arrastrando++;
            chatEntrada.classList.add('arrastrando');
        });
        chatSeccion.addEventListener('dragover', (e) => {
            if (!tieneArchivos(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });
        chatSeccion.addEventListener('dragleave', (e) => {
            if (!tieneArchivos(e)) return;
            arrastrando = Math.max(0, arrastrando - 1);
            if (!arrastrando) chatEntrada.classList.remove('arrastrando');
        });
        chatSeccion.addEventListener('drop', (e) => {
            if (!tieneArchivos(e)) return;
            e.preventDefault();
            arrastrando = 0;
            chatEntrada.classList.remove('arrastrando');
            agregarArchivos(e.dataTransfer.files);
        });
    }

    pintarAdjuntos();

    function leerHistorial() {
        try {
            const bruto = localStorage.getItem(CLAVE_HISTORIAL);
            const lista = bruto ? JSON.parse(bruto) : [];
            return Array.isArray(lista) ? lista : [];
        } catch (e) {
            return [];
        }
    }

    function guardarHistorial(lista) {
        try {
            localStorage.setItem(CLAVE_HISTORIAL, JSON.stringify(lista));
        } catch (e) {
            console.warn('No se pudo guardar el historial:', e.message);
        }
    }

    function anotarEnHistorial(rol, texto) {
        const lista = leerHistorial();
        lista.push({ rol, texto, fecha: new Date().toISOString() });
        guardarHistorial(lista);
        pintarHistorial();
    }

    function agregar(clase, texto, conEscucha) {
        const div = document.createElement('div');
        div.className = 'msg ' + clase;
        div.textContent = texto;

        if (clase === 'ai' && conEscucha) {
            const bloque = document.createElement('div');
            bloque.className = 'bloque-ia';
            bloque.appendChild(div);
            if (soportado()) bloque.appendChild(crearBotonEscucha(texto));
            chatOutput.appendChild(bloque);
        } else {
            chatOutput.appendChild(div);
        }

        chatOutput.scrollTop = chatOutput.scrollHeight;
        return div;
    }

    function historialActual() {
        return Array.from(chatOutput.querySelectorAll('.msg')).map((d) => ({
            rol: d.classList.contains('user') ? 'usuario' : 'ia',
            texto: d.textContent
        }));
    }

    function pintarFuentes(fuentes) {
        if (!Array.isArray(fuentes) || !fuentes.length) return;
        const f = document.createElement('div');
        f.className = 'msg fuentes';
        const vistos = new Set();
        const refs = [];
        for (const x of fuentes) {
            const titulo = x.titulo || x.ley || 'Norma';
            const art = x.articulo || '';
            const clave = titulo + '|' + art;
            if (vistos.has(clave)) continue;
            vistos.add(clave);
            refs.push(titulo + (art ? ' art. ' + art : ''));
        }
        f.textContent = 'Fuentes IMPO: ' + refs.join(' · ');
        chatOutput.appendChild(f);
    }

    if (btnLimpiar) {
        btnLimpiar.addEventListener('click', () => {
            detener();
            vaciarAdjuntos();
            chatOutput.innerHTML = '';
            agregar('system', 'Chat limpio.');
        });
    }

    if (chatInput) {
        // Ctrl+Enter envía; Enter solo hace salto de línea (textos largos).
        chatInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                if (sendBtn) sendBtn.click();
            }
        });
    }

    if (sendBtn && chatInput && chatOutput) {
        sendBtn.addEventListener('click', async () => {
            const pregunta = chatInput.value.trim();
            if (adjuntos.some((a) => a.estado === 'leyendo')) {
                agregar('system', 'Espera: todavía se están leyendo los adjuntos…');
                return;
            }
            const listos = adjuntos.filter((a) => a.estado === 'listo' && a.texto);
            const fallidos = adjuntos.filter((a) => a.estado === 'error');
            if (!pregunta && !listos.length) {
                agregar('system', 'No hay texto que enviar: ' + (fallidos.length
                    ? 'los adjuntos no tienen texto legible (' + fallidos.map((a) => a.nombre).join(', ') + ').' :
                      'escribe una pregunta o adjunta un documento.'));
                return;
            }
            if (fallidos.length) {
                agregar('system', 'Se envía sin estos adjuntos, que no tienen texto legible: ' +
                    fallidos.map((a) => a.nombre).join(', ') + '.');
            }
            const nombresAdjuntos = listos.map((a) => a.nombre);

            const id = providerSelect ? providerSelect.value : (localStorage.getItem('AI_PROVIDER') || 'local');
            localStorage.setItem('AI_PROVIDER', id);
            if (modelSelect && modelSelect.value) localStorage.setItem('AI_MODEL_' + id, modelSelect.value);
            if (apiKeyInput && apiKeyInput.value.trim()) guardarClave(id, apiKeyInput.value);

            const textoUsuario = pregunta || 'Analiza los documentos adjuntos.';
            agregarUsuario(textoUsuario, nombresAdjuntos);
            anotarEnHistorial('usuario', textoUsuario + (nombresAdjuntos.length ? ' [Adjuntos: ' + nombresAdjuntos.join(', ') + ']' : ''));
            chatInput.value = '';
            vaciarAdjuntos();
            sendBtn.disabled = true;
            const esperando = agregar('system', 'Consultando…');

            try {
                let contexto = leyContexto && leyContexto.value.trim() ? leyContexto.value.trim() : '';
                let fuentes = [];
                // Con solo adjuntos se manda una consigna mínima: los proveedores
                // y el servidor exigen una pregunta no vacía.
                const consulta = pregunta || (nombresAdjuntos.length ? 'Analiza los documentos adjuntos y señala los puntos jurídicos relevantes, citando los artículos que correspondan.' : '');

                // Adjuntos: su texto va en el contexto para cualquier proveedor
                // (también para el motor local, que responde con ese texto).
                const bloqueAdjuntos = construirContextoAdjuntos(listos, MAX_CARACTERES_TOTAL);
                if (bloqueAdjuntos) {
                    contexto = (contexto ? contexto + '\n\n' : '') + bloqueAdjuntos;
                    const suma = listos.reduce((n, a) => n + (a.caracteres || 0), 0);
                    if (suma > MAX_CARACTERES_TOTAL) {
                        agregar('system', 'Los adjuntos suman ' + suma.toLocaleString('es-UY') + ' caracteres: se usaron los primeros ' + MAX_CARACTERES_TOTAL.toLocaleString('es-UY') + '.');
                    }
                }

                // Con un proveedor externo, se le entregan los artículos del
                // índice aunque el usuario no pegue nada: así cita normas
                // uruguayas reales en vez de improvisar.
                if (id !== 'local' && (pregunta || nombresAdjuntos.length)) {
                    try {
                        const rag = await contextoLegal(pregunta || nombresAdjuntos.join(' '), 4);
                        if (rag && rag.texto) {
                            contexto = (contexto ? contexto + '\n\n' : '') + 'Artículos del índice IMPO:\n' + rag.texto;
                            fuentes = rag.hallados || [];
                        }
                    } catch (e) {
                        // sin RAG se responde igual
                    }
                }

                const r = await chat(consulta, contexto);
                esperando.remove();

                if (r && typeof r === 'object') {
                    const texto = r.texto || r.respuesta || '(sin texto)';
                    if (r.motor) {
                        const marca = document.createElement('div');
                        marca.className = 'msg motor';
                        marca.textContent = 'Motor: ' + r.motor + (r.aviso ? ' — ' + r.aviso : '');
                        chatOutput.appendChild(marca);
                    }
                    agregar('ai', texto, true);
                    anotarEnHistorial('ia', texto);
                    pintarFuentes(Array.isArray(r.fuentes) && r.fuentes.length ? r.fuentes : fuentes);
                } else {
                    const texto = String(r);
                    agregar('ai', texto, true);
                    anotarEnHistorial('ia', texto);
                }
            } catch (e) {
                esperando.remove();
                agregar('error', e.message);
            } finally {
                sendBtn.disabled = false;
                chatOutput.scrollTop = chatOutput.scrollHeight;
            }
        });
    }

    // ----------------------------------------------------------------
    // Estado del índice
    // ----------------------------------------------------------------
    const ragEstado = document.getElementById('rag-estado');
    const servidorEstado = document.getElementById('servidor-estado');

    function pintarEstadoServidor(base) {
        if (!servidorEstado) return;
        servidorEstado.innerHTML = '';

        const punto = document.createElement('span');
        punto.className = 'punto ' + (base === null ? 'punto-apagado' : 'punto-encendido');
        punto.setAttribute('aria-hidden', 'true');

        const texto = document.createElement('span');
        texto.className = 'servidor-texto';

        if (base === null) {
            servidorEstado.classList.add('servidor-apagado');
            servidorEstado.classList.remove('servidor-conectado');
            texto.textContent = 'Servidor local no encontrado (puerto 4100). Los proveedores que bloquean CORS —Z.ai, OpenRouter, DeepSeek— no pueden responder.';
        } else {
            servidorEstado.classList.add('servidor-conectado');
            servidorEstado.classList.remove('servidor-apagado');
            texto.textContent = base === ''
                ? 'Servidor local conectado (esta misma página).'
                : 'Servidor local conectado en ' + base.replace(/^https?:\/\//, '') + '.';
        }

        servidorEstado.appendChild(punto);
        servidorEstado.appendChild(texto);

        if (base === null) {
            const reintentar = document.createElement('button');
            reintentar.type = 'button';
            reintentar.className = 'btn-mini';
            reintentar.textContent = '🔄 Reintentar';
            reintentar.addEventListener('click', async () => {
                reintentar.disabled = true;
                olvidarServidor();
                const b = await baseServidor({ forzar: true });
                pintarEstadoServidor(b);
                await comprobarIndice(b);
            });
            servidorEstado.appendChild(reintentar);
        }
    }

    async function comprobarIndice(base) {
        const n = (x) => Number(x || 0).toLocaleString('es-UY');
        if (base === null) {
            try {
                const r = await fetch('leyes/busqueda.json', { method: 'HEAD' });
                if (!r.ok) throw new Error('sin índice');
                if (ragEstado) ragEstado.textContent = 'Índice IMPO disponible. La búsqueda se hace en este navegador (sin servidor local).';
            } catch (e) {
                if (ragEstado) ragEstado.textContent = 'Sin índice IMPO: ejecuta «npm run indices» y vuelve a abrir la app.';
            }
            return;
        }

        try {
            const r = await fetch(base + '/api/salud', { cache: 'no-store' });
            if (!r.ok) throw new Error('sin servidor');
            const d = await r.json();
            if (!ragEstado) return;
            if (d.estado === 'error') {
                ragEstado.textContent = 'Índice IMPO con problema: ' + d.error;
                return;
            }
            ragEstado.textContent = d.estado === 'cargando'
                ? 'Índice IMPO cargando en el servidor local…'
                : 'Índice IMPO listo: ' + n(d.fragmentos) + ' artículos de ' + n(d.leyes) + ' leyes, buscados en el servidor local.';
        } catch (e) {
            if (ragEstado) ragEstado.textContent = 'No se pudo leer /api/salud del servidor local.';
        }
    }

    (async () => {
        const base = await baseServidor();
        pintarEstadoServidor(base);
        await comprobarIndice(base);
    })();

    // ----------------------------------------------------------------
    // Historial
    // ----------------------------------------------------------------
    const historialLista = document.getElementById('historial-lista');
    const historialTexto = document.getElementById('historial-texto');
    const btnHistorial = document.getElementById('btn-descargar-historial');
    const btnBorrarHistorial = document.getElementById('btn-borrar-historial');

    function pintarHistorial() {
        if (!historialLista) return;
        const lista = leerHistorial();
        historialLista.innerHTML = '';

        if (!lista.length) {
            const p = document.createElement('p');
            p.className = 'historial-vacio';
            p.textContent = 'Todavía no hay consultas guardadas.';
            historialLista.appendChild(p);
            return;
        }

        lista.forEach((entrada, indice) => {
            const item = document.createElement('div');
            item.className = 'historial-item';

            const cuerpo = document.createElement('div');
            cuerpo.className = 'cuerpo-historial';

            const rol = document.createElement('span');
            rol.className = 'rol';
            rol.textContent = entrada.rol === 'usuario' ? 'Usuario' : 'IA';

            const texto = document.createElement('div');
            texto.className = 'texto-historial';
            texto.textContent = entrada.texto;

            cuerpo.appendChild(rol);
            cuerpo.appendChild(texto);

            const borrar = document.createElement('button');
            borrar.type = 'button';
            borrar.className = 'btn-borrar-item';
            borrar.textContent = '🗑 Borrar';
            borrar.setAttribute('aria-label', 'Borrar esta entrada del historial');
            borrar.addEventListener('click', () => {
                const actual = leerHistorial();
                actual.splice(indice, 1);
                guardarHistorial(actual);
                pintarHistorial();
            });

            item.appendChild(cuerpo);
            item.appendChild(borrar);
            historialLista.appendChild(item);
        });
    }

    if (btnBorrarHistorial) {
        btnBorrarHistorial.addEventListener('click', () => {
            const lista = leerHistorial();
            if (!lista.length) return;
            if (!confirm('¿Borrar las ' + lista.length + ' entradas del historial? Esta acción no se puede deshacer.')) return;
            guardarHistorial([]);
            pintarHistorial();
            if (historialTexto) { historialTexto.textContent = ''; historialTexto.hidden = true; }
        });
    }

    if (btnHistorial) {
        btnHistorial.addEventListener('click', () => {
            const filas = leerHistorial();
            const origen = filas.length ? filas : historialActual();
            const md = '# Historial de consultas\n\n' + origen.map((f) => '**' + f.rol + ':** ' + f.texto).join('\n\n') + '\n';
            const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'Historial.md';
            a.click();
            URL.revokeObjectURL(a.href);
            if (historialTexto) {
                historialTexto.textContent = md;
                historialTexto.hidden = false;
            }
        });
    }

    pintarHistorial();

    // ----------------------------------------------------------------
    // Cobertura real del índice
    // ----------------------------------------------------------------
    const coberturaResumen = document.getElementById('cobertura-resumen');
    const coberturaLista = document.getElementById('cobertura-lista');
    const filtroLeyes = document.getElementById('filtro-leyes');
    const buscarLeyInput = document.getElementById('buscar-ley-input');
    const btnBuscarLey = document.getElementById('btn-buscar-ley');
    const buscarLeyResultados = document.getElementById('buscar-ley-resultados');

    let cobertura = null;

    function pintarResumen(idx) {
        if (!coberturaResumen) return;
        coberturaResumen.innerHTML = '';
        const datos = [
            ['Leyes indexadas', idx.totalLeyes],
            ['Artículos / fragmentos', idx.totalArticulos],
            ['Con número de artículo', idx.conArticulo],
            ['Generado', (idx.generado || '').slice(0, 19).replace('T', ' ') || '—']
        ];
        for (const [etiqueta, valor] of datos) {
            const d = document.createElement('div');
            d.className = 'dato';
            const s = document.createElement('span');
            s.textContent = etiqueta;
            const b = document.createElement('b');
            b.textContent = Number(valor || 0).toLocaleString('es-UY');
            d.appendChild(s);
            d.appendChild(b);
            coberturaResumen.appendChild(d);
        }
    }

    function pintarListaLeyes() {
        if (!coberturaLista || !cobertura) return;
        const filtro = (filtroLeyes ? filtroLeyes.value : '').trim().toLowerCase();
        const filtradas = filtro
            ? cobertura.leyes.filter((l) => (l.titulo + ' ' + l.id).toLowerCase().includes(filtro))
            : cobertura.leyes;
        const LIMITE = 250;
        coberturaLista.innerHTML = '';
        filtradas.slice(0, LIMITE).forEach((l) => {
            const fila = document.createElement('div');
            fila.className = 'fila';
            const nombre = document.createElement('span');
            nombre.textContent = l.titulo || l.id;
            const arts = document.createElement('span');
            arts.className = 'arts';
            arts.textContent = l.articulos + ' arts';
            fila.appendChild(nombre);
            fila.appendChild(arts);
            coberturaLista.appendChild(fila);
        });
        if (filtradas.length > LIMITE) {
            const p = document.createElement('p');
            p.className = 'hint';
            p.textContent = 'Mostrando ' + LIMITE + ' de ' + filtradas.length + ' leyes. Usa el filtro para encontrar una norma concreta.';
            coberturaLista.appendChild(p);
        }
        if (!filtradas.length) {
            const p = document.createElement('p');
            p.className = 'hint';
            p.textContent = 'Ninguna ley coincide con «' + filtro + '».';
            coberturaLista.appendChild(p);
        }
    }

    function normalizarCobertura(bruto) {
        if (!bruto) return null;
        if (Array.isArray(bruto.leyes)) {
            return {
                generado: bruto.generado,
                totalLeyes: bruto.totalLeyes || bruto.leyes.length,
                totalArticulos: bruto.totalArticulos || 0,
                conArticulo: bruto.conArticulo || 0,
                leyes: bruto.leyes.map((l) => ({
                    id: l.id || l.ley || '',
                    titulo: l.titulo || l.id || l.ley || '',
                    articulos: l.articulos || l.fragmentos || 0
                }))
            };
        }
        // Índice viejo (indice.json): se cuenta aquí y no se descarga si hay cobertura.json.
        const entradas = Array.isArray(bruto.entradas) ? bruto.entradas : [];
        const porLey = new Map();
        for (const e of entradas) {
            const k = e.ley || '?';
            const fila = porLey.get(k) || { id: k, titulo: e.titulo || k, articulos: 0 };
            fila.articulos++;
            porLey.set(k, fila);
        }
        return {
            generado: bruto.generado,
            totalLeyes: porLey.size,
            totalArticulos: entradas.length,
            conArticulo: entradas.filter((e) => e.articulo !== null && e.articulo !== undefined).length,
            leyes: [...porLey.values()]
        };
    }

    async function cargarCobertura() {
        const base = (await baseServidor()) || '';
        const fuentes = [base + '/api/cobertura', 'leyes/cobertura.json', 'leyes/indice.json'];
        for (const url of fuentes) {
            try {
                const r = await fetch(url, { cache: 'no-store' });
                if (!r.ok) continue;
                const d = normalizarCobertura(await r.json());
                if (d && d.leyes.length) return d;
            } catch (e) {
                // siguiente fuente
            }
        }
        return null;
    }

    if (coberturaResumen) {
        cobertura = await cargarCobertura();
        if (cobertura) {
            pintarResumen(cobertura);
            pintarListaLeyes();
        } else {
            coberturaResumen.innerHTML = '<p>Sin índice en disco. Ejecuta <code>npm run indices</code>.</p>';
        }
        if (filtroLeyes) filtroLeyes.addEventListener('input', pintarListaLeyes);
    }

    if (btnBuscarLey && buscarLeyInput) {
        const lanzarBusqueda = async () => {
            const q = buscarLeyInput.value.trim();
            if (!q || !buscarLeyResultados) return;
            buscarLeyResultados.innerHTML = '<p class="hint">Buscando…</p>';
            try {
                const { buscar } = await import('./rag.js');
                const hallados = await buscar(q, 8);
                buscarLeyResultados.innerHTML = '';
                if (!hallados.length) {
                    buscarLeyResultados.innerHTML = '<p class="hint">Sin resultados en el índice local.</p>';
                    return;
                }
                for (const h of hallados) {
                    const div = document.createElement('div');
                    div.className = 'resultado-ley';
                    const ref = document.createElement('span');
                    ref.className = 'ref';
                    ref.textContent = (h.titulo || h.ley) + (h.articulo ? ' — Art. ' + h.articulo : '');
                    const cuerpo = document.createElement('div');
                    cuerpo.className = 'cuerpo';
                    cuerpo.textContent = (h.texto || '').slice(0, 400);
                    div.appendChild(ref);
                    div.appendChild(cuerpo);
                    buscarLeyResultados.appendChild(div);
                }
            } catch (e) {
                buscarLeyResultados.innerHTML = '<p class="hint">Error: ' + e.message + '</p>';
            }
        };
        btnBuscarLey.addEventListener('click', lanzarBusqueda);
        buscarLeyInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); lanzarBusqueda(); }
        });
    }
});