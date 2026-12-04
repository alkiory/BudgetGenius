# Épica 10 — Landing interactiva: auditoría y baseline (10.1)

**Fecha:** 3 de diciembre de 2026
**Rama:** `feature/mykin-33-epica-10-landing-interactiva-con-modulos` (creada desde `develop` en `3078d31`)
**Épica:** MYKIN-33 · historias 10.1–10.9
**Estado:** 10.1 cerrada en contenido. 10.2 y 10.3 implementadas en esta rama
(vanilla, sin React, con shader WebGL propio).

---

## Resumen ejecutivo

1. La landing actual es un sitio Astro estático: 7 páginas, 190 KB de peso total en
   móvil y **26,1 KB gzip de JavaScript**. Lighthouse mobile 99 / desktop 100,
   LCP 2,0 s / 0,6 s, CLS 0 / 0,025–0,051.
2. El LCP móvil lo dominan **61 KB de Playfair Display servidos desde Google
   Fonts** (dos WOFF2 de 38 KB y 23 KB, más una hoja de estilos externa en
   `fonts.googleapis.com`). Es el mayor margen de mejora y no forma parte de esta
   épica, pero condiciona el presupuesto de 10.9.
3. **Decisión de stack: módulos en vanilla, sin `@astrojs/react`.** Medido en un
   build de prueba: una isla React trivial añade **58,3 KB gzip** sobre los 26,1 KB
   actuales; el controlador vanilla equivalente no emite chunk propio. Detalle y
   método en §4.
4. El patrón ya existe en el repositorio cuatro veces (reveals, chat de Finny, FAQ
   con WAAPI, header): la landing no necesita un runtime de UI para su demo.
5. Solo dos secciones cambian de naturaleza: **Hero** (transacción + dashboard) y
   **Showcase** (familia, suscripción, tarjetas). El resto se queda como está.

---

## 1. Inventario de la landing

Páginas construidas: `/`, `/es/`, `/changelog/`, `/es/changelog/`,
`/cookie-policy/`, `/es/cookie-policy/`, `/404.html`.

| # | Sección | Componente | Qué muestra hoy | JS propio | ¿Pasa a módulo? |
|---|---|---|---|---|---|
| 1 | Header | `Header.astro` | Nav, EN/ES, tema, CTA; iconos AnimateIcons | Sí (tema + menú, inline) | No |
| 2 | Hero | `Hero.astro` | H1 en Playfair + subtítulo + 2 CTAs + `presentation_dashboard.png` eager con `fetchpriority="high"` | No (solo reveals globales) | **Sí** — 10.3 + 10.4 |
| 3 | Features | `Features.astro` | 3 tarjetas (track, Finny, metas) con icono animado al hover | No | No |
| 4 | Finny | `FinnyBlock.astro` | Imagen + chat con «typing» CSS disparado por `IntersectionObserver` | Sí (IO, ~20 líneas) | No (patrón de referencia) |
| 5 | How it works | `HowItWorks.astro` | 3 pasos estáticos | No | No |
| 6 | Showcase | `Showcase.astro` | 2 capturas: dashboard escritorio + móvil | No | **Sí** — tarjetas (10.7) |
| 7 | Security | `Security.astro` | 5 tarjetas con iconos AnimateIcons | No | No |
| 8 | Testimonials | `Testimonials.astro` | Citas con `role="list"` | No | No |
| 9 | FAQ | `Faq.astro` | `<details>` nativo + animación WAAPI de altura | Sí (WAAPI) | No |
| 10 | Download | `Download.astro` | APK resuelto en build + captura móvil + CTA final | No | No |
| 11 | Cookies | `CookieConsent.astro` | Banner de consentimiento | Sí | No |

### Capturas del estado actual

Antes de tocar nada, capturadas contra el build de `develop` en `3078d31` con el
Chromium de Playwright (1280×900, `prefers-reduced-motion: reduce` para que los
revelados no salgan a medio animar):

![Hero actual, captura del dashboard como LCP](epica-10-hero-antes.png)

![Showcase actual, dos capturas estáticas](epica-10-showcase-antes.png)

El Hero conserva esa captura porque es su elemento LCP; el Showcase es la
sección que 10.7 sustituye por módulos.

Lo que **se conserva como imagen** en toda la épica: `finny.webp`,
`create_budget_mobile.png`, `logo.webp` y el favicon. Solo se sustituyen las dos
capturas de Hero y Showcase.

### Comportamiento global ya resuelto

- `Base.astro` arma los reveals (`data-reveal` + `IntersectionObserver`) solo si
  hay JS (`class="js"` en `<html>`).
- `prefers-reduced-motion` se respeta en tres sitios: reveals, chat de Finny y FAQ.
- Iconos: `@animateicons/vanilla` registrado una vez, animados por hover del
  contenedor (`data-icon-hover`), nunca solo por la hitbox del icono.
