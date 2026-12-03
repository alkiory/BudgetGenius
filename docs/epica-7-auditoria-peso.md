# Auditoría de peso — épica 7 (7.1)

Medición del build actual para priorizar las optimizaciones de 7.2 (cliente),
7.3 (servidor) y 7.4 (esqueletos/lazy). **No cambia código.**

**Fecha:** 3 de diciembre de 2026
**Rama:** `feature/mykin-27-7-1-auditoria-de-bundle-weight-y-diagnos`
**Build medido:** `vite build` de producción + `vite-bundle-visualizer` (raw-data)
para atribuir módulos. Tamaños de chunk del `dist/` real; gzip calculado por
archivo. Sin medición de tráfico ni RUM en producción.

---

## 1. SPA: chunks reales

| Chunk | Raw | Gzip |
|---|---:|---:|
| `index` (entry) | 899 KB | 269 KB |
| `vendor-recharts` | 415 KB | 111 KB |
| `transactionPage` | 340 KB | 115 KB |
| `vendor-firebase` | 189 KB | 38 KB |
| `index.css` | 109 KB | 19 KB |
| `vendor-query` | 91 KB | 26 KB |
| `backoffice` | 68 KB | 13 KB |
| `vendor-i18n` | 58 KB | 19 KB |
| `familyPage` | 39 KB | 12 KB |
| `vendor-router` | 32 KB | 9 KB |
| `budgetsPage` | 33 KB | 9 KB |
| `vendor-redux` | 12 KB | 4 KB |
| `dashboardPage` | 14 KB | 5 KB |
| `reportsPage` | 21 KB | 6 KB |
| fuente Manrope | 24 KB | — |

Total JS del build: 2,34 MB raw, **692 KB gzip** repartidos en 47 chunks. La
entrada sigue por encima del umbral de 500 KB y Vite avisa en cada build.

**Primera carga estimada tras login** (entry + CSS + Firebase + React Query +
i18n + Redux + recharts, porque el dashboard monta gráficos): **≈ 500 KB gzip**.
Antes de login (landing del SPA) se evitan recharts y el dashboard.

## 2. De qué está hecho el entry (269 KB gzip)

Atribución aproximada por módulo, del visualizador:

| Módulo | Gzip |
|---|---:|
| `react-dom` | ~90 KB |
| Código propio (`src/`) | ~138 KB, de los cuales ~52 KB son los dos catálogos i18n |
| `@animateicons/react` | ~83 KB |
| `axios` | ~34 KB |
| `react-markdown` + micromark/mdast/hast | ~50 KB |
| `driver.js` | ~15 KB |

Los catálogos (`es.json` 94 KB, `en.json` 88 KB) se importan **los dos** en
`i18n.ts`; en gzip son 27 + 25 KB, y el entry carga ambos aunque solo se use uno.

`driver.js`, el stack de markdown, `FinnyRail`, el tour y el sidebar entran por
el layout protegido, que se importa de forma eager desde `route-config.tsx`
(`OnboardingGuard` → `MainLayout`). Por eso están en el entry y no en el chunk
de una ruta.

## 3. Hotspots priorizados

| # | Hotspot | Coste medido | Arreglo | Tarea |
|---|---|---|---:|---|
| 1 | `xlsx` importado de forma estática en `transactionPage` | **175 KB gzip** del chunk de 183 | `import()` al elegir archivo, no al abrir la página | 7.2 |
| 2 | Favicon `budgetGenius.png` | **526 KB** en cada primera visita | Reescalar a 32/180 px y servir WebP/PNG pequeño | 7.2 |
| 3 | Markdown + driver.js + tour en el entry | **~65 KB gzip** | Lazy de `FinnyRail`/markdown y del tour (cargar tras primer render o al abrir) | 7.2 / 7.4 |
| 4 | Los dos idiomas en el entry | **~25 KB gzip** evitables | Cargar solo el idioma activo y el otro bajo demanda | 7.2 |
| 5 | Firebase inicializado en `main.tsx` | **38 KB gzip** en el arranque | Inicializar en el primer uso (login social/analytics con consentimiento) | 7.2 |
| 6 | `vendor-recharts` con lodash dentro | 111 KB gzip | Lazy de los gráficos que no están above-the-fold; evaluar librería más ligera | 7.2 |
| 7 | `@animateicons/react` | 83 KB gzip | Investigar imports por icono; el barrel ya es granular, así que el coste viene del runtime de animación | 7.2 |
| 8 | `nginx.conf` sin `gzip` | Entry 899 KB servido sin comprimir | `gzip on` + `gzip_static` para JS/CSS/JSON | 7.3 |

Notas:

- **`xlsx`**: en `reportsPage` solo aparece el nombre de archivo, no la librería;
  el peso está en la página de transacciones. Es el ahorro más grande y de menor
  riesgo de toda la épica.
- **Favicon**: 526 KB para un icono de 32 px. No bloquea el render, pero es la
  descarga individual más grande del sitio y la primera que pide el navegador.
- **Recharts**: el dashboard monta `expense-categories`, que importa recharts;
  por eso el chunk se carga al entrar, no al abrir informes.
- **Animaciones**: no se propone sustituir iconos (regla de diseño del repo),
  solo medir si algún icono poco usado puede vivir en un chunk de página.

## 4. Landing: los números de la épica están desfasados

| Recurso | Raw | Gzip |
|---|---:|---:|
| CSS | 25 KB | 6 KB |
| JS | 77 KB | 25 KB |
| Total `dist` | 820 KB | — |

No hay CSS de 248 KB ni JS de 79 KB: la landing actual pesa bastante menos. Las
imágenes WebP repetidas (`presentation_dashboard` en seis anchos, `finny` en
varias) son **variantes responsive de Astro**, no duplicados accidentales. El
`finny.webp` de `public/` (28 KB) se usa como `og:image` con URL estable, así que
también se queda. La landing no necesita optimización de peso en esta épica.

## 5. Servidor y arranque (para 7.3)

- `apps/api/dist` = **3,9 MB**; el JS mayor es un controlador de 23 KB.
- `Dockerfile` parte de `node:20` completo e instala **todo** el workspace
  (incluye dependencias del webClient).
- `CMD` ejecuta `premigration:run` (crea esquema) + `migration:run` + arranque:
  todas las migraciones se comprueban en cada boot antes de escuchar.
- El script `start` vuelve a compilar (`pnpm build`) antes de migrar; en Docker
  no se usa, pero un arranque manual sí paga el build.
- `nginx.conf` cachea `/_astro/` y `/app/assets/` un año con `immutable`, pero
  **no activa gzip**: en despliegue con nginx, el entry viaja a 899 KB en vez de
  269 KB. Firebase Hosting comprime por su cuenta.
- No hay offload de PDF/Excel: la generación ocurre en el request (revisar en
  7.3 si merece la pena moverla).

## 6. Qué NO se ha hecho

- No se tocó código ni configuración.
- No hay mediciones de campo (LCP/INP) ni de tráfico; la primera carga es una
  estimación a partir de los chunks que importa el dashboard.
- El visualizador atribuye tamaños por módulo de forma aproximada; los totales
  por chunk salen del `dist/`.
- No se auditó el APK: el bundle de Capacitor usa los mismos chunks, pero el
  arranque nativo añade su propio coste.
