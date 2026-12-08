# Épica 15 — Moneda en grupos compartidos (conversión FX + aviso)

**Fecha:** 4 de diciembre de 2026
**Rama de trabajo:** `feature/mykin-28-7-2-optimizacion-cliente-code-split-lazy`
**Estado:** Planificación. Ninguna de las historias está implementada todavía.

Edge case detectado probando la creación de grupos: cuando usuarios con monedas
distintas (ej. EUR vs COP) comparten transacciones y presupuesto, la moneda
dominante es la del propietario del grupo, y el miembro ve valores con el
símbolo cambiado pero el número sin convertir (€4.811,70 vs $4.811,70).

---

## Resumen del problema

- Grupo creado por un usuario con moneda X → X es la moneda "dominante".
- Un miembro con moneda Y ve los valores compartidos formateados con el símbolo
  de X pero con la magnitud original (sin conversión), lo que produce cifras
  engañosas.
- No existe hoy aviso ni conversión.

## Solución propuesta (dos capas)

1. **Aviso (UX):** mostrar un banner informativo en el panel de familia cuando
   algún miembro tiene moneda distinta a la dominante, explicando que los
   valores mostrados están en la moneda del propietario y que los miembros con
   otra moneda ven cifras no convertidas (o convertidas si se activa la capa 2).
2. **Conversión (opcional, por miembro):** si el miembro tiene otra moneda,
   convertir los valores compartidos a la moneda dominante del grupo usando una
   API de exchange con caché diaria en backend. La moneda/símbolo dominante
   sigue siendo la del propietario; la conversión solo afecta al valor mostrado
   al miembro.

## API de exchange recomendada