- Tema: `data-theme` aplicado antes del primer pintado desde `localStorage`.

---

## 2. Peso actual de la página (medido)

Build de `apps/landing` (`pnpm --filter landing build`, 7 páginas, `dist` = 820 KB):

| Recurso | Crudo | Gzip | Notas |
|---|---|---|---|
| HTML `/` | 28,4 KB | 7,9 KB | `/es/`: 29,2 KB / 8,3 KB |
| CSS | 26,2 KB | 6,4 KB | Un solo archivo, `inlineStylesheets: "auto"` |
| JS | 79,1 KB | **26,1 KB** | Un chunk: AnimateIcons + reveals |
| Manrope (autoalojada) | 24,5 KB | — | WOFF2 variable, latin |
| Playfair Display (Google Fonts) | **61 KB** | — | 2 WOFF2 (38 KB + 23 KB) + CSS externa de Google |
| Imagen LCP del Hero | 22 KB (móvil) / 13 KB (escritorio) | — | `presentation_dashboard`, variantes responsive |
| Logo + favicon | 22 KB | — | `logo.webp` 11 KB, `favicon.webp` 11 KB |

Transferencia total por Lighthouse: **190 KB en móvil**, 176–177 KB en escritorio.

Observaciones que afectan al plan:

- Los dos recursos más pesados de la página son **fuentes de Google**, no el
  producto. Playfair se usa solo en el H1 del Hero, tal como exige `DESIGN.md`.
- El JS actual es un único chunk compartido por todas las páginas; cualquier
  módulo nuevo debería cargarse **solo en su sección** (`client:visible` no es
  una opción en vanilla: se usa `IntersectionObserver` antes de inicializar).
- El HTML del Hero ya reserva el espacio de la imagen con `.frame`, así que el
  poster de un módulo puede reutilizar exactamente esa caja y no introducir CLS.

---

## 3. Baseline de Lighthouse, LCP y CLS

**Método.** Lighthouse `13.7.0` (CLI) sobre `astro preview` en
`http://127.0.0.1:4321`, Chromium `151.0.0.0` headless (build de Playwright),
preset móvil por defecto (CPU 4×, red lenta) y `--preset=desktop` para escritorio.
Una pasada por configuración, sin caché previa, sin CDN ni cabeceras de producción.

| Configuración | Perf | A11y | BP | SEO | FCP | **LCP** | **CLS** | TBT | Peso |
|---|---|---|---|---|---|---|---|---|---|
| EN móvil | **99** | 100 | 100 | 100 | 1,40 s | **2,01 s** | **0** | 0 ms | 190 KB |
| ES móvil | **99** | 100 | 100 | 100 | 1,41 s | **2,02 s** | **0** | 0 ms | 191 KB |
| EN escritorio | **100** | 100 | 100 | 100 | 0,43 s | **0,57 s** | **0,025** | 0 ms | 176 KB |
| ES escritorio | **100** | 100 | 100 | 100 | 0,42 s | **0,57 s** | **0,051** | 0 ms | 177 KB |

Lectura:

- **LCP móvil 2,0 s**: el candidato es la captura del dashboard del Hero, servida
  con `loading="eager"` + `fetchpriority="high"`. Lighthouse 13 no devuelve el
  nodo LCP en este informe, así que conviene confirmarlo con el panel de
  rendimiento al arrancar 10.3. El FCP (1,40 s) llega casi a la vez que el LCP, así
  que el margen está en el arranque (fuentes y CSS), no en la imagen.
- **CLS 0 en móvil y 0,025–0,051 en escritorio**: dos desplazamientos pequeños
  (0,016 + 0,009 en EN; 0,037 + 0,014 en ES). Están por debajo del umbral de 0,1 y
  no señalan causas accionables en el informe, pero son el único margen de CLS que
  existe hoy: el presupuesto de 10.9 debe impedir que suban.
- **TBT 0 ms y Perf 99–100**: no hay margen de CPU que gastar; cualquier runtime
  nuevo se paga con el TBT móvil.

**Límites de esta medición** (declarados para no sobreinterpretar los números):

- Es laboratorio, no datos de campo (no hay CrUX). No refleja la red real de un
  visitante ni las cabeceras de Firebase Hosting/nginx.
- Una sola pasada por configuración: ±1 punto de score y ±100 ms de LCP son ruido.
- `astro preview` sirve sin compresión prenegociada ni caché de CDN; el peso real
  en producción debería ser igual o menor.
- Los informes JSON viven en `/tmp/lh/*.json` (fuera del repositorio, a propósito).

### Reverificación tras 10.2 y 10.3

Con el `TransactionModule` montado en Showcase, misma metodología, `/` en móvil:

