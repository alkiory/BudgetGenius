# Épica 18 (fix) — Ingresos/gastos compartidos al revés y alcance del Ritmo del mes

Estado: planificación. Sin cambios de código todavía.
Solicitud que la origina (literal):

> «He encontrado un bug. Para los usuarios que comparten transacciones cuando un usuario agrega
> un ingreso para el otro usuario se refleja como gasto y cuando realiza un gasto lo ve como
> ingreso, parece que esta lógica está al revez. Verifica como funciona realmente. El componente
> de "Ritmo del mes" debe hacer enfasis en que ese componente solo aplica a los presupuestos
> que el/los usuarios crean y mostrar con una nube informativa una pista de qué va y en la
> pagina de presupuesto el detalle de todo. Organizala como épica fix.»

Son dos asuntos distintos que comparten superficie (el panel y la página de presupuestos), por
eso van en la misma épica pero en historias separadas:

1. **Signo del movimiento compartido** (ingreso ↔ gasto). Es el bug que bloquea la confianza en
   el panel familiar.
2. **Ritmo del mes**: hoy no dice a qué aplica y su pista solo existe como `title`; en pantalla
   táctil no hay nube. Falta el detalle completo en la página de presupuestos.

---

## 1. Lo que verifiqué en el código (cómo funciona realmente)

Convención de signo en todo el sistema: **`amount > 0` = ingreso, `amount < 0` = gasto**
(documentada en `apps/api/src/domain/dashboard/transaction.entity.ts`,
`apps/api/src/domain/dashboard/transaction-export-filters.ts` y
`apps/api/src/seed.ts`). El acta no se reescribe al compartirse: la fila conserva su `amount`.

| Superficie | Archivo | Qué hace con el signo |
| --- | --- | --- |
| Lista de movimientos (API) | `apps/api/src/adapters/dashboard/persistence/transaction.repository.ts` | Devuelve `amount` tal cual y añade `owner` (id + nombre). El filtro `type` traduce `income` → `amount > 0` y `expense` → `amount < 0`. |
| Tabla del libro | `apps/webClient/src/presentation/components/ui/table.tsx` | Color y `+`/`−` salen de `transaction.amount`. No hay columna de tipo. |
| Últimos movimientos | `apps/webClient/src/presentation/components/dashboard/recent-transactions.tsx` | Igual: `transaction.amount >= 0` pinta verde. |
| Panel (Resumen) | `apps/api/src/application/dashboard/services/overview.service.ts` | Ingresos = `SUM(amount)` de positivos; gastos = `ABS(SUM(amount))` de negativos; con monedas distintas convierte **por dueño** antes de sumar. |
| Informes | `apps/api/src/application/dashboard/services/reports.service.ts` | Mezcla los buckets de cada dueño y conserva `income`/`expenses`. |
| Presupuestos | `apps/api/src/adapters/dashboard/persistence/budget.repository.ts` | Solo cuenta `amount < 0` para gastar; los ahorros por `ABS` y vínculo a la categoría. |
| Aportación a presupuesto compartido | `apps/api/src/application/dashboard/services/budget.service.ts` | Un miembro solo escribe `manualSpent`; no puede reestructurar ni tocar transacciones ajenas. |

**Conclusión de la lectura:** en las rutas de lectura compartida no hay ninguna inversión de
signo. El API suma positivos como ingreso y negativos como gasto, y la UI pinta el signo
guardado. Por tanto la inversión que reporta el usuario solo puede nacer de un sitio que
**escriba** el signo al revés o de una fila ya guardada invertida. El único punto del código que
niega importes a propósito es la importación de hojas de cálculo:

- `apps/webClient/src/infrastructure/transactionSpreadsheetImport.ts` — cuando el archivo no
  trae columna de tipo y mezcla signos, se pregunta al usuario qué significa un importe positivo
  y, si responde «gasto», se niegan los positivos (`if (positiveSign === "expense") amount = -amount`).
  Una respuesta equivocada deja **todas** las filas del archivo con el signo contrario, y quien
  las ve —incluido el otro miembro de la familia— las ve invertidas.
