// Visor de capturas: las miniaturas (800x450) abren la imagen original en grande
// dentro de un <dialog>. Cierra con la ✕, con Escape o haciendo clic fuera.
// No depende de app.js ni del servidor: funciona también abierto como archivo.

const dialog = document.getElementById('captura-dialog');
const imgGrande = document.getElementById('captura-grande');
const pie = document.getElementById('captura-pie');
const btnCerrar = document.getElementById('captura-cerrar');

if (dialog && imgGrande) {
    const abrir = (origen, textoAlt) => {
        imgGrande.src = origen;
        imgGrande.alt = textoAlt || 'Captura de la aplicación';
        if (pie) pie.textContent = textoAlt || '';
        if (typeof dialog.showModal === 'function') {
            dialog.showModal();
        } else {
            // Navegador viejo sin <dialog>: se abre en una pestaña nueva.
            window.open(origen, '_blank', 'noopener');
        }
    };

    const cerrar = () => {
        if (dialog.open) dialog.close();
        imgGrande.removeAttribute('src');
    };

    document.querySelectorAll('#capturas-grid a[data-captura]').forEach((enlace) => {
        enlace.addEventListener('click', (e) => {
            e.preventDefault();
            const img = enlace.querySelector('img');
            const original = enlace.getAttribute('href');
            abrir(original, img ? img.alt : '');
        });
    });

    if (btnCerrar) btnCerrar.addEventListener('click', cerrar);

    // Clic en el fondo oscuro del dialog (fuera de la imagen) → cerrar.
    dialog.addEventListener('click', (e) => {
        if (e.target === dialog) cerrar();
    });

    dialog.addEventListener('close', () => {
        imgGrande.removeAttribute('src');
    });
}