| Métrica | Baseline | Después de 10.3 |
|---|---|---|
| Perf | 99 | **99** |
| LCP | 2,01 s | **2,02 s** |
| CLS | 0 | **0,0005** |
| TBT | 0 ms | **5 ms** |
| Peso móvil | 190 KB | **196 KB** |
| JS (gzip) | 26,1 KB | **28,4 KB** (26,1 + 2,9 del módulo) |

Intento descartado y por qué: montar el módulo en el Hero sustituyendo la captura
subió el LCP a **2,55–2,62 s** (Perf 96–97). Al desaparecer el poster, el pintado
mayor pasaba a ser el H1, que espera a Playfair bajo el throttling móvil; el panel
del módulo, al ser un bloque con texto pequeño, no competía por el LCP. Por eso
10.3 vive en Showcase y el Hero no se toca hasta 10.7, cuando el dashboard aporte
un pintado propio.

### Reverificación tras la reescritura visual del módulo

El módulo dejó de ser un formulario y pasó a ser una miniatura del dashboard (§6).
Misma metodología, build de producción, `/` en móvil:

| Métrica | Baseline | 10.3 (formulario) | 10.3 (miniatura de la app) |
|---|---|---|---|
| Perf | 99 | 99 | **99** |
| LCP | 2,01 s | 2,02 s | **2,0 s** |
| CLS | 0 | 0,0005 | **0** |
| TBT | 0 ms | 5 ms | **10 ms** |
| Peso móvil | 190 KB | 196 KB | **200 KB** |
| JS (gzip) | 26,1 KB | 28,4 KB | **29,4 KB** |

### Reverificación tras 10.4

El dashboard en vivo sustituye la captura del Hero, build de producción, `/` en
móvil:

| Métrica | Baseline | 10.4 |
|---|---|---|
| Perf | 99 | **97** |
| LCP | 2,01 s | **2,6 s** |
| CLS | 0 | **0,002** |
| TBT | 0 ms | **30 ms** |
| Peso móvil | 190 KB | **182 KB** |

El elemento LCP pasa a ser el `H1`, que espera a Playfair bajo throttling (§9), no
el panel: el dashboard no compite por el LCP y no aporta CLS. El gate de 2,5 s se
queda a 0,1 s; se mantiene el módulo en el Hero porque el candidato LCP no es el
módulo y Perf sigue en 97. Si se prefiere el gate estricto, el fallback es
devolver la captura al Hero y montar el módulo en el Showcase.

### Reverificación tras 10.5

La familia añade una sección bajo el pliegue y no toca el LCP. No se repitió
Lighthouse; la medición de Playwright del build de producción en escritorio da
CLS 0,024 (presupuesto < 0,1) y ningún desborde del panel a 1280 ni a 390.

### Reverificación tras 10.6

La suscripción añade otra sección bajo el pliegue; tampoco se repitió
Lighthouse. La medición de Playwright del build de producción da CLS 0,024 y
ningún desborde del panel a 1280 ni a 390.

### Verificación del shader WebGL

El backdrop es un shader propio, así que se comprobó contra píxeles y no a ojo. El
canvas no usa `preserveDrawingBuffer`, de modo que leerlo desde fuera no es
estable; la prueba instrumenta `drawArrays` y hace `readPixels` de un bloque 64×64
dentro de cada draw:

| Comprobación | Resultado |
|---|---|
| Con WebGL: los draws avanzan y sus huellas de píxeles cambian | 14 huellas distintas, `draws` 7 → 14 |
| Pausa: no se dibuja ni un frame más | `draws` 25 → 25 en 1,2 s |
| Reanudar: vuelve a dibujar | `draws` 25 → 31 |
| Sin WebGL: `getContext("webgl")` nulo, 0 draws, módulo intacto | 5 filas, fondo CSS `radial-gradient(...)`, 0 errores |

![Showcase con WebGL](epica-10-webgl-on.png)
![Showcase sin WebGL](epica-10-webgl-off.png)

---

## 4. Decisión: islas React o vanilla

Se midió en una copia desechable de la landing (`/tmp/probe`, fuera del
repositorio) con `@astrojs/react@7.1.9`, `react@19.0.0` y `react-dom@19.0.0`, y se
comparó el mismo comportamiento (un botón que incrementa un contador) en tres
variantes de build.

| Variante | JS que añade la página | Gzip |
|---|---|---|
| Landing actual, sin módulos | 1 chunk (AnimateIcons + reveals) | **26,1 KB** |
| Mismo contador en vanilla (`<script>` de Astro) | Ningún chunk propio: Astro lo inlinea en el HTML | ~0 |
| Mismo contador como isla React (`client:visible`) | `react-dom` 55,1 KB + `react` 2,9 KB + componente 0,4 KB | **58,3 KB** |

Datos adicionales del experimento:

- La integración emite además un chunk **huérfano** de 182,6 KB crudos / 57,4 KB
  gzip con `react-dom` que ningún HTML referencia cuando no hay islas. No se
  descarga, pero viaja en cada despliegue.