- **Primaria:** [Frankfurter](https://frankfurter.dev/) — gratuita, sin API
  key, referencia oficial (ECB + 112 bancos centrales), 219 monedas, base
  arbitraria, historial desde 1948, self-hostable. Ideal para EUR/USD/COP.
- **Alternativa:** ExchangeRate-API (1.500 req/mes gratis, base arbitraria,
  actualización diaria; de pago para hourly).
- Reutilizar el patrón existente: `CurrencyService` del backend ya tiene caché
  Redis (`bg:exchange_rates:latest`, TTL 1h) y endpoint `/currency/convert`.
  Extender para soportar caché diaria y base por grupo si hace falta.

---

## Épica 15 — Moneda en grupos compartidos

**Tipo:** Feature + UX + integración externa
**Prioridad:** Media-Alta
**Estimación:** 1–2 semanas

### Objetivo

Que los valores compartidos en un grupo se muestren de forma correcta y
transparente cuando los miembros tienen monedas distintas, evitando cifras
engañosas, mediante aviso y conversión opcional con caché diaria.

### Historias

#### 15.1 — Aviso de moneda distinta en el panel de familia

- **Como** miembro de un grupo con moneda distinta a la del propietario,
  **quiero** ver un aviso claro de que los valores compartidos se muestran en
  la moneda del propietario, **para** no confundirme con cifras que no
  corresponden a mi moneda.
- **Archivos:**
  - `apps/webClient/src/presentation/components/family/family-panel.tsx`
  - `apps/webClient/src/infrastructure/i18n/locales/{en,es}.json`
- **Criterios de aceptación:**
  - El aviso aparece solo cuando `group.currency !== user.currency`.
  - Texto localizado en ES/EN.
  - No bloquea la interacción; es informativo (banner dismissible).
  - Con `prefers-reduced-motion`, sin animación.

#### 15.2 — Moneda dominante del grupo en GroupView

- **Como** sistema, **quiero** exponer la moneda dominante del grupo (la del
  owner) en `GroupView`, **para** que el frontend y los servicios de
  conversión sepan a qué moneda convertir.
- **Archivos:**
  - `apps/api/src/domain/group/group.entity.ts` (añadir `currency` o derivar
    del owner)
  - `apps/api/src/application/group/group.service.ts` (`getMine`, `create`)
  - `apps/webClient/src/adapters/http/family.repository.ts` (tipo `Family`)
- **Criterios de aceptación:**
  - `GroupView.currency` refleja la moneda del owner al crear el grupo.
  - Si el owner cambia su moneda, la moneda del grupo se congela a la de
    creación (estabilidad).
  - Test unitario de `GroupService`.

#### 15.3 — Integración de API de exchange con caché diaria

- **Como** sistema, **quiero** obtener tasas de cambio actualizadas cada día
  desde una API externa (Frankfurter) con caché Redis, **para** convertir
  valores entre monedas sin depender de tasas fijas.
- **Archivos:**
  - `apps/api/src/infrastructure/currency/currency.service.ts` (extender)
  - `apps/api/src/infrastructure/currency/currency.module.ts`
  - Config/env: `EXCHANGE_API_BASE_URL`, `CURRENCY_CACHE_TTL_SECONDS`
- **Criterios de aceptación:**
  - `convert({from, to, amount})` usa caché diaria (TTL 24h) y refresca una
    vez al día.
  - Fallback a tasas por defecto si la API falla (sin NaN, sin 500).
  - Log estructurado en caso de fallo.
  - Test unitario con mock de la API.

#### 15.4 — Conversión de valores compartidos a la moneda dominante

- **Como** miembro con moneda distinta, **quiero** ver los valores compartidos
  convertidos a la moneda del propietario, **para** entender las cifras en el
  contexto del grupo.
- **Archivos:**
  - `apps/api/src/application/dashboard/services/transaction.service.ts`
  - `apps/api/src/application/dashboard/services/budget.service.ts`
  - `apps/webClient/src/presentation/utils/currencyService.ts`
- **Criterios de aceptación:**
  - Los valores compartidos se convierten a `group.currency` al mostrarse.
  - El valor original (moneda del miembro) se conserva en BD; no se reescribe.
  - Si la conversión falla, se muestra el valor sin convertir con aviso.
  - Tests de conversión.

#### 15.5 — Indicador visual de "convertido"

- **Como** miembro, **quiero** ver un indicador (badge/tooltip) cuando un
  valor ha sido convertido, **para** saber que no es el monto original.
- **Archivos:**
  - `apps/webClient/src/presentation/components/ui/converted-badge.tsx` (NEW)
  - Componentes de transacciones/presupuestos compartidos
- **Criterios de aceptación:**
  - Badge visible solo en valores convertidos.
  - Tooltip muestra moneda original y tasa aplicada.
  - Accesible.

#### 15.6 — Tests y fallback

- **Como** equipo, **quiero** tests unitarios y e2e para conversión y aviso,
  incluyendo fallback cuando la API falla.
- **Archivos:**
  - `apps/api/test/currency-group.spec.ts` (NEW)
  - `apps/webClient/tests/currency-conversion.spec.ts` (actualizar)
- **Criterios de aceptación:**
  - Conversión correcta EUR↔COP↔USD.
  - Fallback sin NaN cuando la API falla.
  - Aviso visible solo con monedas distintas.

#### 15.7 — Documentación

- **Como** equipo, **quiero** documentar la moneda dominante del grupo, la
  conversión y la API de exchange en README y changelog.
- **Archivos:**
  - `README.md`
  - `apps/webClient/src/presentation/data/changelog.ts`
- **Criterios de aceptación:**
  - README explica la moneda dominante y la conversión.
  - Entrada de changelog user-facing.

### Dependencias y riesgos

- Depende de Épica 3 (grupos/familia) — ya implementada.
- Depende de la infraestructura de currency existente (CurrencyService, Redis).
- Riesgo: la API externa puede caer; mitigar con caché diaria + fallback a
  tasas por defecto.
- Riesgo: tasas desactualizadas si el caché no se refresca; usar TTL 24h y
  refresco en background.
- Riesgo: precisión de conversión (COP sin decimales); redondear según
  `CURRENCY_PRECISION_MAP`.

### Fuera de alcance

- No se implementa conversión automática para transacciones personales (solo
  compartidas en grupo).
- No se añaden nuevas monedas más allá de USD/EUR/COP en esta etapa.
- No se cambia la moneda dominante una vez creado el grupo (se congela).

### Orden sugerido

1. 15.2 (moneda dominante) → 15.1 (aviso) → 15.3 (API) → 15.4 (conversión)
   → 15.5 (indicador) → 15.6 (tests) → 15.7 (docs).

### Criterios de "done"

| Historia | Criterio |
|---|---|
| 15.1 | Aviso visible solo con monedas distintas; localizado. |
| 15.2 | GroupView.currency correcto; tests pasan. |
| 15.3 | Conversión con caché diaria; fallback OK. |
| 15.4 | Valores compartidos convertidos; original preservado. |
| 15.5 | Badge/tooltip en valores convertidos. |
| 15.6 | Tests unitarios + e2e pasan. |
| 15.7 | README + changelog actualizados. |