- `apps/webClient/src/presentation/components/dashboard/transaction/add-transaction.tsx` y
  `.../transaction/transaction-form.tsx` — el signo se deriva del selector Gasto/Ingreso
  (`type === "expense" ? -abs : abs`); al editar, el selector se inicializa desde el signo de la
  fila (`transaction.amount >= 0 ? "income" : "expense"`).

Por eso la épica **no** afirma una línea culpable: la historia 18.1 convierte el reporte en una
prueba reproducible a dos cuentas, y la 18.2 corrige lo que esa prueba demuestre. Mientras tanto,
la 18.3 hace visible el tipo (insignia Ingreso/Gasto) para que una inversión deje de depender
del color y del `+`/`−`.

### Hallazgo colateral (fuera de alcance)

La tabla ofrece «Editar» en **todas** las filas, también en las de un familiar; al guardar, el
API responde 404 porque el `PUT` está limitado al dueño. No se corrige aquí para no ampliar el
alcance del fix de signos; se propone como tarjeta aparte.

---

## 2. El Ritmo del mes: lo que hace hoy

`apps/webClient/src/presentation/utils/month-pace.ts` (`computeMonthPace`):

- Recorre **solo presupuestos de gasto** (`isSpendingBudget`); las metas de ahorro quedan fuera
  porque su progreso es un objetivo, no un límite.
- De cada presupuesto aporta **la parte que cae en el mes**: uno mensual aporta todo, uno anual
  su parte diaria (31/365 en diciembre), uno que empieza o acaba a mitad de mes solo sus días.
- `spent` es el **gasto del mes del panel** (mismo importe que «Gastos Totales»): incluye los
  movimientos que la familia comparte y excluye los aportes a ahorro.
- `projected` es una proyección lineal: `gasto / días transcurridos × días del mes`.

`apps/webClient/src/presentation/components/dashboard/month-pace-card.tsx`:

- `InfoHint` solo escribe `title` y `aria-label`; en móvil y tableta **no hay nube**, así que la
  pista es invisible justo donde más falta hace.
- El subtítulo actual («Cómo va el mes frente a tus presupuestos activos») no aclara que solo
  cuentan presupuestos de **gasto**, ni que la comparación usa también el gasto de quienes
  comparten movimientos.

---

## 3. Decisiones

| Asunto | Decisión | Alternativas descartadas |
| --- | --- | --- |
| Causa del signo | No se parchea a ciegas: primero una spec a dos cuentas que reproduzca el reporte (18.1) y después el fix en el punto que demuestre (18.2). | «Cambiar el signo en el panel»: no hay punto que lo invierta; habría roto los casos correctos. |
| Tipo del movimiento | Insignia **Ingreso/Gasto** derivada del `amount` guardado, en la tabla y en Últimos movimientos, para filas propias y de familiares. | Columna nueva en base de datos: el signo ya es la fuente de verdad y no hace falta otra. |
| Ritmo del mes | Declarar el alcance en el subtítulo + nube informativa accesible (hover, foco y toque) con enlace a Presupuestos. | Solo ampliar el `title`: sigue invisible en táctil. |
| Detalle | Sección «Cómo se calcula» en la página de Presupuestos, no un modal del panel. | Modal en el panel: duplica contenido y tapa el propio panel. |
| Ahorro | Las metas de ahorro siguen fuera del ritmo; se dice explícitamente en la nube y en el detalle. | Incluirlas: compararía un objetivo con un límite y daría un ritmo falso. |

---

## 4. Historias

### 18.1 — Reproducir la inversión con dos cuentas y fijarla con una prueba

**Como** persona que comparte transacciones con su familia, **quiero** que exista una prueba que
reproduzca el caso de un ingreso y un gasto vistos desde la otra cuenta, **para** saber que la
corrección cubre exactamente lo que reporté y que no vuelve a pasar.

Criterios de aceptación