- `@astrojs/react@7.1.9` exige un peer extra, `oxc-transform-react >=0.145 <0.157`,
  además de `react`, `react-dom` y sus tipos.
- El coste de 58,3 KB es **una sola vez** (runtime compartido); cada isla
  adicional suma ~1–3 KB. Aun así, ese primer pago cae en la ruta del Hero, que es
  donde se mide el LCP.

### Recomendación: **vanilla, sin `@astrojs/react`**

Razones, en orden de peso:

1. **Los módulos son una línea de tiempo determinista**, no UI con diffing: mover
   un cursor, escribir tres campos, pulsar guardar, actualizar dos números y
   reiniciar. Eso se expresa con un `async` + `WAAPI`/CSS, sin reconciliación.
2. **El coste es 58,3 KB gzip (+223 % del JS actual)** para un beneficio que la
   landing no necesita, en la misma ruta donde está el LCP y con TBT 0 de margen.
3. **El patrón ya está en el repositorio** cuatro veces (reveals, Finny, FAQ con
   `element.animate`, header). Un módulo vanilla es el mismo tipo de archivo que
   ya se revisa y se mantiene aquí.
4. **Coherencia con el sistema de diseño**: los iconos son
   `@animateicons/vanilla`; una isla React obligaría a decidir entre el custom
   element o añadir `@animateicons/react` a la landing, que `DESIGN.md` no prevé.
5. **Fallback trivial**: sin JS el poster se queda visible porque es el
   controlador quien lo oculta; no hay hidratación que falle ni HTML que dependa
   del runtime.

**Cuándo revisar esta decisión.** Si un módulo deja de ser una demo y pasa a
tener interacción real del usuario (formularios con validación, listas editables,
estado compartido entre varios módulos), React vuelve a ser candidato. En ese
caso: una sola isla, `client:visible`, y el presupuesto de §8 como condición de
aceptación. No se adopta `framer-motion` en ninguna fase: CSS + WAAPI cubren
cursor, contadores y barras.

**Consecuencia sobre el plan anterior.** El análisis previo recomendaba islas
React «sin `framer-motion` al principio». La medición invierte esa recomendación:
10.2 no añade `@astrojs/react` ni React, y `InteractiveModule.astro` se resuelve
como componente Astro con un `<script>` por módulo.

---

## 5. Building blocks del ticket

El ticket pide reutilizar cinco componentes de referencia. **Ninguno existe en el
repositorio**: una búsqueda en todo el árbol solo los encuentra en el documento de
planificación `docs/epica-8-organizacion-solicitudes-producto.md`. Decisión para
cada uno:

| Componente | Veredicto | Por qué | Dónde queda |
|---|---|---|---|
| `AnimatedNumber` | **Reimplementar** (vanilla) | Los contadores son una necesidad real del dashboard (10.4) y de la suscripción (10.6); la referencia es React y usa `lucide-react`, prohibido por `DESIGN.md` | `apps/landing/src/lib/animate-number.ts` |
| `Skeleton` | **Descartar** | La landing no hace fetch ni tiene estados de carga: el poster sin JS ya cubre el hueco y un shimmer decorativo añadiría ruido | — |
| `ProductPreview` | **Descartar como componente** | Es un layout de kanban que no representa el producto financiero; el mini-dashboard se escribe desde cero en 10.4 con los tokens propios | — (lo sustituye `DashboardModule`) |
| `LoginHero` | **Descartar** | La landing no tiene pantalla de login y el Hero ya está resuelto con Playfair y el demo | — |
| `SessionSplash` | **Descartar** | Es la transición de arranque de la app; en la landing no hay sesión que restaurar | — |

Consecuencia: no se porta código de referencia. Se implementa solo lo que la
landing usa de verdad, y `AnimatedNumber` ya está en uso en las tres tarjetas del
módulo (Saldo, Ingresos y Gastos): al guardar, Saldo y Gastos cuentan hasta el
valor nuevo, no saltan. 10.4 y 10.6 lo reutilizan.

---

## 6. Mapa de módulos

| Módulo | Dónde | Historia | Sustituye | Estado final (fallback) |
|---|---|---|---|---|
| `TransactionModule` | Showcase (hero en 10.7) | 10.3 | Captura de escritorio de Showcase | Miniatura del dashboard con la transacción ya guardada |
| `DashboardModule` | Hero (montado) | 10.4 | Resto de la captura del Hero | Totales con la transacción aplicada |
| `FamilyModule` | Sección propia tras Showcase | 10.5 | — | Estado inicial del panel, con el asiento de invitación |
| `SubscriptionModule` | Sección propia tras Familia | 10.6 | — | Estado inicial, con Streaming vencido hoy |
| `CardsModule` | Showcase | 10.7 (hueco) | — | Tarjeta creada y su límite de 4 |

Notas:

