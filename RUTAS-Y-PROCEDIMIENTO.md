# RUTAS Y PROCEDIMIENTO — CerebróNico

> **Creador: Mario Nicolás Quintero — Montevideo, Uruguay.**
> DERECHO/JURISPRUDENCIA-UY · Tribunal Virtual Uruguay · v1.2.0

> Copia de trabajo. El documento completo está en `C:\Cerebronico\RUTAS-Y-PROCEDIMIENTO.md`.

## Las tres raíces

| Ruta | Qué es | ¿Se escribe? |
|---|---|---|
| `C:\Users\BirdBox\Downloads\CerebroNico-IDE-v1.0.20` | Instalación del IDE | NO (se regenera con `npm run build`) |
| `C:\Cerebronico` | Raíz de datos: carpetas de proyecto y estado | Solo carpetas de proyecto |
| `C:\Cerebronico\juez-ley-uy` | **La obra servida** | SÍ |

## Regla única

> Toda obra vive en `C:\Cerebronico\<proyecto>\`. El :3500 sirve exactamente esa
> carpeta. Nada más escribe en la raíz de datos.

## Puertos

- **3000** → IDE. Nunca un proyecto.
- **3500** → sandbox estático (sirve una sola carpeta).
- **4100** → servidor propio de este proyecto (`node server.js`).
- 5000 puente PC · 5100 memoria · 5102 creador · 5103 cerebro · 11434 Ollama.

## Procedimiento

1. `abrir_proyecto {"nombre":"..."}` → devuelve la carpeta exacta.
2. `contexto_rutas` → comprobar que «Proyecto ABIERTO» y «Se sirve en :3500» coinciden.
3. Escribir `PLAN.md` con casillas y recuento (`2/4 archivos`).
4. Escribir el **conjunto completo** de archivos del tipo de proyecto.
5. `previsualizar_sitio` o «Arrancar ahora».
6. Verificar: `GET :3500/__cn_info` → `raizEfectiva` debe ser la carpeta donde escribiste.

## Diagnóstico rápido

| Síntoma | Causa | Arreglo |
|---|---|---|
| El preview enseña otra cosa | El :3500 sirve otra carpeta | `GET /__cn_info` |
| Pantalla en blanco | Falta un archivo | Completar según `PLAN.md` |
| La app aparece en :3000 al reiniciar | El proyecto escucha en 3000 | Mover a 4100 |
| «Nunca contesta» | Trabajo pesado en el primer request | Precalcular al arrancar |
| ECONNREFUSED 3500 | Sandbox no arrancado | «Arrancar ahora» |
| ECONNREFUSED 3000 | Proceso del IDE caído | `npm run dev` |

## Estado de este proyecto

- `server.js` → puerto **4100** (antes 3000, pisaba el IDE).
- :3500 sirve `C:\Cerebronico\juez-ley-uy` (antes servía la raíz de datos).
- `index.html` es la app real (antes un placeholder de 16 líneas).
- `verificar.js` en ESM; `npm run validar` verde.
- BM25 se construye al cargar el índice (antes: 39 s dentro del primer request).
