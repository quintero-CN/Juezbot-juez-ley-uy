# CerebroNico — Ecosistema de Desarrollo Autónomo e IDE Inteligente

> **CerebroNico** es un agente autónomo de ingeniería de software e IDE local de alta precisión diseñado para transformar requerimientos y entradas ambiguas en código estructurado, limpio y **ejecutable**, compensando las limitaciones de modelos ligeros con flujos de razonamiento deterministas, memoria híbrida persistente y autoevaluación continua.

---

## 🚀 Arquitectura y Puertos del Ecosistema

CerebroNico opera sobre un conjunto coordinado de servicios locales:

| Servicio | Puerto | Propósito |
|---|:---:|---|
| **IDE / Interfaz** | `3000` | Panel de control web y editor integrado |
| **Sandbox / Preview** | `3500` | Servidor en vivo del proyecto del usuario (con transform-on-serve) |
| **Puente PC / Backend** | `5000` | Puente FastAPI / workers de bajo nivel |
| **Memoria Daemon** | `5100` | Exposición de herramientas de recuperación y aprendizaje |
| **Creador Web** | `5102` | Motor generador de sitios estáticos y PWA |
| **Motor del Cerebro** | `5103` | Ingesta, consolidación de páginas mentales y recall |
| **Ollama (Local)** | `11434` | Inferencia local autónoma opcional |

---

## 🧠 Características Principales y Capacidades

### 1. Bucle de Autocorrección y Escalera de Errores
El agente no se limita a intentar lo mismo repetidamente:
- **Firma de Errores:** Normaliza excepciones (ej. `react-dom/client` vs `react-dom`) para detectar bucles instantáneamente.
- **Escalera de Recuperación:** Ante fallos persistentes, asciende de forma determinista (cambiar enfoque $\rightarrow$ diagnosticar y retroceder $\rightarrow$ reconstruir lo mínimo $\rightarrow$ bloqueo con causa raíz documentada).
- **Contrato de Aceptación:** Las tareas exigen criterios verificables antes de considerarse terminadas.

### 2. Conciencia de Artista (X10 Ponderada)
Antes de entregar cualquier obra visual o código, el motor audita la calidad mediante **10 ejes con peso y severidad**:
- *Oficio:* Terminación visual, estados completos (vacío, carga, error), accesibilidad y semántica, coherencia de sistema, intención cumplida.
- *Producto:* Responsive y encaje en móvil, feedback de interacción (`:hover`, `:focus`, transiciones), consistencia de copy (cero *lorem ipsum* o fugas), robustez de datos (cero secretos hardcodeados, validación) y rendimiento percibido (carga diferida, dimensiones).
- *Severidad:* Un secreto expuesto (`sk-...`) es un **bloqueo crítico** que impide la entrega absoluta.

### 3. Memoria Hibrida (Cerebro × Hindsight)
- **Hechos y Aprendizajes:** Almacena decisiones de diseño, patrones del proyecto y lecciones aprendidas de errores corregidos.
- **Consolidación Automática:** Agrupa y sintetiza páginas de conocimiento con bigramas temáticos sin requerir intervención manual constante.

### 4. Generador Web Avanzado (Creador de Sitios)
Capaz de forjar sitios completos, landing pages, SPAs y PWAs con:
- **9 Paletas de Color** profesionales (arena, bosque, cálido, cereza, claro, noche, océano, pizarra, violeta).
- **11 Tipos de Sitio** y **15 Bloques Modulares** (hero, características, precios, testimonios, faq, contacto, galería, equipo, pasos, etc.).
- **Gestión de Imágenes:** Inserta y valida imágenes locales, base64, SVG saneados y URLs remotas con la herramienta dedicada `insertar_imagen`.
- **Auditoría WCAG y Rendimiento:** Valida contraste de color, estructura HTML, PWA, Schema JSON-LD y preflight de rendimiento.

---

## 🛠️ Herramientas del Sistema

CerebroNico dispone de un conjunto robusto de herramientas nativas para manipular el proyecto sin intervención manual:

- **Gestión de Archivos y Workspace:** `list_files`, `read_file`, `read_file_range`, `write_file`, `edit_file`, `append_file`, `make_dir`, `delete_file`.
- **Control de Versiones:** `git_status`, `git_diff`, `git_commit`.
- **Ejecución y Pruebas:** `run_command`, `run_tests`, terminales persistentes.
- **Creador Web:** `crear_sitio`, `crear_pagina`, `crear_bloque`, `insertar_imagen`, `crear_pwa`, `crear_og_image`, `exportar_sitio_zip`, `auditar_pagina`, `auditar_contraste`.
- **Memoria y Cerebro:** `cerebro_consultar`, `cerebro_recordar`, `memory_recall`, `memory_guardar_aprendizaje`, `memory_estado`.

---

## 📋 Flujo de Trabajo y Guardrails

1. **Aduana del Árbol:** Protege el repositorio excluyendo artefactos efímeros (`node_modules/`, `.git/`, logs, secretos).
2. **Contrato Quirúrgico:** Al modificar archivos existentes, obliga al uso de ediciones quirúrgicas (`edit_file` con anclas) preservando intactas las exportaciones y la API pública.
3. **Autovalidador Fiscal:** Un juez determinista revisa que la evidencia coincida con los criterios de aceptación antes de dar luz verde.

---

## 📦 Estructura del Repositorio

```text
├── .cerebro-db/         # Base de datos de conocimiento y memoria Hindsight
├── .creador/            # Sitios generados y exportaciones ZIP
├── js/                  # Lógica frontend y scripts de soporte
├── servidor/            # Núcleo de red y proveedores HTTP/WebSocket
├── scripts/             # Automatizaciones de validación y test
├── index.html           # Punto de entrada de la interfaz de la IDE
├── server.js            # Servidor principal de control
└── CEREBRONICO-GITHUB.md # Documentación oficial del ecosistema
```

---
*Desarrollado bajo principios de autonomía determinista, cero relleno y robustez de código.*