- **10.3 y 10.4 comparten la superficie, no el estado.** 10.4 corre su propio
  ciclo (gasto → ingreso) porque ambos módulos no coinciden en pantalla y la
  aceptación permite un ciclo independiente. Cuando 10.7 componga el Hero, el
  controlador puede unificar transacción y totales en un solo objeto, sin bus
  entre islas (no hay islas).
- **`CardsModule` no tiene historia propia.** 10.7 pide «Showcase con tarjetas»,
  pero ninguna historia de 10.1–10.9 lo cubre. Se implementa dentro de 10.7 y se
  estima aparte, o se declara explícitamente que las tarjetas se muestran en el
  dashboard del Hero. Pendiente de decisión antes de 10.7.
- Orden de entrega: 10.3 en Showcase (entregada) → 10.4 dashboard → familia y
  suscripción → 10.7, que compone el Hero cuando exista el dashboard.
- **La captura de Showcase ya está sustituida**, en las dos piezas: el escritorio
  es `TransactionModule` y el teléfono es `MobileModule`. Ya no hay capturas en el
  Showcase: las dos son la app en marcha. La imagen solo sobrevive como poster para
  quien navega sin JavaScript. Revertir cualquiera de las dos es quitar su módulo
  del `InteractiveModule` correspondiente en `Showcase.astro`.
- **`MobileModule` no tiene historia propia.** Sale de 10.7 («Showcase con
  tarjetas») y de la decisión de sustituir la captura móvil; se estima dentro de
  10.3 como el resto del showcase.
- **Familia va en sección propia.** 10.5 necesitaba explicar el reparto y la
  privacidad, que no caben en el pitch de dos pantallas del Showcase; el panel se
  monta tras `Showcase` con copy, tres puntos y CTA propios. La tabla de módulos
  ya refleja esa ubicación.
- **Suscripción también va en sección propia.** 10.6 cierra el bloque de producto
  después de Familia, con el panel a la izquierda para alternar; el Showcase
  conserva la comparativa escritorio/móvil y 10.7 decidirá el grid final.

### 6.1 Fidelidad con la app

La primera versión del módulo era un formulario con tres campos. No se parecía a
la app: el visitante no reconocía el producto. La segunda versión replica la
estructura real de `apps/webClient/src/presentation/pages/dashboard/dashboardPage.tsx`:

- barra de ventana con los tres puntos y la ruta `My Kinyuu / app / dashboard`;
- navegación lateral con el ítem activo (Resumen, Transacciones, Presupuestos,
  Informes);
- cabecera con título, saludo y periodo;
- **Overview** con las tres tarjetas reales (Saldo, Ingresos, Gastos) y sus tonos
  teal / emerald / rose;
- **Transacciones recientes** con icono de categoría, concepto, `Categoría · fecha`
  e importe con signo y color;
- **Progreso del presupuesto** con dos barras;
- una fila de alta rápida, que es donde el cursor escribe y guarda.

El dashboard vive en una ventana flotante con margen sobre el shader, como la
referencia: así el degradado se ve por los bordes y a través del panel.

`AnimatedNumber` se ve en las tarjetas: al guardar, Saldo y Gastos cuentan hasta el
valor nuevo (5.151,00 → 5.146,02 → … → 5.108,50).

**El móvil también es la app, no una captura.** El teléfono del Showcase usa el
mismo marco (`InteractiveModule`, variante compacta) y un `MobileModule` con la
composición de la app: saludo, saldo con ingresos/gastos, últimas transacciones,
progreso del presupuesto y barra de navegación inferior. Cada ciclo llega una
transacción, la fila entra en la lista, el saldo cuenta y un aviso lo confirma. No
hay cursor: en un teléfono se mueve el contenido, no el puntero. El botón de pausa
pasa a icono (texto oculto solo visualmente, sigue en el árbol de accesibilidad)
para no tapar la barra de navegación.

### Reglas de layout de un módulo

- El módulo ocupa exactamente la caja del poster: mismo `aspect-ratio` y mismo
  ancho, para que el cambio no mueva nada (CLS 0).
- Con JS el módulo es el **primer pintado** (la clase `js` se pone en el `<head>`,
  antes de pintar), así el intercambio no crea un candidato LCP tardío. El poster
  queda para sin JS y se carga con `loading="lazy"`: con JS no se descarga.
- En móvil el módulo pasa a `4 / 3` para que las tres filas y el botón de pausa
  quepan; en escritorio mantiene `16 / 10`.
- Desktop y móvil usan el mismo módulo con dos composiciones (no dos módulos).

### 6.2 El dashboard en vivo (10.4)

`DashboardModule.astro` monta el panel en el Hero y `lib/dashboard-demo.ts` lleva
el estado. La ventana, la navegación, los tres KPIs, la lista y las barras viven
en `DashboardSurface.astro`, compartida con `TransactionModule`; 10.3 aporta su
cursor, el alta rápida y el toast por slots, así que la superficie no se duplica.

