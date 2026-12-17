/**
 * Módulo para conectar con modelo local o remoto y procesar consultas legales
 */

import { chat } from './api.js';
import { buscarLeyes } from './busqueda.js';
import { obtenerTodosLosCasos } from './casos.js';

export const CONFIG = {
  proveedor: "gemini",
  modelo: "gemini-1.5-flash",
  obtenerApiKey: function() {
    return localStorage.getItem('JUEZ_API_KEY') || '';
  },
  guardarApiKey: function(key) {
    localStorage.setItem('JUEZ_API_KEY', key);
  }
};

export async function consultarIA(prompt, contexto = "") {
  const apiKey = CONFIG.obtenerApiKey();
  if (!apiKey && CONFIG.proveedor !== 'local') {
    throw new Error("No hay API Key configurada. Por favor, configúrala en el menú superior.");
  }

  if (CONFIG.proveedor === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.modelo}:generateContent?key=${apiKey}`;
    const respuesta = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: `${contexto}\n\nPregunta / Caso: ${prompt}` }]
        }]
      })
    });
    
    if (!respuesta.ok) {
      const err = await respuesta.json();
      throw new Error(err.error?.message || "Error al conectar con la API de Gemini");
    }

    const data = await respuesta.json();
    return data.candidates[0].content.parts[0].text;
  }
  
  throw new Error("Proveedor no soportado o no configurado.");
}

/**
 * Procesa una consulta legal y devuelve un veredicto
 * @param {string} consulta - La consulta del usuario
 * @param {Object} opciones - Opciones de procesamiento
 * @returns {Promise<Object>} Objeto con veredicto y evidencia
 */
export async function procesarConsulta(consulta, opciones = {}) {
  const {
    usarHistorial = true,
    filtrarPorNormativa = true,
    modelo = 'gemini'
  } = opciones;

  try {
    // 1. Preparar contexto con casos similares
    let contexto = '';
    if (usarHistorial) {
      const casosSimilares = buscarCasos({ buscar: consulta });
      if (casosSimilares.length > 0) {
        contexto += 'CASOS SIMILARES PREVIOS:\n';
        casosSimilares.slice(0, 3).forEach(caso => {
          contexto += `- ${caso.fecha}: ${caso.materia} - ${caso.veredicto}\n`;
        });
        contexto += '\n';
      }
    }

    // 2. Buscar normativa relevante
    let normativaRelevante = '';
    if (filtrarPorNormativa) {
      normativaRelevante = 'NORMATIVA APLICABLE:\n- Código Penal Uruguayo\n- Constitución de la República\n- Leyes específicas según materia\n\n';
    }

    // 3. Construir prompt completo
    const promptCompleto = `${contexto}${normativaRelevante}CONSULTA: ${consulta}\n\nComo juez de derecho uruguayo, analiza la consulta y emite un veredicto basado en la normativa y jurisprudencia vigente.`;

    // 4. Obtener respuesta del modelo
    const respuesta = await chat(promptCompleto);

    // 5. Estructurar veredicto
    const veredicto = {
      id: Date.now().toString(),
      consulta,
      respuesta,
      fecha: new Date().toISOString(),
      modeloUsado: modelo,
      usóHistorial: usarHistorial,
      filtróNormativa: filtrarPorNormativa,
      confianza: calcularConfianza(respuesta, consulta)
    };

    // 6. Guardar en historial si es relevante
    if (veredicto.confianza > 0.7) {
      guardarCaso({
        materia: determinarMateria(consulta),
        hechos: consulta,
        veredicto: respuesta,
        normativa: [],
        fuente: 'modelo-inferencia'
      });
    }

    return veredicto;
  } catch (error) {
    console.error('Error en procesamiento de consulta:', error);
    return {
      id: Date.now().toString(),
      consulta,
      error: error.message,
      fecha: new Date().toISOString(),
      modeloUsado: modelo
    };
  }
}

/**
 * Calcula la confianza en la respuesta basada en varios factores
 * @param {string} respuesta - Respuesta del modelo
 * @param {string} consulta - Consulta original
 * @returns {number} Puntuación de confianza (0-1)
 */
function calcularConfianza(respuesta, consulta) {
  let confianza = 0.5;

  if (respuesta.length > 50) confianza += 0.2;
  
  const palabrasLegales = ['ley', 'norma', 'jurisprudencia', 'derecho', 'artículo', 'código'];
  const tieneTerminosLegales = palabrasLegales.some(palabra => 
    respuesta.toLowerCase().includes(palabra)
  );
  if (tieneTerminosLegales) confianza += 0.2;

  if (respuesta.length > 200) confianza += 0.1;

  return Math.min(confianza, 1);
}

/**
 * Determina la materia legal de una consulta
 * @param {string} consulta - Consulta del usuario
 * @returns {string} Materia detectada
 */
function determinarMateria(consulta) {
  const consultaLower = consulta.toLowerCase();
  
  if (consultaLower.includes('laboral') || consultaLower.includes('trabajo')) return 'Derecho Laboral';
  if (consultaLower.includes('penal') || consultaLower.includes('delito')) return 'Derecho Penal';
  if (consultaLower.includes('civil') || consultaLower.includes('contrato')) return 'Derecho Civil';
  if (consultaLower.includes('familia') || consultaLower.includes('matrimonio')) return 'Derecho de Familia';
  if (consultaLower.includes('constitucional')) return 'Derecho Constitucional';
  
  return 'Derecho General';
}

/**
 * Procesa múltiples consultas en lote
 * @param {Array} consultas - Array de consultas
 * @param {Object} opciones - Opciones comunes
 * @returns {Promise<Array>} Array de veredictos
 */
export async function procesarLote(consultas, opciones = {}) {
  const veredictos = [];
  
  for (const consulta of consultas) {
    const veredicto = await procesarConsulta(consulta, opciones);
    veredictos.push(veredicto);
    
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  return veredictos;
}