// Lectura en voz alta con la voz del NAVEGADOR (Web Speech API).
// Sin claves, sin red, sin costo: usa las voces instaladas en el sistema.
// Por defecto español de España (es-ES); si no existe, cae a es-* y avisa.

const PREFERIDAS = ['es-ES', 'es-ES-x-', 'es-MX', 'es-AR', 'es-US', 'es'];

let voces = [];
let vozElegida = null;

function cargarVoces() {
    if (!('speechSynthesis' in window)) return [];
    voces = window.speechSynthesis.getVoices() || [];
    return voces;
}

// El navegador carga las voces de forma asíncrona: hay que escuchar el evento.
if ('speechSynthesis' in window) {
    cargarVoces();
    window.speechSynthesis.addEventListener('voiceschanged', () => {
        cargarVoces();
        elegirVoz();
    });
}

function elegirVoz() {
    if (!voces.length) cargarVoces();
    for (const pref of PREFERIDAS) {
        const encontrada = voces.find(v => v.lang && v.lang.toLowerCase().startsWith(pref.toLowerCase()));
        if (encontrada) { vozElegida = encontrada; return encontrada; }
    }
    vozElegida = null;
    return null;
}

export function soportado() {
    return 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
}

export function vozActual() {
    if (!vozElegida) elegirVoz();
    return vozElegida ? vozElegida.name + ' (' + vozElegida.lang + ')' : 'voz por defecto del sistema';
}

export function idiomaVoz() {
    if (!vozElegida) elegirVoz();
    return vozElegida ? vozElegida.lang : 'es-ES';
}

// Limpia el markdown para que no se lea «asterisco asterisco».
function limpiar(texto) {
    return String(texto || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/[*_`#>]/g, '')
        .replace(/\[(.*?)\]\((.*?)\)/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
}

export function hablar(texto, boton) {
    if (!soportado()) return false;

    // Si este mismo botón está leyendo, lo pulsado significa «detener».
    if (boton && boton.dataset.leyendo === '1') {
        detener();
        return false;
    }

    detener();

    const limpio = limpiar(texto);
    if (!limpio) return false;

    const u = new SpeechSynthesisUtterance(limpio);
    const v = vozElegida || elegirVoz();
    if (v) u.voice = v;
    u.lang = v ? v.lang : 'es-ES';
    u.rate = 1;
    u.pitch = 1;
    u.volume = 1;

    if (boton) {
        boton.dataset.leyendo = '1';
        boton.setAttribute('aria-pressed', 'true');
        boton.textContent = '⏹ Detener';
    }

    const soltar = () => {
        if (boton) {
            boton.dataset.leyendo = '0';
            boton.setAttribute('aria-pressed', 'false');
            boton.textContent = '🔊 Escuchar';
        }
    };

    u.onend = soltar;
    u.onerror = soltar;

    window.speechSynthesis.speak(u);
    return true;
}

export function detener() {
    if (!soportado()) return;
    window.speechSynthesis.cancel();
    document.querySelectorAll('[data-leyendo="1"]').forEach(b => {
        b.dataset.leyendo = '0';
        b.setAttribute('aria-pressed', 'false');
        b.textContent = '🔊 Escuchar';
    });
}

// Crea el botón de escucha para una respuesta concreta.
export function crearBotonEscucha(texto) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-tts';
    b.dataset.leyendo = '0';
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', 'Escuchar esta respuesta en voz alta');
    b.title = 'Escuchar con la voz del navegador (' + idiomaVoz() + ')';
    b.textContent = '🔊 Escuchar';
    b.addEventListener('click', () => hablar(texto, b));
    return b;
}