Ciclo determinista, sin aleatoriedad:

| Momento | Evento | KPIs |
|---|---|---|
| 0 s | Estado inicial | 5.151,00 / 10.050,00 / 4.899,00 · presupuesto 1.588 / 2.000 |
| 1,4 s | Gasto «Cena con amigos» −42,50 (Comida) | Saldo 5.108,50 · Gastos 4.941,50 · presupuesto 1.630,50 |
| 5,8 s | Ingreso «Proyecto freelance» +1.250 (Ingreso) | Saldo 6.358,50 · Ingresos 11.300,00 |
| 10,2 s | Hold y fundido de 180 ms | Vuelta al inicio |

Cada KPI cuenta desde el valor que se está viendo (`animateNumber`), no desde el
inicial, y el badge de delta (`−42,50 €` / `+1.250 €`) vive en `position:
absolute` para no mover la tarjeta. La lista mantiene cinco filas (entra una, sale
la última) y la barra avanza dentro de un track de tamaño fijo: CLS medido 0,002.

Accesibilidad y fallback: el panel sigue `aria-hidden`; el wrapper lleva el
resumen nuevo (`summary`), el botón de pausa y el estado de movimiento reducido,
que pinta el fotograma final sin arrancar el bucle. Sin JS queda el póster. La
pausa y la salida del viewport bloquean el guion mediante la misma puerta que
10.3. En móvil se mantiene la composición de la app (4/3): dos movimientos, sin
barra de presupuesto, sin píldora «Live» ni badges, que no caben en la tarjeta.

Copy nuevo en `landing.interactiveModules.dashboard.*` (`live`, `summary`,
`incomeConcept`, `incomeCategory`, `incomeAmount`) en `en.json` y `es.json`.

### 6.3 La familia en vivo (10.5)

`FamilySection.astro` monta la historia en una sección propia tras `Showcase`:
el reparto y la privacidad no caben en el pitch de dos pantallas, así que la
sección lleva su eyebrow «Nuevo», titular, tres puntos y CTA, y el panel a la
derecha. `FamilyModule.astro` es el panel; `lib/family-demo.ts` lleva el estado.

Ciclo determinista:

| Momento | Evento | Panel |
|---|---|---|
| 0 s | Estado inicial | 2 de 3 plazas · Alex (propietario) y Marta; asiento de invitación |
| 0,9 s | El cursor va a «Crear código» y pulsa | — |
| ~1,7 s | Código y enlace de un solo uso | `K7QP2MX4RT` · caduca en 7 días |
| ~4,7 s | Lucía se une | 3 de 3 · Lucía en la lista · «Familia completa» |
| ~8,9 s | Hold y reinicio | Vuelta al inicio |

El panel flota centrado sobre el degradado del módulo y su altura es la del
contenido: así el aire alrededor es intencional y no una tarjeta estirada. La
invitación muestra código y enlace, no un QR: el QR de la app no aporta nada al
demo y añadiría una dependencia. El cursor (Icons8, §7) desaparece tras pulsar
para no quedarse encima del texto.

Fallback: el módulo no usa póster. Sin JS se sirve el estado inicial del panel
(2 plazas, asiento de invitación); el botón de pausa y el cursor se ocultan, y
los iconos de los tres puntos son custom elements y tampoco aparecen. Con movimiento reducido
se pinta el fotograma final (Lucía unida, 3 de 3) sin cursor ni bucle. La pausa,
el `IntersectionObserver` y `visibilitychange` son los del wrapper de 10.2.

Los iconos `users`, `sliders-horizontal` y `key-round` se añaden al set curado de
`Base.astro`. Copy en `landing.familySection.*` y
`landing.interactiveModules.family.*` (`en.json` / `es.json`).

Verificación (Playwright, build de producción): código visible a los 2,6 s,
Lucía y «Familia completa» a los 6 s, CLS 0,024, cero desbordes a 1280 y 390,
tres iconos renderizados, sin errores de consola; sin JS el panel se ve y la
pausa y el cursor no; en ES el copy y el panel salen traducidos.

### 6.4 Los pagos programados en vivo (10.6)

`SubscriptionSection.astro` cierra el bloque de producto después de Familia: el
panel a la izquierda y el copy a la derecha, alternando con 10.5.
`SubscriptionModule.astro` es el panel y `lib/subscription-demo.ts` el estado.

Ciclo determinista:

| Momento | Evento | Panel |
|---|---|---|
| 0 s | Estado inicial | Streaming vence hoy (15,99 €), Herramientas de IA en 12 días (20,00 €); 2 pendientes; saldo 1.240,00 €; por pagar 35,99 € |
| 0,9 s | El cursor va a «Marcar como hecho» y pulsa | — |
| ~1,7 s | Streaming queda pagado | 1 pendiente · saldo 1.224,01 € · por pagar 20,00 € · «Pagado hoy» y «Próximo: 12 mar» |
| ~5,9 s | Hold y reinicio | Vuelta al inicio |

