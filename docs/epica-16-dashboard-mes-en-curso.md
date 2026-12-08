# Épica 16 — Dashboard del mes en curso e histórico en Informes

**Fecha:** 6 de diciembre de 2026
**Estado:** Planificación. Ninguna historia implementada.
**Tipo:** Fix de comportamiento + UX + coherencia de datos
**Prioridad:** Alta (el dashboard es la pantalla de entrada y hoy da cifras que el
usuario no espera)

---

## Resumen del problema

El dashboard muestra hoy el **acumulado histórico** de todas las transacciones del
usuario, sin ningún filtro de fecha:

- `GET /dashboard/overview` suma `transactions` sin `WHERE` de fecha y devuelve
  `income`, `expenses`, `balance` y `period: new Date()`.
- `GET /dashboard/expense-breakdown` agrupa por categoría **todo** el histórico.
- `GET /dashboard/recent-summary` devuelve la porción reciente de movimientos pero
  su `aggregate` también es *all-time*.

Consecuencia: un usuario con cuatro años de historial abre el dashboard y ve
cifras acumuladas de su vida financiera cuando lo único que quería saber era
cómo va **su mes**. Peor aún: la etiqueta de periodo que acompaña a las tarjetas
muestra la fecha de hoy, lo que refuerza la lectura equivocada de que ese
acumulado es el mes.

El histórico sí tiene su sitio natural: la página **Informes**, que ya trabaja
con rangos (`start`/`end`) y ofrece `Mes`, `Trimestre`, `Año` y `Todo el tiempo`.
Lo que falta es que ese histórico sea explícito, legible y con el mismo alcance
de datos que tenía el dashboard.

## Lo que ya existe (no hay que inventarlo)

| Pieza | Estado |
|---|---|
| `GET /reports/overview?start&end` | Devuelve mensualidades del rango |
| `GET /reports/categories?start&end` | Desglose por categoría del rango |
| `GET /reports/weekly?start&end` | Serie semanal del rango |
| Selector `Mes / Trimestre / Año / Todo el tiempo` | Ya está en `reportsPage.tsx` |
| Tarjetas Ingresos, Gastos, Ahorro y tasa de ahorro | Ya están en la pestaña Resumen |
| Export PDF/Excel | Ya existe (por año) |

Lo que **no** existe: balance acumulado como KPI explícito, un atajo desde el
dashboard al histórico, y paridad de alcance entre las dos pantallas.

## Hallazgo de coherencia (importante)

El dashboard suma las transacciones de los familiares que las comparten
(`FamilyScopeService.visibleUserIds` + conversión por moneda). Informes filtra
solo por `userId`. Es decir: **hoy el total histórico del dashboard y el de
Informes no coinciden** para quien tiene grupo familiar. Si el dashboard pasa a
mostrar el mes, esa diferencia se hace más visible porque el número “grande” se
moverá de pantalla. Hay que decidir y dejar una sola regla.

Decisión propuesta: **Informes usa el mismo alcance que el dashboard** (propias +
compartidas por el grupo con conversión), y se documenta en el README. Si se
prefiere lo contrario, la UI debe decirlo explícitamente; lo que no puede pasar
es que dos pantallas den totales distintos sin explicación.

---

## Épica 16 — Dashboard del mes en curso

### Objetivo

Que el dashboard responda a una sola pregunta —**cómo va mi mes**— con cifras
del mes calendario en curso, y que el resumen histórico (el acumulado de siempre)
viva en Informes, visible y filtrable, sin pérdida de información y con el mismo
alcance de datos en ambas pantallas.

### Fuera de alcance

- No se cambia el cálculo de presupuestos (`BudgetProgress` ya trabaja con el
  periodo del propio presupuesto).
- No se añade comparación mes actual vs mes anterior ni proyecciones.
- No se cambia la exportación a PDF/Excel (sigue siendo por año).
- No se toca la landing ni el changelog público salvo la entrada de la historia
  16.8.

---

## Historias

### 16.1 — Dashboard con las cifras del mes en curso

**Como** usuario con años de historial en la app,
**quiero** que el resumen del dashboard muestre solo el mes en curso,
**para** entender de un vistazo cómo va mi mes sin confundirlo con mi acumulado
histórico.

