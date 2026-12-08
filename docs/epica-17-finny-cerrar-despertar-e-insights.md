# Épica 17 — Finny controlable: cerrar, llamar, despertar y avisar sin estorbar

**Fecha:** 6 de diciembre de 2026
**Estado:** Implementada y verificada (7 de diciembre de 2026).
**Tipo:** UX + estado de UI + animación + accesibilidad
**Prioridad:** Alta (Finny se superpone a controles de la página en todas las
pantallas de la app y no hay forma de quitarla)

---

## Resumen del problema

`FinnyRail` se monta una sola vez en `MainLayout`
(`apps/webClient/src/presentation/layouts/main.tsx`), así que **está en todas las
pantallas de `/app`**. Su launcher es un bloque fijo abajo a la derecha
compuesto por tres piezas: la tarjeta de insight, los tres puntos de navegación
y el avatar. En la práctica:

1. **No se puede cerrar.** El único estado “recogido” es el launcher, que sigue
   ocupando pantalla. En escritorio el panel se encoge con `isCollapsed`, en
   móvil la hoja se cierra con la X, y en ambos casos vuelve el mismo bloque
   flotante con su tarjeta de insight al lado.
2. **Tapa controles.** El propio código lo documenta: el launcher se hizo
   arrastrable porque cubría los botones de “añadir gasto” del detalle de
   presupuesto. Arrastrar es un parche: el usuario tiene que mover a Finny para
   poder pulsar lo que hay debajo, y la posición se guarda en
   `bg_finny_launcher_position` para que el estorbo sobreviva a la recarga.
3. **La tarjeta de insight ocupa ancho, no alto.** Va al **costado** del avatar
   (`flex items-end gap-3`, `max-w-[16.5rem]`), de modo que el bloque flotante
   mide ~330 px de ancho y se come la esquina de la página incluso cuando no hay
   nada interesante que contar. Los insights rotan cada 5 s
   (`setInterval(... 5000)`) desde el primer segundo, siempre, mientras Finny
   esté minimizada y el puntero no esté encima.
4. **Llamarla no se siente como llamarla.** `handleLaunch` dispara
   `animate-finny-fly`, una animación en la que el avatar **sale volando hacia
   arriba y se desvanece** durante 280 ms; después aparece el panel. Visualmente
   es lo contrario de despertar.
5. **“Dormida” ya significa otra cosa en el código.** La prop `asleep` de
   `FinnyAvatar` es el estado *sin proveedor de IA* (clave ausente o rechazada,
   sin consentimiento): ojos cerrados, sin saludo, `zzz` y brillo rosa. No
   existe un estado “en reposo” para el launcher normal, así que hoy no hay nada
   de lo que despertar.

## Lo que ya existe (no hay que inventarlo)

| Pieza | Dónde | Estado |
|---|---|---|
| Launcher flotante arrastrable con posición persistida | `finny-rail.tsx` (`LAUNCHER_POSITION_KEY`, `clampOffset`) | Ya está; se reutiliza su clamp y su persistencia |
| Avatar SVG con ojos, párpados y brazos animados | `finny-avatar.tsx` | Ya está; `asleep` cierra los ojos |
| Estados visuales de ánimo (`teal`, `cyan`, `amber`, `rose`) | `MOOD_ACCENTS` en `finny-avatar.tsx` | Ya está |
| Animaciones base y `prefers-reduced-motion` | `apps/webClient/src/index.css` (`finny-bob`, `finny-sleep-bob`, `finny-zzz`, `finny-insight-in`) | Ya están; bloque de `reduce` ya cubre las de Finny |
| Insights derivados de las consultas del dashboard | `insights` (`useMemo`) en `finny-rail.tsx` | Ya están; solo cambia **cuándo** y **dónde** se muestran |
| Hoja móvil con backdrop, `Escape` y bloqueo del scroll | `finny-rail.tsx` | Ya está |
| Cadenas ES/EN de Finny | `locales/{es,en}.json` → `finny.*` | Ya están; faltan las nuevas |
| Paso «Meet Finny» del tour sobre `[data-tour="finny"]` | `app-tour.tsx`, `tests/tour.spec.ts` | Ya está; **se rompe si Finny se oculta** |

