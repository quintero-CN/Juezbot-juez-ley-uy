/**
 * Script de verificación del sistema Juez Ley Uruguay
 * Verifica integridad de módulos, rutas y dependencias
 *
 * v1.1 — Convertido a ESM: package.json declara "type":"module", así que
 * `require` no existe aquí. Se usan import y el chequeo de módulo principal
 * por import.meta.url. La lógica es idéntica a la versión CommonJS.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Rutas de los archivos principales
const ARCHIVOS_PRINCIPALES = [
  'index.html',
  'js/app.js',
  'js/api.js',
  'js/inference.js',
  'js/importador.js',
  'js/busqueda.js',
  'js/casos.js',
  'js/rag.js',
  'js/motorLocal.js',
  'js/tts.js',
  'server.js',
  'servidor/nucleo.cjs',
  'servidor/proveedores.cjs',
  'exe/servidor.cjs',
  'leyes/busqueda.json',
  'leyes/textos.json',
  'leyes/cobertura.json',
  'styles.css',
  'package.json',
  'README.md'
];

// Módulos esperados y sus exportaciones
const MODULOS_ESPERADOS = {
  'js/api.js': ['chat'],
  'js/inference.js': ['CONFIG', 'consultarIA', 'procesarConsulta', 'procesarLote'],
  'js/importador.js': ['procesarZip', 'extraerTextoDocx', 'procesarLey'],
  'js/busqueda.js': ['buscarLeyes', 'obtenerTipos', 'obtenerAnios'],
  'js/casos.js': ['obtenerTodosLosCasos', 'guardarCaso', 'buscarCasos', 'obtenerCasoPorId'],
  'js/rag.js': ['cargarTextos', 'buscar', 'contextoLegal', 'resumenIndice'],
  'js/motorLocal.js': ['NOMBRE_MOTOR', 'responderExtractivo', 'modeloLocalDisponible'],
  'js/tts.js': ['hablar', 'detener', 'crearBotonEscucha']
};

// Módulos CommonJS (servidor y .exe): se comprueba que exporten el núcleo.
const MODULOS_CJS = {
  'servidor/nucleo.cjs': ['crearApp', 'crearBuscador', 'iniciar'],
  'servidor/proveedores.cjs': ['consultar', 'listarModelos', 'catalogo'],
  'exe/servidor.cjs': ['main', 'raizApp']
};

/**
 * Verifica si un archivo existe y tiene contenido
 */