**Archivos:**
- `apps/api/src/adapters/dashboard/http/overview.controller.ts`
- `apps/api/src/application/dashboard/services/overview.service.ts`
- `apps/api/src/adapters/dashboard/persistence/overview.repository.ts`
- `apps/webClient/src/adapters/query/dashboard.tsx`
- `apps/webClient/src/presentation/pages/dashboard/dashboardPage.tsx`
- `apps/webClient/src/presentation/components/dashboard/overview/overview-card.tsx`
- `apps/webClient/src/infrastructure/i18n/locales/{es,en}.json`

**Criterios de aceptación (Gherkin):**

```gherkin
Escenario: Cifras del mes calendario en curso
  Dado que tengo transacciones en enero, en noviembre y en diciembre de 2026
  Y hoy es 6 de diciembre de 2026
  Cuando abro el dashboard
  Entonces el saldo, los ingresos y los gastos suman solo las transacciones
    del 1 al 31 de diciembre de 2026
  Y ninguna transacción de noviembre altera esas cifras

Escenario: Mes vacío
  Dado que no tengo transacciones en el mes en curso
  Cuando abro el dashboard
  Entonces las tres tarjetas muestran 0 (no el histórico)
  Y veo el estado vacío con el atajo para registrar un movimiento

Escenario: Los límites del mes respetan la zona horaria del usuario
  Dado que mi zona horaria es America/Bogota y registro un gasto el
    1 de diciembre a las 00:30 hora local
  Cuando abro el dashboard
  Entonces ese gasto cuenta en diciembre y no en noviembre

Escenario: Una transacción nueva se refleja en el mes
  Dado que estoy en el dashboard con el resumen de diciembre cargado
  Cuando registro un gasto con fecha de hoy
  Entonces las tarjetas de gastos y saldo se actualizan sin recargar la página

Escenario: La etiqueta del periodo no engaña
  Dado que el resumen es del mes en curso
  Cuando miro la cabecera de las tarjetas
  Entonces leo el nombre del mes y el año ("Diciembre 2026")
  Y no la fecha del día como si fuera el periodo acumulado
```

**Notas de implementación:** el endpoint acepta `start`/`end` opcionales y, sin
parámetros, devuelve el mes en curso calculado en la zona del usuario. El filtro
va en SQL (índice por `userId` + fecha), no en memoria: el payload no debe crecer
con el histórico.

---

### 16.2 — Desglose de categorías alineado al mes

**Como** usuario que revisa el dashboard,
**quiero** que el desglose de gastos por categoría cubra el mismo mes que las
tarjetas,
**para** que las cifras de la página sean coherentes entre sí y pueda confiar en
ellas.

**Archivos:**
- `apps/api/src/adapters/dashboard/http/expense-category.controller.ts`
- `apps/api/src/application/dashboard/services/overview.service.ts`
  (`getExpenseBreakdown`)
- `apps/webClient/src/presentation/pages/dashboard/dashboardPage.tsx`
- `apps/webClient/src/presentation/components/dashboard/deferred-expense-categories.tsx`

**Criterios de aceptación:**

- El total del desglose coincide con la tarjeta de gastos del mes (±0,01 por
  redondeo).
- Solo aparecen categorías con gasto en el mes en curso.
- «Mayor categoría» se calcula con el mes, no con el histórico.
- El pie del gráfico muestra el mes en curso, no la fecha de hoy.
- Si el mes no tiene gastos, el bloque muestra su estado vacío (no un gráfico a
  cero con categorías viejas).
- Los depósitos a metas de ahorro siguen excluidos del gasto, como hoy.

---

### 16.3 — Resumen histórico visible y filtrable en Informes

**Como** usuario que quiere revisar su historia completa,
**quiero** encontrar en Informes el acumulado que antes veía en el dashboard,
**para** consultarlo cuando lo necesite sin que me confunda a diario.

**Archivos:**
- `apps/webClient/src/presentation/pages/dashboard/reportsPage.tsx`
- `apps/webClient/src/presentation/components/dashboard/reports/overview-tab.tsx`
- `apps/webClient/src/adapters/query/reports/reportsQuery.tsx`
- `apps/api/src/application/dashboard/services/reports.service.ts`
- `apps/api/src/adapters/dashboard/persistence/reports.repository.ts`

**Criterios de aceptación (Gherkin):**

