/**
 * Módulo para procesar archivos ZIP y extraer leyes en diferentes formatos
 * Compatible con .zip, .docx y .rtf
 */

import JSZip from 'jszip';

/**
 * Procesa un archivo ZIP y extrae leyes en formato JSON
 * @param {File} file - Archivo ZIP a procesar
 * @returns {Promise<Array>} Array de objetos con metadatos y contenido
 */
export async function procesarZip(file) {
    const zip = new JSZip();
    const contenido = await zip.loadAsync(file);
    const leyes = [];

    for (const [filename, zipEntry] of Object.entries(contenido.files)) {
        if (filename.endsWith('.json')) {
            const json = await zipEntry.async('string');
            try {
                const ley = JSON.parse(json);
                leyes.push({
                    nombre: ley.nombre || filename,
                    tipo: ley.tipo || 'desconocido',
                    anio: ley.anio || new Date().getFullYear(),
                    contenido: ley,
                    fuente: filename
                });
            } catch (e) {
                console.warn(`No se pudo parsear ${filename}:`, e);
            }
        }
    }

    return leyes;
}

/**
 * Extrae texto de documentos Word (.docx)
 * @param {File} file - Archivo .docx
 * @returns {Promise<string>} Texto extraído
 */
export async function extraerTextoDocx(file) {
    const zip = new JSZip();
    const doc = await zip.loadAsync(file);
    const xml = await doc.file('word/document.xml').async('string');
    
    // Extrae texto entre etiquetas <w:t>
    const texto = xml.replace(/<w:t[^>]*>(.*?)<\/w:t>/g, '$1');
    return texto.trim();
}

/**
 * Procesa un archivo y lo convierte a estructura legal
 * @param {File} file - Archivo a procesar
 * @returns {Promise<Object>} Estructura legal normalizada
 */
export async function procesarLey(file) {
    const extension = file.name.split('.').pop().toLowerCase();
    let contenido = '';

    if (extension === 'zip') {
        const leyes = await procesarZip(file);
        return leyes;
    } else if (extension === 'docx') {
        contenido = await extraerTextoDocx(file);
    } else if (extension === 'json') {
        contenido = await file.text();
    } else {
        throw new Error(`Formato no soportado: ${extension}`);
    }

    // Estructura básica para leyes
    return {
        nombre: file.name.replace(/\.[^/.]+$/, ""),
        tipo: 'ley',
        anio: new Date().getFullYear(),
        contenido: contenido,
        fuente: file.name,
        fechaProcesamiento: new Date().toISOString()
    };
}

export default {
    procesarZip,
    extraerTextoDocx,
    procesarLey
};