```gherkin
Escenario: dos miembros que comparten transacciones
  Dado un grupo con la cuenta A y la cuenta B, ambas con "compartir transacciones" activo
  Cuando A registra un ingreso de 100 y un gasto de 40
  Entonces la lista de B muestra el ingreso como positivo (Ingreso) y el gasto como negativo (Gasto)
  Y el panel de B suma 100 en Ingresos y 40 en Gastos Totales
  Y el resumen reciente y los informes de B repiten esas mismas cifras
  Y ninguna superficie de B muestra 100 como gasto ni 40 como ingreso

Escenario: monedas distintas
  Dado que A guarda en USD y B en EUR
  Cuando A registra el mismo ingreso y gasto
  Entonces B ve ambos importes convertidos a EUR conservando su tipo
  Y el signo no cambia por la conversión

Escenario: cuenta que no comparte
  Dado que B tiene "compartir transacciones" apagado
  Cuando A registra un movimiento
  Entonces B no lo ve y sus totales no cambian
```

- [x] Prueba de API a dos cuentas para `/transactions`, `/dashboard/overview`,
      `/dashboard/recent-summary` y `/reports/*`, con y sin moneda distinta.
- [x] La prueba falla hoy con el reporte del usuario o documenta el caso exacto (archivo
      importado, respuesta del selector de signo, fecha y moneda) que sí lo reproduce.
- [x] Se anota en la tarjeta el resultado: causa localizada o caso no reproducible.

#### Resultado de 18.1 (2026-12-07)

`apps/api/test/dashboard/family-shared-sign.spec.ts`: 9 escenarios sobre `AppModule` completo y el
Postgres de desarrollo, con dos cuentas reales por HTTP (la tasa de cambio se sustituye por
`from === to ? 1 : 2` para que el resultado no dependa del mercado, y el techo del throttler se
eleva solo para la suite).

- misma moneda: A ve +100 / −40 en `/transactions`, el filtro por tipo coincide con el signo, y el
  panel, `recent-summary` e informes de diciembre dicen 100 de ingreso, 40 de gasto y 60 de balance;
- moneda distinta: B (USD, sin historial aún) crea el par de enero y A lo lee convertido a EUR
  (200 / −80, panel 200/80/120) sin que ningún importe cambie de lado; B ve sus propios 100 / −40;
- privacidad: al apagar «compartir transacciones», B deja de publicar sus filas y el panel de enero
  de A queda en 0/0. La bandera es de quien publica, no de quien lee; la tarjeta MYKIN-99 la
  describía al revés y hay que corregirla;
- filas propias de A: +70 / −15 en febrero, sin contagio del caso compartido.

**Conclusión: el caso no se reproduce con datos nuevos.** El signo se conserva en todas las
superficies, también al convertir moneda. Las causas probables que quedan son una fila ya guardada
con el signo invertido (importación que eligió mal «importe positivo = gasto») o el selector
Gasto/Ingreso del formulario; 18.2 no tiene punto de lectura que corregir, así que la épica sigue
por 18.3 (hacer visible el tipo) y por una salida para filas antiguas.

### 18.2 — Corregir la inversión en el punto que la prueba demuestre

**Como** persona que comparte transacciones, **quiero** que los movimientos de mi familia
conserven su tipo al cruzar de cuenta, **para** poder confiar en los totales del panel.

Criterios de aceptación

```gherkin
Escenario: ingreso de un familiar
  Dado que mi familiar registra un ingreso
  Cuando abro mi panel
  Entonces aparece como ingreso, en verde y sumando a Ingresos

Escenario: gasto de un familiar
  Dado que mi familiar registra un gasto
  Cuando abro mi panel
  Entonces aparece como gasto, en rojo y sumando a Gastos Totales

Escenario: importación con signo ambiguo
  Dado un archivo sin columna de tipo y con importes positivos y negativos
  Cuando elijo qué significa un importe positivo
  Entonces los movimientos guardados respetan esa elección
  Y el otro miembro los ve con el mismo tipo que yo
```

- [ ] El fix va donde 18.1 lo demuestre (importación, formulario o lectura), con una prueba que
      falle antes y pase después.