El panel reutiliza `animateNumber` para el saldo y el total (en céntimos). La
acción vive en una fila propia bajo el pago: en la misma línea se solapaba con
el importe en ES. La sección lleva el distintivo «Nuevo» sobre el título, como
Familia, y los leads de Familia y Suscripción se separan 0,75 rem del `h2` para
que título y descripción respiren sin romper el grupo. Los importes son de
ejemplo y las fechas relativas («Vence hoy», «En 12 días») no envejecen con el
calendario.

Las suscripciones son genéricas —«Streaming» y «Herramientas de IA»— con iconos
AnimateIcons (`clapperboard`, `bot`, `refresh-cw`, `check`, `calendar`): sin
logos ni nombres de marca, como decide §7. El módulo no usa póster: sin JS se
sirve el estado inicial y se ocultan cursor, pausa e iconos custom. Con
movimiento reducido se pinta el fotograma pagado, sin bucle.

Copy en `landing.subscriptionSection.*` y
`landing.interactiveModules.subscription.*` (`en.json` / `es.json`).

Verificación (Playwright, build de producción): pago y siguiente fecha, saldo
1224,01 €, total 20,00 € y «1 pendiente»; CLS 0,024; sin desbordes del panel
a 1280 ni 390; sin errores de consola; sin JS el panel se ve y el cursor, la
pausa y los iconos no; ES traducido y con formato es-ES (1240,00 €).

---

## 7. Política de fallback, cursor y marcas

**Fallback sin JS.** El módulo y el poster comparten caja y proporción. Con JS, la
clase `js` del documento oculta el poster y muestra el módulo; sin JS ocurre lo
contrario y el visitante ve la captura. No se usa `<noscript>` y el contenido no
depende de JavaScript para aparecer. Las excepciones son `FamilyModule` y
`SubscriptionModule`: no usan póster y su HTML servido ya es el estado inicial,
así que sin JS se ve el panel completo (sin los iconos custom) y el botón de
pausa y el cursor se ocultan.

**Red de seguridad del revelado.** Si el `IntersectionObserver` de `[data-reveal]`
no llega a informar (página restaurada, motor que lo limita, entrada de bfcache),
lo que ya está en pantalla se revela a los 1,2 s y al volver por `pageshow`. Sin
eso, una sección podía quedarse transparente y la página parecer vacía.

**Movimiento reducido.** Con `prefers-reduced-motion: reduce` el controlador no
arranca: pinta el estado final (transacción guardada, miembro unido, pago hecho)
y deja el botón de pausa en estado «en pausa».

**Pausa.** WCAG 2.2.2 pide un mecanismo para detener contenido en movimiento que
dura más de 5 s. Cada sección con módulos lleva un botón «Pausar animaciones» con
`aria-pressed`, accesible por teclado, visible y no dependiente de hover. Los
módulos también se pausan cuando salen del viewport (`IntersectionObserver`) y
cuando la pestaña queda oculta (`visibilitychange`).

**Cursor simulado.** Icono «cursor» de Icons8 (`BG7R3C9bJpCt`), inline en el
componente como SVG: 0 peticiones y 0 bytes de raster, frente al PNG de 2,4 KB que
se usaba antes. Licencia gratuita de Icons8 con atribución, anotada en la cabecera
del componente y aquí. Se posiciona con `transform: translate3d` sobre coordenadas
del propio módulo, no por posiciones absolutas frágiles; si un objetivo está oculto
en móvil (el chip de categoría) no se mueve, y al redimensionar vuelve a su sitio.

**Marcas.** Nada de logos de Netflix o Codex: iconos genéricos de AnimateIcons y
textos «Streaming» / «AI tools». Los nombres de marca solo aparecerían con
autorización expresa, y no hace falta para explicar la feature.

---

## 8. Presupuesto de performance y accesibilidad (para 10.9)

| Métrica | Baseline medido | Presupuesto de la épica |
|---|---|---|
| Lighthouse Performance (móvil) | 99 | ≥ 95, nunca < 90 |
| LCP móvil | 2,01 s | ≤ 2,2 s (sin empeorar) |
| LCP escritorio | 0,57 s | ≤ 0,7 s |
| CLS | 0 / 0,025–0,051 | < 0,1 y sin superar 0,05 en escritorio |
| TBT móvil | 0 ms | ≤ 100 ms |
| JS de la landing (gzip) | 26,1 KB | ≤ 45 KB |
| Peso total móvil | 190 KB | ≤ 230 KB |
| A11y Lighthouse | 100 | 100 |

El presupuesto de JS deja ~19 KB gzip para los cinco módulos, holgado para
controladores vanilla y suficiente para detectar si alguien mete una librería.