## Decisión de diseño: ¿minimizar o cerrar?

Se evaluaron tres vías:

| Vía | Resultado |
|---|---|
| **A. Solo minimizar** (siempre queda el avatar) | No resuelve la queja: el avatar sigue flotando y sigue tapando la esquina. |
| **B. Cerrar del todo sin dejar nada** | Cumple “que se pueda cerrar”, pero deja a Finny irrecuperable sin recargar o sin un botón escondido en algún menú; además rompe el paso del tour. |
| **C. Tres estados + botón de llamada en la cabecera** (recomendada) | Cerrar deja la pantalla limpia, y la cabecera —siempre visible y sin superponerse al contenido— es el sitio natural para volver a llamarla. |

**Decisión: C.** Finny pasa a tener tres estados explícitos:

- `open` — panel/hoja de chat abierto (como hoy).
- `minimized` — launcher flotante con el avatar (como hoy, pero sin la tarjeta
  lateral: los insights pasan a burbuja sobre el avatar, ver 17.4).
- `hidden` — nada flotante; solo queda **«Llamar a Finny»** en `DashboardHeader`.

Reglas:

- La **X del panel** (escritorio y móvil) minimiza: es la acción frecuente y no
  debe hacer desaparecer a Finny por accidente.
- **«Ocultar a Finny»** es una acción secundaria explícita dentro del panel
  (cabecera en escritorio, fila del pie en móvil), con texto, no solo icono.
- El estado `hidden` **se recuerda por dispositivo** (`localStorage`), igual que
  la posición actual: si el usuario la cierra porque le estorba, no quiere que
  reaparezca al recargar. El botón de la cabecera garantiza que siempre se pueda
  recuperar.
- El tour **no** puede encontrar el launcher si está oculta: el paso «Meet
  Finny» la llama antes de resaltarla y no escribe la preferencia del usuario.

---

## Épica 17 — Finny que se aparta y vuelve cuando se la llama

### Objetivo

Que Finny deje de ser un bloque permanente en la esquina: que se pueda **cerrar**
sin perderla, que exista una forma **evidente de llamarla**, que al llamarla
**despierte** en lugar de salir volando, y que sus avisos aparezcan **sobre ella**
de vez en cuando —nunca mientras el usuario la está usando— en lugar de una
tarjeta fija al costado.

### Fuera de alcance

- No se cambia el proveedor de IA, el endpoint `/ai/analysis`, el prompt, el
  consentimiento ni el caché de respuestas.
- No se sincroniza la preferencia entre dispositivos: es una preferencia de
  **este** navegador, como la posición del launcher.
- No se añade voz, notificaciones del sistema ni badges fuera de la app.
- No se toca `docs/changelog.md` a mano (se regenera); la entrada de usuario va
  en `apps/webClient/src/presentation/data/changelog.ts`.
- No se rediseña el panel de chat ni el contenido de los insights.

---

## Historias

### 17.1 — Cerrar a Finny sin perderla

**Como** usuario que está rellenando un formulario en una pantalla con botones
en la esquina inferior derecha,
**quiero** poder cerrar a Finny y que deje de ocupar la pantalla,
**para** pulsar los controles que hay debajo sin tener que arrastrarla primero.

**Archivos:**
- `apps/webClient/src/presentation/components/dashboard/finny-rail.tsx`
- `apps/webClient/src/presentation/components/dashboard/header.tsx`
- `apps/webClient/src/presentation/components/dashboard/main-content.tsx`
- `apps/webClient/src/infrastructure/i18n/locales/{es,en}.json`

**Criterios de aceptación (Gherkin):**