function verificarArchivo(ruta) {
  try {
    ruta = path.isAbsolute(ruta) ? ruta : path.join(__dirname, ruta);
    if (!fs.existsSync(ruta)) {
      return { ok: false, error: 'No existe' };
    }

    const stats = fs.statSync(ruta);
    if (stats.size === 0) {
      return { ok: false, error: 'Vacío' };
    }

    return { ok: true, size: stats.size };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

/**
 * Verifica las exportaciones de un módulo JavaScript
 */
function verificarModulo(ruta, exportacionesEsperadas) {
  try {
    ruta = path.isAbsolute(ruta) ? ruta : path.join(__dirname, ruta);
    const contenido = fs.readFileSync(ruta, 'utf8');

    // Verificar exportaciones esperadas
    const exportacionesEncontradas = [];
    exportacionesEsperadas.forEach(exp => {
      // Reconoce las cuatro formas reales de exportar un símbolo.
      const formas = [
        `export ${exp}`,
        `export const ${exp}`,
        `export function ${exp}`,
        `export async function ${exp}`
      ];
      if (formas.some(f => contenido.includes(f))) {
        exportacionesEncontradas.push(exp);
      }
    });

    return {
      ok: exportacionesEncontradas.length === exportacionesEsperadas.length,
      esperadas: exportacionesEsperadas,
      encontradas: exportacionesEncontradas,
      faltantes: exportacionesEsperadas.filter(exp => !exportacionesEncontradas.includes(exp))
    };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

/**
 * Ejecuta la verificación completa
 */
function ejecutarVerificacion() {
  console.log('🔍 Iniciando verificación del sistema Juez Ley Uruguay...\n');

  let resultados = {
    archivos: {},
    modulos: {},
    errores: [],
    advertencias: []
  };

  // Verificar archivos principales
  console.log('📁 Verificando archivos principales...');
  ARCHIVOS_PRINCIPALES.forEach(ruta => {
    const resultado = verificarArchivo(ruta);
    resultados.archivos[ruta] = resultado;

    if (!resultado.ok) {
      resultados.errores.push(`❌ ${ruta}: ${resultado.error}`);
    } else {
      console.log(`✅ ${ruta}: ${resultado.size} bytes`);
    }
  });

  // Verificar módulos y exportaciones
  console.log('\n🔧 Verificando módulos y exportaciones...');
  Object.entries(MODULOS_ESPERADOS).forEach(([ruta, exportaciones]) => {
    const resultado = verificarModulo(ruta, exportaciones);
    resultados.modulos[ruta] = resultado;

    if (resultado.ok) {
      console.log(`✅ ${ruta}: todas las exportaciones presentes`);
    } else {
      const faltantes = resultado.faltantes || [];
      const mensaje = `❌ ${ruta}: faltan exportaciones ${faltantes.join(', ')}`;
      resultados.errores.push(mensaje);
    }
  });

  // Verificar estructura de directorios
  console.log('\n🗂️ Verificando estructura de directorios...');
  const directoriosEsperados = ['js', 'css', 'assets'];
  directoriosEsperados.forEach(dir => {
    const rutaDir = path.isAbsolute(dir) ? dir : path.join(__dirname, dir);
    if (fs.existsSync(rutaDir)) {
      console.log(`✅ ${dir}/: directorio presente`);
    } else if (dir === 'css') {
      // Los estilos viven en styles.css: la carpeta css/ ya no existe y no
      // es un requisito. No cuenta como error.
      console.log(`ℹ️ ${dir}/: no se usa (estilos en styles.css)`);
      return;
    } else {
      const mensaje = `❌ ${dir}/: directorio faltante`;
      resultados.advertencias.push(mensaje);
    }
  });

  // Verificar módulos CommonJS del servidor
  console.log('\n🖥️ Verificando servidor y ejecutable...');
  Object.entries(MODULOS_CJS).forEach(([ruta, simbolos]) => {
    let contenido = '';
    try {
      contenido = fs.readFileSync(path.join(__dirname, ruta), 'utf8');
    } catch {
      contenido = '';
    }
    const faltantes = simbolos.filter((sim) => !contenido.includes(sim + '(') && !contenido.includes(sim + ':') && !contenido.includes(sim + ' ='));
    if (contenido && faltantes.length === 0) {
      console.log(`✅ ${ruta}: exporta ${simbolos.join(', ')}`);
    } else {
      const mensaje = `❌ ${ruta}: faltan ${faltantes.join(', ') || 'contenido'}`;
      console.log(mensaje);
      resultados.errores.push(mensaje);
    }
  });

  // Verificar el índice IMPO: esquema 2 (términos por palabra) y coherencia.
  console.log('\n📚 Verificando índice IMPO...');
  try {
    const rutaIndice = path.join(__dirname, 'leyes', 'busqueda.json');
    const rutaTextos = path.join(__dirname, 'leyes', 'textos.json');
    const rutaCobertura = path.join(__dirname, 'leyes', 'cobertura.json');

    const indice = JSON.parse(fs.readFileSync(rutaIndice, 'utf8'));
    if (indice.esquema !== 2) {
      throw new Error('esquema ' + indice.esquema + ' (se espera 2: términos por palabra). Ejecutá: npm run indices');
    }
    const palabras = Object.keys(indice.terminos).filter((k) => !/^\d+$/.test(k));
    if (!palabras.length) throw new Error('sin términos de texto. Ejecutá: npm run indices');
    if (!indice.terminos['hurto'] || !indice.terminos['despido']) {
      throw new Error('faltan términos clave (hurto/despido). Ejecutá: npm run indices');
    }
    const textos = JSON.parse(fs.readFileSync(rutaTextos, 'utf8'));
    if (!Array.isArray(textos) || textos.length !== indice.totalDocs) {
      throw new Error('textos.json (' + (Array.isArray(textos) ? textos.length : '?') + ') no coincide con ' + indice.totalDocs + ' fragmentos');
    }
    const cobertura = JSON.parse(fs.readFileSync(rutaCobertura, 'utf8'));
    if (!Array.isArray(cobertura.leyes) || cobertura.leyes.length < 1000) {
      throw new Error('cobertura.json sin el listado completo de leyes');
    }
    console.log(`✅ leyes/busqueda.json: esquema 2 · ${indice.totalDocs.toLocaleString('es-UY')} fragmentos · ${palabras.length.toLocaleString('es-UY')} palabras`);
    console.log(`✅ leyes/textos.json: ${textos.length.toLocaleString('es-UY')} textos`);
    console.log(`✅ leyes/cobertura.json: ${cobertura.leyes.length.toLocaleString('es-UY')} leyes`);
  } catch (e) {
    const mensaje = '❌ Índice IMPO: ' + e.message;
    console.log(mensaje);
    resultados.errores.push(mensaje);
  }

  // Verificar que la versión coincida en todos los sitios visibles.
  console.log('\n🏷️ Verificando versión...');
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    const titulo = (html.match(/<title>[^<]*v(\d+\.\d+\.\d+)/) || [])[1];
    if (titulo !== pkg.version) {
      throw new Error('index.html dice v' + (titulo || '?') + ' y package.json dice ' + pkg.version);
    }
    const lock = JSON.parse(fs.readFileSync(path.join(__dirname, 'package-lock.json'), 'utf8'));
    if (lock.version !== pkg.version) {
      throw new Error('package-lock.json dice ' + lock.version + ' y package.json dice ' + pkg.version);
    }
    console.log('✅ Versión alineada en package.json, package-lock.json e index.html: v' + pkg.version);
  } catch (e) {
    const mensaje = '❌ Versión: ' + e.message;
    console.log(mensaje);
    resultados.errores.push(mensaje);
  }

  // Resumen final
  console.log('\n📊 Resumen de verificación:');
  console.log(`Archivos verificados: ${Object.keys(resultados.archivos).length}`);
  console.log(`Errores: ${resultados.errores.length}`);
  console.log(`Advertencias: ${resultados.advertencias.length}`);

  if (resultados.errores.length > 0) {
    console.log('\n❌ Errores encontrados:');
    resultados.errores.forEach(error => console.log(error));
  }

  if (resultados.advertencias.length > 0) {
    console.log('\n⚠️ Advertencias:');
    resultados.advertencias.forEach(advertencia => console.log(advertencia));
  }

  if (resultados.errores.length === 0) {
    console.log('\n🎉 ¡Verificación exitosa! El sistema está listo para operar.');
    process.exit(0);
  } else {
    console.log('\n🚨 Se encontraron errores críticos. El sistema no puede operar.');
    process.exit(1);
  }
}

// Ejecutar verificación si se invoca directamente (equivalente ESM de require.main === module)
const invocadoDirectamente =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (invocadoDirectamente) {
  ejecutarVerificacion();
}

export {
  ejecutarVerificacion,
  verificarArchivo,
  verificarModulo
};