Medido tras la reescritura de 10.3 y el showcase móvil (build de producción,
móvil): Perf 99, LCP 2,0 s, CLS 0, TBT 10 ms, 201 KB y 31,5 KB de JS. Todo dentro
de presupuesto.

![Showcase de escritorio](epica-10-showcase-desktop.png)
![Showcase móvil](epica-10-showcase-phone.png)

---

## 9. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| El Hero cambia y el LCP empeora | Métrica de la épica incumplida | Poster primero; medir con el mismo método de §3 tras cada fase |
| Los módulos compiten con el scroll en móvil | Distracción y jank | `IntersectionObserver` + pausa al salir de vista; una sola animación activa |
| El estado compartido del Hero crece | Controlador difícil de leer | Un objeto de estado y dos `render()`; si supera ~250 líneas, revisar la decisión de §4 |
| Falta el módulo de tarjetas | 10.7 no se puede cerrar como pide el ticket | Decidirlo antes de 10.7 (§6) |
| Copy nuevo sin traducir | Rompe la paridad ES/EN | Todas las cadenas en `landing.*` de `en.json`/`es.json` (10.8) |
| Fuentes de Google en el camino crítico | Techo del LCP móvil | Fuera de alcance de 10.3–10.6; candidato propio (autoalojar Playfair) |

---

## 10. Cómo reproducir las mediciones

```bash
# Build y servidor estático
pnpm --filter landing build
pnpm --filter landing preview --host 127.0.0.1 --port 4321

# Lighthouse (necesita un Chrome/Chromium local; CHROME_PATH apunta al binario)
export CHROME_PATH=~/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome

pnpm dlx lighthouse http://127.0.0.1:4321/ \
  --output=json --output-path=/tmp/lh/en-mobile.json \
  --chrome-flags="--headless=new --no-sandbox"

pnpm dlx lighthouse http://127.0.0.1:4321/es/ \
  --output=json --output-path=/tmp/lh/es-mobile.json \
  --chrome-flags="--headless=new --no-sandbox"

pnpm dlx lighthouse http://127.0.0.1:4321/ --preset=desktop \
  --output=json --output-path=/tmp/lh/en-desktop.json \
  --chrome-flags="--headless=new --no-sandbox"
```

Repetir con `--preset=desktop` para `/es/`. Comparar `categories.performance`,
`audits["largest-contentful-paint"].numericValue` y
`audits["cumulative-layout-shift"].numericValue`.

---

## 11. Próximos pasos

1. **10.2 y 10.3 entregadas:** `InteractiveModule.astro`, `TransactionModule.astro`
   montado en Showcase, `animate-number.ts` y `aurora-shader.ts` (WebGL propio).
   Medido en §3.
2. **10.4 — `DashboardModule` entregado:** montado en el Hero, KPIs de Saldo,
   Ingresos y Gastos con `animateNumber`, presupuesto que avanza y ciclo propio
   de gasto e ingreso. Medido en §3 y detallado en §6.2.
3. **10.5 — `FamilySection` entregada:** panel de familia en sección propia tras
   Showcase, invitación con código y enlace, Lucía se une y las plazas se
   completan; fallback estático sin póster. Verificado en §6.3.
4. **10.6 — `SubscriptionSection` entregada:** pagos programados en sección
   propia tras Familia, pago marcado, saldo y siguiente fecha; suscripciones
   genéricas, fallback estático y reduced motion. Verificado en §6.4.
5. Decidir el alcance de tarjetas (§6) antes de 10.7.
6. **10.7:** componer el Hero con el dashboard ya montado y el resto de módulos;
   decidir si el estado de 10.3 y 10.4 se unifica en un controlador (hoy son
   ciclos independientes) y resolver el techo del LCP del `H1` (§9).
7. Mantener MYKIN-33 y las historias en curso en **Desarrollo**; el resto sigue
   en Backlog.

---

## Criterios de aceptación de 10.1

- [x] Inventario de las secciones actuales y qué se convierte en módulo.
- [x] Decisión de qué capturas se eliminan y cuáles quedan como fallback.
- [x] Decisión React vs vanilla, con medición reproducible en lugar de criterio.
- [x] Baseline de Lighthouse mobile/desktop y ES/EN con LCP y CLS.
- [x] Política de cursor, marcas, pausa y movimiento reducido.
- [x] Presupuesto de performance para 10.9.
- [ ] Visto bueno a la decisión de §4 y al alcance de tarjetas (§6).
- [x] 10.4: dashboard en vivo con KPIs animados, presupuesto y ciclo propio.
- [x] 10.5: panel de familia en sección propia, invitación y miembro unido, con
  fallback estático y movimiento reducido.
- [x] 10.6: pagos programados en sección propia, pago, saldo y siguiente fecha,
  con suscripciones genéricas y fallback estático.