```gherkin
Escenario: Ocultar a Finny desde el panel
  Dado que tengo el panel de Finny abierto en escritorio
  Cuando pulso «Ocultar a Finny»
  Entonces el panel y el launcher desaparecen de la pantalla
  Y no queda ningún elemento flotante de Finny sobre el contenido

Escenario: La X no hace desaparecer a Finny
  Dado que tengo el panel abierto
  Cuando pulso la X de la cabecera
  Entonces el panel se recoge al launcher flotante
  Y Finny sigue disponible en la esquina

Escenario: La preferencia sobrevive a la recarga
  Dado que oculté a Finny
  Cuando recargo la página o navego a otra sección de /app
  Entonces Finny sigue oculta
  Y el botón «Llamar a Finny» sigue visible en la cabecera

Escenario: Ocultar no borra la conversación
  Dado que tengo una conversación abierta con Finny
  Cuando la oculto y la llamo de nuevo
  Entonces mis mensajes y la respuesta pendiente siguen ahí

Escenario: El tour sigue funcionando con Finny oculta
  Dado que oculté a Finny
  Cuando arranca el tour y llega al paso «Meet Finny»
  Entonces Finny se muestra para el paso
  Y al terminar el tour mi preferencia de ocultarla no cambia
```

**Notas:** el estado vive fuera de `FinnyRail` porque el botón de la cabecera es
un hermano suyo en el árbol (`MainLayout`). Se resuelve con un contexto
`FinnyVisibility` (o una porción en el store existente) y una única clave de
`localStorage`; no se leen `window` durante el render inicial.

---

### 17.2 — Un botón para llamar a Finny

**Como** usuario que cerró a Finny hace días,
**quiero** un sitio fijo y reconocible para volver a llamarla,
**para** no tener que recordar dónde estaba ni recargar la página.

**Archivos:**
- `apps/webClient/src/presentation/components/dashboard/header.tsx`
- `apps/webClient/src/presentation/components/dashboard/finny-rail.tsx`
- `apps/webClient/src/presentation/utils/routes.ts` (si el botón necesita ruta)
- `apps/webClient/src/infrastructure/i18n/locales/{es,en}.json`

**Criterios de aceptación:**

- Con Finny en `hidden`, `DashboardHeader` muestra un botón con el avatar en
  pequeño y el texto «Llamar a Finny» (icono + `aria-label` en móvil).
- El botón **solo** aparece cuando Finny está oculta: no duplica el acceso
  cuando ya hay launcher o panel.
- Al pulsarlo, Finny pasa a `minimized` **despertando** (historia 17.3) y el
  foco de teclado se mueve al launcher o al campo de texto del panel.
- Es alcanzable con `Tab`, se activa con `Enter` y `Espacio`, y su etiqueta está
  traducida en ES y EN.
- No se superpone a la campana, al toggle de tema ni al avatar del usuario en
  anchos de 320 px.
- Si el usuario vuelve a ocultarla, el botón reaparece sin recargar.

**Notas:** el botón no debe competir con el quick-add (`AddTransactionModal`) ni
con el avatar de perfil: entra en el grupo de iconos de la cabecera con el mismo
tamaño (`h-8 w-8`) y el texto se oculta por debajo de `sm`.

---

### 17.3 — Despertar al llamarla y abrir el chat

**Como** usuario que ve a Finny dormida en la esquina,
**quiero** que al llamarla despierte y se abra su chat,
**para** sentir que la estoy invocando y no que un panel aparece de la nada.

**Archivos:**
- `apps/webClient/src/presentation/components/dashboard/finny-avatar.tsx`
- `apps/webClient/src/presentation/components/dashboard/finny-rail.tsx`
- `apps/webClient/src/index.css`

**Criterios de aceptación (Gherkin):**

