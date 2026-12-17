# ⚖️ Juez Ley UY — chat legal con la normativa uruguaya

> **DERECHO/JURISPRUDENCIA-UY · Tribunal Virtual Uruguay**  
> Consulta leyes uruguayas reales (IMPO), cítalas con su artículo y conversa con la IA que elijas.
> Hecho en Montevideo, Uruguay, por **Mario Nicolás Quintero**.

**Versión 1.2.1** · Windows / Linux / macOS · Node ≥ 18 · interfaz en un solo archivo, sin frameworks

---

## ¿Qué es?

Una aplicación de escritorio/navegador que **indexa 6.510 leyes uruguayas**
(115.002 fragmentos de artículos) y las pone a disposición de un chat con
inteligencia artificial. La app **no inventa derecho**: busca los artículos
reales en el índice local, los cita y se los entrega al modelo que vos elijas
—o a un motor local sin claves— para que responda sobre esa base.

Funciona **sin internet** una vez instalada: las leyes, los índices, las
dependencias, el motor OCR y hasta Node.js viajan dentro del instalador.

## ✨ Qué trae

| | |
|---|---|
| 📚 **Corpus real** | 6.510 leyes `.txt` descargadas de IMPO + índice invertido (`busqueda.json`, `textos.json`) |
| 💬 **Chat con IA** | 15 proveedores: Gemini, OpenAI, Anthropic, **Z.ai (GLM)**, Groq, Mistral, DeepSeek, OpenRouter, xAI, Together, Fireworks, Cerebras, Ollama, endpoint propio y motor local sin claves |
| 📎 **Adjuntos** | Arrastrá o elegí archivos: texto, **Word (.docx)**, **Excel (.xlsx)**, **OpenDocument (.odt)**, **PDF**, **ZIP** (hasta dentro) y **fotos o escaneos** |
| 🔍 **OCR propio** | Las imágenes y los PDF escaneados se leen con **Tesseract** (español + inglés) en tu máquina, sin nube: cualquier modelo, hasta uno sin visión, recibe el texto |
| 🔗 **Citas** | Cada respuesta se apoya en artículos concretos, con su ley y su artículo |
| 🎙️ **Voz** | Lectura en voz alta con las voces del sistema |
| 🧩 **Encuentra el servidor solo** | La app detecta el servidor local en los puertos 4100–4109 aunque la abras desde otra página |
| 🖥️ **Instalador único** | `JuezLeyUY-Setup-1.2.1.exe` (139 MB): app + leyes + índices + `node_modules` + `node.exe` + lanzador |

## 🚀 Arranque rápido

```bash
git clone https://github.com/quintero-CN/Juezbot-juez-ley-uy.git
cd Juezbot-juez-ley-uy
npm install
npm start          # servidor local en http://127.0.0.1:4100
```

Abrí `http://127.0.0.1:4100/` en el navegador. En la app pulsá
**🔑 Proveedores y API Key**, elegí tu proveedor, pegá tu clave y ya podés
preguntar. La clave se guarda **sólo en tu navegador** (localStorage); las
peticiones salen por el servidor local, así que Z.ai, Anthropic y OpenAI
funcionan aunque su API bloquee CORS.

Si el corpus o los índices faltaran:

```bash
npm run indices    # reconstruye busqueda.json, textos.json y cobertura.json
```

## 📥 Descargar el paquete ya armado (desde el repositorio)

El repositorio trae la entrega completa **dividida en 4 partes** en
`dist/entrega/` (un solo archivo de 74 MB no entra en el alojamiento):

| Parte | Archivo | Tamaño |
|---|---|---|
| 1 | `.001juez-ley-uy-completo_2.zip` | 20,9 MB |
| 2 | `.002juez-ley-uy-completo_2.zip` | 20,9 MB |
| 3 | `.003juez-ley-uy-completo_2.zip` | 20,9 MB |
| 4 | `004juez-ley-uy-completo_2.zip` | 10,9 MB |

⚠️ Los tres primeros **empiezan con punto**: si tu sistema los oculta, activá
«mostrar archivos ocultos». Descargá las 4 en la misma carpeta y unilas **en
orden**:

```bat
copy /b .001juez-ley-uy-completo_2.zip + .002juez-ley-uy-completo_2.zip + .003juez-ley-uy-completo_2.zip + 004juez-ley-uy-completo_2.zip juez-ley-uy.zip
```

En Linux / macOS:

```bash
cat .001juez-ley-uy-completo_2.zip .002juez-ley-uy-completo_2.zip \
    .003juez-ley-uy-completo_2.zip 004juez-ley-uy-completo_2.zip > juez-ley-uy.zip
```

Al abrir ese ZIP aparece **`juez-ley-uy-completo.zip`**: descomprimilo y ya
tenés la app con las 6.510 leyes, los índices y el OCR. Después:

```bash
npm install      # en una máquina nueva: el paquete viaja sin node_modules
npm start        # http://127.0.0.1:4100/
```

Desde esa misma carpeta se genera el instalador con `npm run instalador`.

## 📦 Instalador de Windows (.exe)

Un solo archivo que instala todo y queda listo sin internet ni Node aparte:

```bash
npm run instalador        # → dist/instalador/JuezLeyUY-Setup-1.2.1.exe
```

Doble clic → ventana con carpeta destino, accesos directos (Escritorio y Menú
Inicio) y barra de progreso. Modo silencioso:

```bat
JuezLeyUY-Setup-1.2.1.exe /S /D="C:\JuezLeyUY" /NOLNK /NOABRIR
```