- [ ] Si la causa es una fila ya guardada invertida, se documenta cómo detectarla y se ofrece una
      salida (no se reescriben datos del usuario sin su permiso).

### 18.3 — Tipo explícito en el libro

**Como** usuario con movimientos compartidos, **quiero** ver si cada línea es ingreso o gasto sin
depender del color, **para** detectar de un vistazo una fila con el signo equivocado.

Criterios de aceptación

```gherkin
Escenario: insignia en la tabla
  Dado que abro Movimientos
  Entonces cada fila muestra una insignia "Ingreso" o "Gasto" derivada de su importe
  Y la insignia aparece también en las filas de mis familiares

Escenario: nombre del familiar
  Dado un movimiento de mi familiar
  Entonces veo su nombre junto a la insignia
  Y mi propio nombre no se repite en mis filas

Escenario: lector de pantalla
  Dado un lector de pantalla
  Cuando recorro una fila
  Entonces anuncia el tipo con una etiqueta traducida, no solo el signo del importe
```

- [ ] Insignia en `table.tsx` y en `recent-transactions.tsx`, con los tokens de color existentes.
- [ ] Textos en `es`/`en` (`transactions.income` / `transactions.expense` ya existen; se añade lo
      que falte para la insignia).

### 18.4 — El Ritmo del mes declara a qué aplica

**Como** usuario del panel, **quiero** que la tarjeta diga que solo compara presupuestos de gasto
del mes, **para** no leerla como un balance de todo mi dinero.

Criterios de aceptación

```gherkin
Escenario: alcance visible
  Dado que abro el panel
  Entonces el subtítulo del Ritmo del mes dice que compara el gasto del mes con los presupuestos de gasto que caen en él
  Y aclara que las metas de ahorro no entran

Escenario: sin presupuesto de gasto
  Dado que solo tengo metas de ahorro
  Entonces la tarjeta muestra el estado vacío y explica que no hay presupuesto de gasto este mes
  Y el botón lleva a crear un presupuesto

Escenario: presupuesto compartido
  Dado un presupuesto de gasto que mi familia comparte conmigo
  Cuando entra en el mes
  Entonces cuenta en el ritmo, y la nube dice que se incluyen los presupuestos que puedo ver
```

- [ ] Subtítulo nuevo en `dashboard.monthPace.subtitle` (ES/EN), sin prometer más de lo que
      `computeMonthPace` hace.
- [ ] Estado vacío revisado para el caso «solo ahorro».

### 18.5 — Nube informativa accesible en el Ritmo del mes

**Como** usuario en móvil, **quiero** tocar el icono de información y leer una nube con la pista,
**para** entender la tarjeta sin adivinar.

Criterios de aceptación

```gherkin
Escenario: puntero
  Dado que paso el puntero por el icono de información
  Entonces aparece una nube con la explicación y un enlace a Presupuestos

Escenario: teclado
  Dado que llego al icono con Tab
  Cuando pulso Enter o Espacio
  Entonces la nube se abre y se puede cerrar con Escape
  Y el foco vuelve al icono

Escenario: toque
  Dado un dispositivo táctil sin hover
  Cuando toco el icono
  Entonces la nube se abre dentro de la pantalla, sin desbordar el panel
  Y se cierra al tocar fuera

Escenario: movimiento reducido
  Dado "prefers-reduced-motion"
  Entonces la nube aparece sin animación
```

- [ ] La nube no usa solo `title`; se implementa con un primitivo de la app (o uno nuevo en
      `components/ui`), con `role="dialog"`/`aria-expanded` y cierre por Escape y por toque fuera.
- [ ] Enlace a `RoutePaths.App/Budgets` con el ancla de la sección de detalle.

### 18.6 — Detalle del cálculo en la página de presupuestos

**Como** usuario que quiere entender el número, **quiero** una sección en Presupuestos con el
detalle completo del ritmo, **para** comprobar qué entra, qué no y cómo se prorratea.

Criterios de aceptación