```gherkin
Escenario: Llamar a Finny desde el launcher
  Dado que Finny está minimizada y en reposo (ojos cerrados)
  Cuando pulso su avatar
  Entonces abre los ojos y se estira durante ~500 ms
  Y el «z» de reposo se desvanece
  Y al terminar la animación se abre el panel con el cursor listo para escribir

Escenario: Un solo clic basta
  Dado que la animación de despertar está en curso
  Cuando vuelvo a pulsar el avatar
  Entonces no se abre un segundo panel ni se reinicia la animación

Escenario: Despertar sin conexión no miente
  Dado que Finny está sin proveedor de IA (dormida de verdad)
  Cuando la llamo
  Entonces la animación de despertar se reproduce igual
  Y el panel se abre mostrando el aviso de «Finny está dormida» y el botón
    «Volver a comprobar» que ya existen

Escenario: Movimiento reducido
  Dado que mi sistema pide prefers-reduced-motion: reduce
  Cuando llamo a Finny
  Entonces el panel se abre de inmediato, sin animación
```

**Notas de implementación:**

- Se separa lo que hoy es una sola prop: `asleep` (sin proveedor) sigue siendo
  el estado rosa con `zzz`; se añade `resting` para el launcher minimizado
  normal (ojos cerrados, respiración lenta, sin `zzz`). La animación de
  despertar es una transición de `resting` a `awake` en el SVG, no un GIF.
- **Se retira `animate-finny-fly` del launcher**: hoy el avatar se va volando y
  se desvanece, que es justo lo contrario de despertar. La entrada del panel se
  mantiene con la animación que ya tiene (`animate-finny-insight`).
- El temporizador de 280 ms de `handleLaunch` se sustituye por una duración
  declarada en un solo sitio, y la llamada es idempotente mientras corre.

---

### 17.4 — Los insights aparecen sobre Finny, con retraso y de vez en cuando

**Como** usuario leyendo una tabla en el dashboard,
**quiero** que los avisos de Finny salgan como una burbuja encima de ella y solo
de vez en cuando,
**para** enterarme de lo importante sin tener una tarjeta fija comiéndose la
esquina de la página.

**Archivos:**
- `apps/webClient/src/presentation/components/dashboard/finny-rail.tsx`
- `apps/webClient/src/presentation/components/dashboard/finny-avatar.tsx`
- `apps/webClient/src/index.css`
- `apps/webClient/src/infrastructure/i18n/locales/{es,en}.json`

**Criterios de aceptación (Gherkin):**

```gherkin
Escenario: La primera burbuja no sale de golpe
  Dado que entro al dashboard con Finny minimizada
  Cuando pasan menos de 10 segundos
  Entonces no veo ninguna burbuja de insight
  Y cuando pasa el retraso configurado aparece una sola, encima del avatar

Escenario: Avisos ocasionales, no un carrusel
  Dado que la burbuja ya se mostró y se ocultó
  Cuando pasa el intervalo configurado
  Entonces aparece la siguiente, una sola a la vez
  Y entre una y otra Finny se ve limpia, sin texto encima

Escenario: La burbuja no tapa a Finny ni el contenido
  Dado que la burbuja está visible
  Cuando miro la esquina
  Entonces la burbuja queda por encima del avatar, con su cola apuntándole
  Y no cubre el avatar, ni el botón de añadir movimiento, ni la cabecera
  Y su ancho máximo es el de una burbuja corta (≤ 16rem)

Escenario: En móvil se queda dentro de la pantalla
  Dado que estoy en un móvil de 360 px de ancho
  Cuando aparece la burbuja
  Entonces se mantiene dentro del viewport
  Y no se sale por el borde izquierdo ni derecho

Escenario: Sin datos no hay burbuja
  Dado que no tengo gastos, presupuestos ni ingresos en el periodo
  Cuando pasa el retraso
  Entonces no aparece ninguna burbuja vacía ni un «0» sin contexto

Escenario: Pulsar la burbuja abre el chat
  Dado que la burbuja está visible
  Cuando la pulso
  Entonces la burbuja se oculta y se abre el panel de Finny
```

**Notas de implementación:**