Al instalar quedan: la app, las 6.510 leyes, los índices, `node_modules`,
`node.exe`, el OCR (`servidor/tessdata`), el lanzador **`JuezLeyUY.exe`** y un
`Desinstalar.cmd`. El lanzador arranca el servidor, espera a que el índice
cargue y abre el navegador en `http://127.0.0.1:4100/`.

Para verificar el ejecutable sin ejecutarlo:

```bash
npm run instalador:probar   # lee el .exe por dentro: 19 comprobaciones
```

## 🤖 Proveedores y modelos

Un solo botón, **🔑 Proveedores y API Key**, reúne todos los proveedores.

- La clave se guarda **sólo en este navegador** (localStorage) y nunca se
  escribe en disco ni en consola.
- El campo **URL base** permite planes distintos (por ejemplo Z.ai Coding),
  proxies y servidores propios tipo LM Studio o vLLM.
- **Z.ai** deja elegir entre `glm-4.6`, `glm-4.5-flash`, `glm-4.5`,
  `glm-4.5-air`, `glm-4.5-x`, `glm-4-plus`, `glm-4-flash`. Los modelos GLM
  4.5/4.6 «piensan» antes de contestar: la app pide `thinking: disabled` para
  los flash y, si el endpoint lo rechaza, reintenta limpio.
- **Google Gemini** lista su catálogo real completo (todas las páginas) con los
  modelos gratuitos primero.
- Los modelos con modo «pensar» pueden tardar minutos: el chat muestra
  «Consultando… 12 s» en vivo y el plazo es de **180 s**, ampliable con
  `set LLM_TIMEOUT_MS=300000` antes de `npm start`.

## 🧪 Validación

```bash
npm run validar            # archivos, exportaciones, índice, versión (0 errores)
npm run build              # sintaxis de scripts y dependencias (66 comprobaciones)
npm run contrato           # 19 criterios de aceptación
npm run adjuntos           # extractor de adjuntos + HTTP (70/70)
npm run chat               # layout del chat, plazos y Z.ai (25/25)
npm run ocr                # motor OCR con imágenes y PDF reales (30/30)
npm run cierre             # estructura, CORS y servidor local (14/14)
npm run instalador:probar  # el .exe por dentro (19/19)
```

## 🗂️ Estructura

```
index.html                 interfaz (una sola página, sin frameworks)
styles.css                 estilos (contraste alto, sin scroll horizontal)
js/app.js                  chat, panel de proveedores, adjuntos, historial
js/api.js                  catálogo de proveedores y llamadas al servidor
js/adjuntos.js             extractor en el navegador (texto, RTF, DOCX, ZIP, PDF…)
js/rag.js                  búsqueda en el índice desde el navegador
js/servidor.js             encuentra el servidor local (4100–4109)
js/motorLocal.js           motor extractivo y Ollama local
js/tts.js                  lectura en voz alta
servidor/nucleo.cjs        express: estáticos, /api/buscar, /api/salud, /api/llm/*
servidor/proveedores.cjs   puente HTTP con cada proveedor de IA
servidor/adjuntos.cjs      extracción robusta (jszip, mammoth, PDF, OCR)
servidor/ocr.cjs           Tesseract.js local (español + inglés)
scripts/exe/               lanzador.cs e instalador.cs (compilados con csc.exe)
scripts/instalador.mjs     arma el JuezLeyUY-Setup-<versión>.exe
leyes/                     corpus .txt + índices (busqueda, textos, cobertura)
```

## ⚖️ Aviso

El corpus normativo pertenece al **IMPO** (impo.com.uy). Esta herramienta sólo
lo consulta y lo cita. **Verificá siempre la norma vigente en la fuente
oficial.** Las respuestas de un modelo de IA pueden equivocarse: el valor de
esta app es que las apoya en artículos reales y que podés abrir la ley citada.

El OCR puede confundir caracteres (siempre avisa que la imagen se leyó con
OCR): revisá el texto si el documento es crítico.

## 📸 Capturas

| | | |
|---|---|---|
| **🤖 Interfaz de chat** | **💬 Chat en funcionamiento** | **📎 Adjuntos y OCR** |
| <img src="assets/capturas-reducidas/captura-20261217-033344.png" width="400" alt="Interfaz de chat"> | <img src="assets/capturas-reducidas/captura-20261217-033422.png" width="400" alt="Chat en funcionamiento"> | <img src="assets/capturas-reducidas/captura-20261217-033529.png" width="400" alt="Adjuntos y OCR"> |
| Selector de proveedores y panel de configuración | Consulta legal con respuesta del modelo GLM | Botón para subir documentos y reconocimiento de texto |
| [Ver original](assets/subidas/captura-20261217-033344.png) | [Ver original](assets/subidas/captura-20261217-033422.png) | [Ver original](assets/subidas/captura-20261217-033529.png) |

| **⚙️ Instalador .exe** |
|---|
| <img src="assets/capturas-reducidas/captura-20261217-033602.png" width="400" alt="Instalador .exe"> |
| Instalador con todas las leyes y dependencias incluidas |
| [Ver original](assets/subidas/captura-20261217-033602.png) |

**📋 Galería completa**: [Ver todas las capturas (26)](assets/capturas-reducidas/index.html)  
*Las imágenes están reducidas a 800x450 para ahorrar espacio; hacé clic en "Ver original" para verlas en 1366x768.*

**Dentro de la app**: la pestaña **«Capturas»** del menú muestra la galería completa embebida (miniaturas medianas); al hacer clic en una se abre en grande en un visor sin salir de la aplicación. Se regeneran con `npm run capturas` (lee `assets/subidas/` y escribe las reducidas + la galería).

## 📄 Licencia

MIT © Mario Nicolás Quintero, Montevideo, Uruguay.
