# PLAN — juez-ley-uy (fuente de edición)

> Copia de la hoja de ruta. La servida está en `C:\Cerebronico\juez-ley-uy\PLAN.md`.
> `[x]` = hecho y **VERIFICADO POR EJECUCIÓN**. `[ ]` = pendiente.

## Raíz única — CERRADA

| Rol | Ruta |
|---|---|
| Fuente de edición (esta) | `C:\Cerebronico\.proyectos\juez-ley-uy` |
| Espejo servido por :3500 | `C:\Cerebronico\juez-ley-uy` |
| IDE (nunca sirve obra) | `:3000` |
| Puerto propio del proyecto | `:4100` |

Procedimiento completo: `C:\Cerebronico\RUTAS-Y-PROCEDIMIENTO.md`.

## Hecho y verificado

- [x] `server.js` — puerto 3000 → **4100** (ya no pisa al IDE)
- [x] `verificar.js` — convertido a **ESM** (`import` en vez de `require`)
- [x] `verificar.js` — rutas relativas ancladas a `__dirname`
- [x] `verificar.js` — detector de exports arreglado (`export function` incluido)
- [x] `npm run validar` → **VERDE**: 9 archivos, 5 módulos, 0 errores
- [x] Proyecto sincronizado al espejo: 6.570 archivos, 172,2 MB
- [x] `:3500` sirve la app real — `GET /__cn_info` → `raizEfectiva: C:\Cerebronico\juez-ley-uy`, `duplicados: []`
- [x] `GET /` devuelve `<title>Tribunal Virtual Uruguay — Juez / Ley</title>`
- [x] `styles.css` → 200 · `js/app.js` → 200
- [x] Placeholder respaldado en `index.placeholder.bak.html`
- [x] `.cn-proyecto.json` desambiguado en las dos carpetas (fuente / espejo)
- [x] `RUTAS-Y-PROCEDIMIENTO.md` — rutas y procedimiento crear → plan → escribir → servir → verificar

## Pendiente — decisiones del usuario

- [ ] `_prueba_entrega/` — duplica el proyecto entero con su `node_modules`. *(borra: requiere OK)*
- [ ] 114 `.txt` de menos de 200 bytes — descargas fallidas guardadas como norma. *(borra: requiere OK)*
- [ ] Duplicados `ley-NNNNN` / `leyes-NNNNN` — la misma norma con dos nombres. *(borra: requiere OK)*
- [ ] `css/` y `assets/` — el validador los pide y no existen. O se crean o se quitan del contrato.
- [ ] Arranque en frío ~35 s — `cargarIndice()` re-parsea 6.510 TXT ignorando `leyes/busqueda.json`. Cachear.

## Progreso

**13/18 tareas hechas.** Quedan 5: tres de limpieza (necesitan OK porque borran),
una de contrato y una de rendimiento.