- Se elimina la tarjeta lateral del launcher y sus tres puntos; la burbuja usa
  la misma posición calculada (`clampOffset`) para no salirse.
- El retraso y el intervalo son constantes con nombre
  (`INSIGHT_FIRST_DELAY_MS`, `INSIGHT_INTERVAL_MS`), no números sueltos en el
  `setInterval` actual.
- Los insights sin datos reales se descartan de la rotación en lugar de mostrar
  `t("common.noData")` como hoy en «Mayor gasto».
- La burbuja es la misma información que ya se pinta en el panel: no se inventan
  métricas nuevas.

---

### 17.5 — Silencio mientras el usuario usa a Finny

**Como** usuario que está escribiendo en el chat o arrastrando a Finny,
**quiero** que los avisos se callen mientras interactúo,
**para** que no me cambien el texto debajo del cursor ni me interrumpan.

**Archivos:**
- `apps/webClient/src/presentation/components/dashboard/finny-rail.tsx`

**Criterios de aceptación:**

- No aparece ninguna burbuja mientras: el panel está abierto, el puntero está
  sobre el launcher o la burbuja, el campo de texto tiene el foco, Finny se está
  arrastrando, hay una respuesta en curso (`mutation.isPending`) o la pestaña
  está oculta (`document.visibilityState !== "visible"`).
- Tras cerrar el panel, enviar un mensaje o soltar el arrastre hay un tiempo de
  espera antes de la siguiente burbuja (cooldown), no una aparición inmediata.
- Al volver a una pestaña oculta **no** se acumulan varias burbujas: se muestra
  como máximo una y el ciclo continúa desde ahí.
- El temporizador se limpia al desmontar y no deja `setInterval` corriendo con la
  pestaña en segundo plano.
- La burbuja nunca roba el foco del teclado ni bloquea clics fuera de sí misma
  (`pointer-events` solo en su caja).

---

### 17.6 — Estado de visibilidad de Finny y su persistencia

**Tipo:** Tarea técnica (no entrega valor por sí sola; habilita 17.1–17.3).

**Alcance:**

- Nuevo estado `open | minimized | hidden` compartido entre `FinnyRail` y
  `DashboardHeader` (contexto `FinnyVisibility` en
  `apps/webClient/src/presentation/...`, montado en `MainLayout`).
- Persistencia en `localStorage` bajo una clave nueva
  (`bg_finny_visibility`), tolerante a JSON corrupto y a `localStorage`
  bloqueado, igual que `readLauncherOffset`.
- Compatibilidad: sin valor guardado, arranque en `minimized` en escritorio y en
  `hidden`-equivalente (solo avatar) en móvil, exactamente como hoy.
- El tour llama a Finny antes del paso `[data-tour="finny"]` sin escribir la
  preferencia; el paso no debe fallar si el elemento tarda un frame en montarse.
- El `padding-bottom` de `<main>` en `main.tsx` sigue despejando el stack
  flotante (quick-add + menú móvil) cuando Finny está oculta.

**Criterios de aceptación:**

- Los tres estados se pueden recorrer en ambos breakpoints sin estados
  imposibles (por ejemplo, panel abierto + launcher visible).
- Recargar en cualquiera de los tres estados devuelve el mismo estado.
- Un `localStorage` con basura no rompe el render (cae al estado por defecto).
- `tests/tour.spec.ts` sigue pasando en verde con el estado por defecto y con
  Finny oculta.

---

### 17.7 — Animaciones, accesibilidad y rendimiento

**Tipo:** Tarea técnica.

**Alcance:**

- Keyframes nuevos en `index.css`: despertar (`finny-wake`), entrada y salida de
  la burbuja (`finny-bubble-in` / `finny-bubble-out`), y la respiración de
  reposo reutilizando `finny-sleep-bob`.
- Añadir los nuevos selectores al bloque `@media (prefers-reduced-motion:
  reduce)` que ya existe.
