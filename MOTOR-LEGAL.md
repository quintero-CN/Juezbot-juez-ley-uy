# Motor legal — cómo funciona y qué cubre

> **Creador: Mario Nicolás Quintero — Montevideo, Uruguay.**
> DERECHO/JURISPRUDENCIA-UY · Tribunal Virtual Uruguay · v1.2.1

## Qué es

Un índice local de normativa uruguaya descargada de IMPO, consultado por el chat
antes de cada pregunta. El modelo no "sabe" derecho uruguayo: recibe los
artículos reales en el prompt y los cita.

## Arquitectura

```
IMPO (impo.com.uy)
   │  scripts/ingesta-masiva.mjs  (enumera números de ley)
   ▼
leyes/ley-<numero>-<año>.txt      (texto plano, un archivo por ley)
   │  scripts/reindexar-todo.mjs  (parte por "Artículo N")
   ▼
leyes/indice.json                 (fragmentos + metadatos)
   │  js/rag.js                   (BM25, índice invertido)
   ▼
js/api.js → prompt con artículos → proveedor de IA
```

## Por qué enumerar y no recorrer un índice

IMPO **no tiene API pública** (verificado: `/wp-json/` devuelve 403) ni un
listado navegable de leyes (`/bases/` es una página comercial). La única vía
es conocer la URL: `/bases/leyes/<numero>-<año>`.

Por eso el ingestor **prueba números** y descubre el año por proximidad: el año
de publicación crece con el número de ley, así que se estima desde el último
acierto y se afina con un barrido corto.

## Scripts

| Script | Qué hace |
|---|---|
| `ingesta-masiva.mjs` | Enumera leyes de IMPO en paralelo. Reanudable. |
| `reindexar-todo.mjs` | Convierte los `.txt` en `indice.json`. Sin red. |
| `cobertura.mjs` | Informa qué hay indexado y qué porcentaje cubre. |
| `extractor-impo.mjs` | Extrae artículos del HTML de IMPO por estructura. |
| `probar-buscador.mjs` | Prueba el RAG con consultas reales. |

### Uso

```bash
# Bajar leyes (reanudable)
node scripts/ingesta-masiva.mjs --desde=1 --hasta=20500 --paralelo=6 --reanudar

# Reconstruir el índice
node scripts/reindexar-todo.mjs

# Ver cobertura real
node scripts/cobertura.mjs

# Probar el buscador
node scripts/probar-buscador.mjs
```

## Formato de los archivos

Cada `ley-<numero>-<año>.txt` empieza con el título y sigue con los artículos
en texto plano:

```
Ley N° 19978
============

Artículo 1 (Concepto).- A los efectos de la presente ley...
Artículo 2 (Ámbito de aplicación).- ...
```

## Codificación

IMPO sirve **ISO-8859-1**, no UTF-8. El ingestor decodifica con `latin1` y
guarda en UTF-8. Si se decodifica mal, los acentos llegan como `�` y la palabra
`Artículo` deja de coincidir — fue un fallo real que costó 3.000 artículos.

## Límites honestos

- **No es "todo IMPO".** IMPO publica leyes, decretos, resoluciones y tratados.
  Este motor indexa **leyes** (la serie numerada). Decretos y resoluciones no.
- **El índice es una foto.** Si IMPO actualiza una ley, hay que reejecutar la
  ingesta de ese número.
- **La Constitución está completa** (art. 1 a 332 + Disposiciones Transitorias),
  pero no se verifica automáticamente contra la versión vigente de IMPO.
- **Leyes cortas sin articulado** (2 artículos) se indexan igual, pero aportan poco.

## Cobertura

Ejecuta `node scripts/cobertura.mjs` para el número real. No confíes en cifras
de memoria: cambian con cada ingesta.