```gherkin
Escenario: sección de detalle
  Dado que abro Presupuestos
  Entonces encuentro una sección "Cómo se calcula el ritmo del mes"
  Y explica el gasto del mes, la parte proporcional de cada presupuesto, los días restantes y la proyección

Escenario: qué no entra
  Entonces la sección dice que las metas de ahorro no cuentan y que los movimientos que no veo no suman

Escenario: enlace de vuelta
  Dado que llego desde la nube del panel
  Entonces la página me deja volver al panel sin perder el contexto
```

- [ ] Sección en `budgetsPage.tsx` o en `budget-detail.tsx` (decidir en implementación según el
      espacio; no duplicar la tarjeta del panel).
- [ ] El texto se apoya en las constantes de `month-pace.ts`, no en cifras escritas a mano.

### 18.7 — Pruebas del cálculo y de la nube (tarea)

- [ ] Casos de `computeMonthPace`: mes completo, presupuesto anual, ventana a mitad de mes,
      sin presupuestos de gasto, solo ahorro, día 1 (sin división por cero).
- [ ] Prueba de la nube: abre con clic, con Enter, cierra con Escape y con toque fuera.
- [ ] La prueba de 18.1 queda como red de seguridad del signo compartido.

### 18.8 — Textos y changelog (tarea)

- [ ] `apps/webClient/src/infrastructure/i18n/locales/es.json` y `en.json`: subtítulo, nube,
      sección de detalle, insignia.
- [ ] Entrada en `apps/webClient/src/presentation/data/changelog.ts` (ES/EN, más reciente
      primero, `highlight` solo en la última) describiendo lo que se ve: tipo visible en los
      movimientos, ritmo del mes explicado y su detalle en Presupuestos.
- [ ] `docs/changelog.md` no se toca a mano.

---

## 5. Trazabilidad

| Solicitud | Historia |
| --- | --- |
| «se refleja como gasto / lo ve como ingreso» | 18.1, 18.2 |
| «verifica cómo funciona realmente» | 18.1 (y sección 1 de este documento) |
| «el componente debe hacer énfasis en que solo aplica a los presupuestos que crean» | 18.4 |
| «nube informativa con una pista de qué va» | 18.5 |
| «en la página de presupuesto el detalle de todo» | 18.6 |
| «organízala como épica fix» | Épica 18 en FlowMit, Backlog, con 18.1–18.8 como hijas |

---

## 6. Orden sugerido

1. **18.1** — sin reproducción no hay fix honesto.
2. **18.2** — la corrección y su prueba.
3. **18.3** — visibilidad del tipo (hace verificable el resto).
4. **18.4 → 18.5 → 18.6** — alcance, nube y detalle.
5. **18.7 → 18.8** — pruebas y textos al final, cuando el comportamiento está cerrado.

---

## 7. Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El reporte no se reproduce con datos nuevos (fila antigua ya invertida) | 18.1 lo documenta y 18.2 propone una salida sin reescribir datos ajenos |
| Cambiar el signo en lectura rompe casos correctos | El fix va en el punto que la prueba demuestre, nunca en los agregados |
| La nube tapa el panel en pantallas pequeñas | Se posiciona dentro del contenedor y se prueba a 320 px |
| Duplicar la explicación en panel y presupuestos | El panel da la pista; el detalle vive solo en Presupuestos |
| Monedas distintas oscurecen el diagnóstico | 18.1 incluye el caso USD/EUR desde el principio |

## 8. Criterios de «done» de la épica

- [ ] Una prueba a dos cuentas demuestra el signo correcto en lista, panel, recientes, informes y
      presupuestos, con y sin moneda distinta.
- [ ] El tipo del movimiento se ve en el libro sin depender del color, también en filas de familiares.
- [ ] El Ritmo del mes dice su alcance, su nube funciona con puntero, teclado y toque, y su detalle
      completo está en Presupuestos.
- [ ] `es`/`en` completos, entrada de changelog publicada.
- [ ] Sin cambios en `main`, sin atribución en commits, `docs/changelog.md` sin editar a mano.