- Animaciones solo con `transform` y `opacity`; sin animar `width`, `top` ni
  `box-shadow` en bucle.
- La burbuja es contenido informativo, no un `aria-live` que interrumpa: no se
  anuncia automáticamente; el texto equivalente sigue disponible en el panel.
- El botón «Llamar a Finny» y «Ocultar a Finny» tienen `aria-label`, foco visible
  y estado `aria-expanded` donde corresponda.
- El botón de ocultar no es solo un icono sin nombre accesible.

**Criterios de aceptación:**

- Con `prefers-reduced-motion: reduce`, ninguna de las animaciones nuevas corre y
  el panel abre igual.
- Lighthouse/DevTools no muestra caída de FPS con la burbuja rotando (sin
  animaciones en bucle sobre propiedades de layout).
- Los controles nuevos se recorren y activan solo con teclado.

---

### 17.8 — Tests, textos y changelog

**Tipo:** Tarea técnica (con la parte de textos que sí ve el usuario).

**Alcance:**

- Componente: `FinnyRail` en los tres estados; la X minimiza y «Ocultar»
  esconde; el botón de la cabecera devuelve el launcher.
- Temporizadores con `vi.useFakeTimers()`: sin burbuja antes del retraso, una
  sola burbuja después, pausa con el panel abierto y con la pestaña oculta, y
  cooldown tras cerrar.
- `FinnyAvatar`: `resting` dibuja ojos cerrados sin `zzz`; `asleep` conserva el
  estado rosa; la animación no rompe `prefers-reduced-motion`.
- `tests/tour.spec.ts`: paso «Meet Finny» con Finny oculta.
- Cadenas nuevas en `es.json` y `en.json` (`finny.hide`, `finny.summon`,
  `finny.wake`…), sin literales en el JSX.
- Entrada user-facing en
  `apps/webClient/src/presentation/data/changelog.ts` (ES/EN): «Finny ya se puede
  cerrar y llamar cuando la necesites; ahora despierta al abrirla y sus avisos
  aparecen sobre ella de vez en cuando».
- `docs/epica-17-...md` actualizado al cerrar y `README.md` con una línea sobre
  que Finny se oculta por dispositivo.

**Criterios de aceptación:**

- Los tests nuevos fallan con el código actual y pasan con el cambio.
- `pnpm typecheck`, lint y la suite de `webClient` en verde.
- Sin `skip` ni aserciones debilitadas.
- `docs/changelog.md` no se edita a mano.

---

## Matriz de trazabilidad

| Petición del usuario | Historia |
|---|---|
| «quiero que Finny se pueda cerrar» | 17.1 (+ 17.6) |
| «está en pantalla en todo momento y afecta cuando hay un botón debajo» | 17.1, 17.4, 17.6 |
| «verifica cuál es la mejor vía: minimizar o cerrar» | Decisión de diseño + 17.1 + 17.2 |
| «un botón para llamarla» | 17.2 |
| «cuando está dormida y la llamo, animación de despertar y abre su chat» | 17.3 |
| «los insights con retraso y sobre Finny, no al costado» | 17.4 |
| «mostrarse ocasionalmente» | 17.4 |
| «a menos que el usuario esté interactuando» | 17.5 |

## Orden sugerido

1. **17.6** — estado y persistencia (sin esto no hay nada que cerrar).
2. **17.1** — ocultar/minimizar y sus textos.
3. **17.2** — botón de la cabecera.
4. **17.3** — despertar y apertura del chat.
5. **17.4** — burbuja con retraso e intervalo.
6. **17.5** — pausa por interacción.
7. **17.7** y **17.8** — animación/accesibilidad y cierre de tests + changelog.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un usuario oculta a Finny y no encuentra cómo volver | El botón de la cabecera es permanente y con texto; el tour también la llama |
| El estado compartido provoca renders en cascada del dashboard | Contexto pequeño y memoizado; solo consumen `FinnyRail` y `DashboardHeader` |
| Romper el tour o `tests/tour.spec.ts` | 17.6 incluye el caso explícito de Finny oculta |
| La burbuja tapa el quick-add en móvil | Misma caja de colisión y `clamp` que el launcher; comprobado a 320 px |
| Timers en segundo plano acumulando avisos | Cadena de `setTimeout` única + `visibilityState` (17.5) |
| Cambiar `asleep` y romper el estado “sin clave” | `resting` es una prop nueva; `asleep` conserva color, `zzz` y textos |