```gherkin
Escenario: Histórico acumulado disponible
  Dado que tengo cuatro años de transacciones
  Cuando en Informes selecciono "Todo el tiempo"
  Entonces veo ingresos, gastos, ahorro, tasa de ahorro y balance acumulados
    desde mi primera transacción
  Y el balance acumulado se muestra como tarjeta propia

Escenario: Cambio de rango sin recargar
  Dado que estoy en Informes con "Año" seleccionado
  Cuando cambio a "Mes", "Trimestre" o "Todo el tiempo"
  Entonces los KPIs y las gráficas se recalculan para el nuevo rango
  Y la página no se recarga ni pierde la pestaña activa

Escenario: Sin datos en el rango
  Dado que no tengo transacciones en el rango elegido
  Entonces veo un estado vacío con un atajo para registrar un movimiento
  Y no veo ceros sin explicación ni gráficas rotas

Escenario: El export sigue igual
  Dado que estoy en Informes
  Cuando exporto a PDF o Excel
  Entonces el archivo se descarga con el año en curso como hasta ahora
```

**Nota:** `all` ya existe en el selector y calcula `start = 1900-01-01`; la
historia cubre que el resultado sea correcto y legible, no crear el selector
desde cero.

---

### 16.4 — Mismo alcance de datos en Dashboard e Informes

**Como** usuario con grupo familiar,
**quiero** que el total que veo en Informes coincida con el que veía en el
dashboard,
**para** no encontrarme dos cifras distintas para el mismo periodo y tener que
adivinar cuál es la buena.

**Archivos:**
- `apps/api/src/application/dashboard/services/reports.service.ts`
- `apps/api/src/adapters/dashboard/persistence/reports.repository.ts`
- `apps/api/src/application/group/family-scope.service.ts` (reutilizar)
- `README.md` (documentar la regla)

**Criterios de aceptación:**

- Para un usuario sin grupo, el histórico de Informes coincide exactamente con
  la suma de sus transacciones (±0,01).
- Para un usuario con grupo, el histórico incluye las transacciones que sus
  familiares comparten, igual que hacía el dashboard, y las convierte a la
  moneda del usuario antes de sumar.
- Las transacciones marcadas como privadas por un familiar siguen fuera del
  total.
- Un test compara ambos cálculos para el mismo usuario y periodo y exige el
  mismo resultado.
- El README explica qué incluye el histórico y con qué moneda se suma.

---

### 16.5 — Puente del dashboard al histórico

**Como** usuario que acaba de ver su mes,
**quiero** un atajo claro hacia mi histórico,
**para** llegar al acumulado en un clic cuando lo necesito, sin buscarlo.

**Archivos:**
- `apps/webClient/src/presentation/components/dashboard/overview/overview-card.tsx`
- `apps/webClient/src/presentation/pages/dashboard/reportsPage.tsx`
- `apps/webClient/src/presentation/utils/routes.ts`
- `apps/webClient/src/infrastructure/i18n/locales/{es,en}.json`

**Criterios de aceptación:**

- La cabecera del resumen incluye un enlace «Ver histórico» que navega a
  Informes con el rango «Todo el tiempo» ya seleccionado (`?rango=all`).
- Al llegar desde ese enlace, el selector muestra «Todo el tiempo» y los datos
  corresponden a ese rango.
- Si se entra a Informes por el menú, el rango por defecto no cambia.
- El enlace es accesible por teclado, con `aria-label` y texto localizado ES/EN.
- No añade un segundo CTA en la misma tarjeta.

---

### 16.6 — Backend: rango de fechas en los endpoints del dashboard

**Tipo:** Tarea técnica (no entrega valor por sí sola).

**Alcance:**
- `GET /dashboard/overview` y `GET /dashboard/expense-breakdown` aceptan
  `start` y `end` (ISO `YYYY-MM-DD`) y, sin ellos, usan el mes en curso.
- Validación: ambos o ninguno; `start < end`; 400 con mensaje claro si no.
- El filtro se aplica en SQL sobre `transactions.date`.
- `getRecentSummary` mantiene la porción reciente y su `aggregate` pasa a ser
  del mismo periodo que el resumen (o se retira si queda sin consumidor).
- Swagger actualizado con los nuevos parámetros.

**Criterios de aceptación:**
- Con `start`/`end` explícitos devuelve exactamente ese rango.
- Sin parámetros devuelve el mes en curso en la zona del usuario.
- Un rango invertido o a medias responde 400, nunca 500.
- Consulta con índice: `EXPLAIN` no muestra `Seq Scan` sobre `transactions` con
  10.000 filas de prueba.