## Criterios de «done» de la épica

- Finny se puede ocultar, se recuerda por dispositivo y se llama desde la
  cabecera sin recargar.
- Al llamarla se reproduce la animación de despertar y el chat queda listo para
  escribir; sin conexión, el aviso de siempre sigue siendo honesto.
- Los insights ya no viven al costado: aparecen sobre el avatar, con retraso,
  uno a la vez y solo cuando el usuario no está interactuando.
- Nada de esto rompe el tour, el estado “Finny dormida” (sin proveedor) ni
  `prefers-reduced-motion`.
- Tests, typecheck y lint en verde, changelog de usuario actualizado y este
  documento cerrado con lo realmente implementado.

---

## Cierre de implementación (7 de diciembre de 2026)

Las ocho historias están en la rama `feature/mykin-89-epic-17-finny-control`:

- **17.6 / 17.1** — `FinnyVisibilityProvider` conserva `open | minimized |
  hidden` en `bg_finny_visibility`. «Ocultar a Finny» es un botón con texto en
  la cabecera del panel (escritorio) o en el pie del formulario (móvil); la X,
  el backdrop y `Escape` minimizan. El tour sigue revelando a Finny sin escribir
  la preferencia.
- **17.2** — `DashboardHeader` muestra «Llamar a Finny» solo en `hidden`, con
  avatar, etiqueta accesible y texto oculto por debajo de `sm`. El foco pasa al
  launcher al llamarla.
- **17.3** — `FinnyAvatar` acepta `resting` (ojos cerrados, sin `zzz`, sin
  balanceo) y conserva `asleep` para el estado sin proveedor. El launcher
  reproduce `finny-wake` durante 500 ms, ignora clics repetidos y abre el panel
  con el foco en el composer; con movimiento reducido abre de inmediato.
- **17.4 / 17.5** — se retiraron la tarjeta lateral y los tres puntos. Una sola
  burbuja (`≤ 16rem`) aparece sobre el avatar tras 10 s y después cada 18 s;
  descarta insights sin datos, se oculta a los 7 s y no se programa mientras el
  panel está abierto, el puntero está encima, se arrastra, el composer tiene el
  foco, hay una respuesta pendiente o la pestaña está oculta. Cerrar el panel o
  soltar un arrastre deja un cooldown de 15 s; mientras el chat está abierto la
  burbuja no se programa, así que enviar un mensaje tampoco la dispara.
- **17.7** — `finny-wake`, `finny-bubble-in` y `finny-bubble-out` animan solo
  `transform`/`opacity`; los tres bloques de `prefers-reduced-motion` los
  desactivan. La burbuja no usa `aria-live`; los controles nuevos tienen
  etiqueta, foco visible y `aria-expanded` en el launcher.
- **17.8** — pruebas de `FinnyAvatar` con `react-dom/server` (resting/asleep),
  pruebas E2E de ocultar/llamar/foco/persistencia y de la burbuja con reloj
  simulado, textos ES/EN, entrada pública en `changelog.ts` y esta nota.

**Verificación ejecutada:** `check-types` en verde; Vitest focal 10/10;
Playwright `tests/tour.spec.ts` 8/8 (con landing en :4321 para el enlace del
changelog); build de producción en verde; ESLint focal de los archivos tocados
en verde. El lint global del paquete sigue reportando la deuda previa ajena a
esta épica. No se editó `docs/changelog.md` a mano.