---

### 16.7 — Tests del periodo y del alcance

**Tipo:** Tarea técnica.

**Alcance:**
- Unitarios de `OverviewService`: mes actual, rango explícito, mes vacío, cambio
  de mes en zona horaria distinta, grupo familiar con conversión.
- Unitarios de `ReportService`: rango `all`, balance acumulado, alcance familiar.
- Componente/página: `OverviewCard` formatea el periodo como mes y año.
- E2E (si ya hay arnés): dashboard con datos de dos meses muestra solo el actual;
  Informes con `?rango=all` muestra el acumulado.

**Criterios de aceptación:**
- Los tests nuevos fallan con el código actual y pasan con el cambio.
- `pnpm typecheck`, lint y la suite del paquete en verde.
- Sin `skip` ni aserciones debilitadas para hacerlos pasar.

---

### 16.8 — Documentación y changelog

**Como** equipo y como usuario,
**quiero** que el cambio quede documentado y anunciado,
**para** que nadie vuelva a interpretar el dashboard como un acumulado.

**Alcance:**
- `README.md`: el dashboard muestra el mes en curso; los rangos y el acumulado
  viven en Informes; alcance familiar y moneda del histórico.
- `apps/webClient/src/presentation/data/changelog.ts`: entrada user-facing ES/EN
  («Tu dashboard ahora muestra el mes en curso; tu histórico completo está en
  Informes»), con `highlight: true` solo si es la más reciente.
- `docs/changelog.md` **no se toca a mano**: lo escribe `scripts/version-bump.mjs`.

**Criterios de aceptación:**
- El README describe el comportamiento real (verificado contra el código).
- La entrada del changelog no promete más de lo que hace la app.
- Sin jerga técnica en el texto de usuario.

---

## Matriz de trazabilidad

| # | Tipo | Depende de | Valor |
|---|---|---|---|
| 16.1 | Historia | 16.6 | El usuario entiende su mes |
| 16.2 | Historia | 16.6 | Cifras coherentes en la página |
| 16.3 | Historia | — | El histórico sigue accesible |
| 16.4 | Historia | 16.3 | Una sola verdad entre pantallas |
| 16.5 | Historia | 16.3 | Descubribilidad del histórico |
| 16.6 | Tarea | — | Habilita 16.1 y 16.2 |
| 16.7 | Tarea | 16.1–16.6 | Evita regresiones |
| 16.8 | Tarea | 16.1–16.5 | Cierra el cambio |

## Orden de ejecución

1. **16.6** (backend con rango) — sin esto, 16.1 y 16.2 no son testeables.
2. **16.1** y **16.2** (dashboard del mes + desglose coherente).
3. **16.3** y **16.4** (histórico en Informes y alcance familiar).
4. **16.5** (atajo «Ver histórico»).
5. **16.7** y **16.8** (tests y documentación).

## Riesgos

- **Datos que “desaparecen”**: quien estaba acostumbrado a ver su acumulado en el
  dashboard puede pensar que perdió información. Mitigación: enlace «Ver
  histórico» (16.5) + entrada de changelog (16.8).
- **Desfase de zona horaria**: calcular el mes en el servidor con UTC puede
  mover transacciones de fin de mes. Mitigación: usar la zona del usuario, igual
  que ya hace el desglose actual.
- **Doble fuente de verdad**: si Informes y dashboard calculan distinto, el
  usuario pierde confianza. Mitigación: 16.4 con test comparativo.
- **Rendimiento**: añadir `WHERE` de fecha debería mejorar el plan de consulta,
  pero conviene verificar el índice antes de dar por hecho la mejora.

## Criterios de “done” de la épica

| Criterio | Cómo se comprueba |
|---|---|
| Dashboard solo del mes en curso | Test de servicio + revisión manual con dos meses de datos |
| Desglose coherente con las tarjetas | Diferencia ≤ 0,01 en test |
| Histórico visible y filtrable en Informes | Recorrido de los cuatro rangos |
| Totales iguales entre pantallas | Test comparativo (16.4) |
| Navegación Dashboard → Informes | Enlace y `?rango=all` verificados |
| Sin regresiones | `pnpm typecheck`, lint y suite del paquete |
| Documentado | README + changelog de usuario |
