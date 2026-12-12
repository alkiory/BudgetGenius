# Organización de solicitudes en épicas — BudgetGenius / My Kinyuu

**Fecha:** 3 de diciembre de 2026
**Rama de trabajo:** `feature/mykin-28-7-2-optimizacion-cliente-code-split-lazy`
**Estado:** Planificación. Ninguna de las historias está implementada todavía.

Este documento agrupa las solicitudes del usuario en épicas ejecutables, con
historias, criterios de aceptación, archivos afectados y dependencias. Se
sigue la convención de `docs/epica-6-*.md` y `docs/epica-7-*.md`.

---

## Resumen de solicitudes recibidas

1. **Límite de tarjetas.** La app permite crear tarjetas ilimitadas; debe
   limitarse a **4** (fix de posible bug / límite de producto en producción).
2. **Badge de nuevas features.** Las features nuevas deben resaltarse con un
   badge visible para el usuario.
3. **Landing interactiva.** La landing no debe mostrar capturas de pantalla,
   sino pequeños módulos interactivos con animaciones reales (mouse haciendo
   una transacción, moviéndose al dashboard y viendo cambios).
4. **Presentación de nuevas features en la landing.** Grupos/familia y
   tarjetas deben presentarse como módulos interactivos: un mouse agregando un
   familiar en un módulo y, en otro módulo, automatizando un pago de
   suscripción (iconos de Netflix y Codex).
5. **Referencias de diseño.** Tomar como referencia
   `https://www.wallymanager.com` y `https://flowmit.wrcodex.com`.
6. **Building blocks de animación.** Reutilizar los componentes de animación
   proporcionados (`AnimatedNumber`, `Skeleton`, `ProductPreview`,
   `LoginHero`, `SessionSplash`) como base técnica.

---

## Épica 8 — Limitar la creación de tarjetas a 4 (fix de producción)

**Tipo:** Fix / límite de producto
**Prioridad:** Alta (producción)
**Estimación:** 2–3 días

### Objetivo

Evitar que un usuario cree más de 4 tarjetas (débito + crédito en total),
tanto en el backend (fuente de verdad) como en el frontend (UX), de forma
consistente con el resto de los límites del producto.

### Historias

#### 8.1 — Backend: rechazar la 5.ª tarjeta

- **Como** sistema, **quiero** que `CardService.create` valide el conteo
  actual del usuario y lance `BadRequestException` (o equivalente) cuando ya
  tiene 4 tarjetas.
- **Archivos:**
  - `apps/api/src/application/cards/card.service.ts` (`create`)
  - `apps/api/src/adapters/cards/persistence/card.repository.ts`
    (añadir `countByUser(userId)`)
  - `apps/api/test/card-service.spec.ts`
- **Criterios de aceptación:**
  - `create` consulta el conteo antes de insertar.
  - Con 4 tarjetas existentes, la 5.ª devuelve `400` con mensaje localizable.
  - El mensaje de error es estable y documentado (para que el frontend lo
    mapee).
  - Test unitario: crear la 5.ª falla; crear la 4.ª succeeds; borrar una y
    volver a crear vuelve a permitirlo.

#### 8.2 — Frontend: deshabilitar “Añadir tarjeta” al llegar a 4

- **Como** usuario, **quiero** que el botón “Añadir tarjeta” se deshabilite
  (o muestre un tooltip) cuando ya tengo 4 tarjetas, para no intentar una
  acción que fallará.
- **Archivos:**
  - `apps/webClient/src/presentation/components/cards/cards-panel.tsx`
    (`openNew`, botón `Plus`)
  - `apps/webClient/src/infrastructure/i18n/locales/{en,es}.json`
    (nueva clave `cards.limitReached`)
- **Criterios de aceptación:**
  - Con `cards.length >= 4`, el botón principal está `disabled` y muestra
    `cards.limitReached` (ej. “Has alcanzado el máximo de 4 tarjetas”).
  - El estado vacío (“no hay tarjetas”) sigue mostrando el botón habilitado.
  - El modal de edición no se ve afectado (editar sigue permitido).
  - Test de componente: con 4 tarjetas, el botón está deshabilitado.

#### 8.3 — Backend + frontend: mensaje de error mapeado

- **Como** usuario, **quiero** que si por race condition el backend rechaza
  la 5.ª, la UI muestre el mensaje correcto en lugar de un toast genérico.
- **Archivos:**
  - `apps/webClient/src/adapters/query/cards.ts` (manejo de error)
  - `apps/webClient/src/presentation/components/cards/cards-panel.tsx`
    (`handleSubmit` catch)
- **Criterios de aceptación:**
  - El código de error del backend se traduce a `cards.limitReached`.
  - Cualquier otro error sigue mostrando `cards.saveError`.

### Dependencias y riesgos

- Requiere migración: no (solo validación de conteo).
- Riesgo: race condition entre dos peticiones concurrentes; mitigar con
  transacción o validación en BD (índice parcial / constraint). Decisión:
  validar en servicio + constraint de BD como defensa en profundidad.
- Riesgo de UX: usuarios que ya tengan >4 tarjetas en producción. Decisión:
  no borrar datos; solo bloquear nuevas creaciones. Mostrar aviso.

### Fuera de alcance

- No se cambia el modelo de datos ni se migran tarjetas existentes.
- No se limita el número de tarjetas por tipo (solo total).

---

## Épica 9 — Destacar features nuevas con badge “Nuevo”

**Tipo:** Feature de producto (descubrimiento)
**Prioridad:** Media
**Estimación:** 3–4 días

### Objetivo

Hacer visible para el usuario qué features son nuevas (grupos/familia,
tarjetas, pagos programados) mediante un badge “Nuevo” en la navegación y/o
en las secciones correspondientes, reutilizando el sistema de “unseen” ya
existente para el changelog.

### Historias

#### 9.1 — Componente `NewFeatureBadge`

- **Como** desarrollador, **quiero** un componente reutilizable
  `NewFeatureBadge` que muestre un pill “Nuevo” / “New” con animación sutil.
- **Archivos:**
  - `apps/webClient/src/presentation/components/ui/new-feature-badge.tsx` (NEW)
  - `apps/webClient/src/infrastructure/i18n/locales/{en,es}.json`
    (`common.newFeature`)
- **Criterios de aceptación:**
  - Props: `featureKey: string`, `children`.
  - Muestra el badge solo si `hasUnseenFeature(featureKey)` es true.
  - Al hacer clic / montar la feature, marca como vista (`markFeatureSeen`).
  - Respeta `prefers-reduced-motion`.

#### 9.2 — Persistencia de “visto” por feature

- **Como** sistema, **quiero** almacenar por usuario (o por dispositivo) qué
  features ya vio, para no mostrar el badge indefinidamente.
- **Archivos:**
  - `apps/webClient/src/presentation/utils/featureSeen.ts` (NEW, análogo a
    `changelogSeen.ts`)
  - Opcional: endpoint backend `PUT /api/user/seen-features` para persistir
    cross-device.
- **Criterios de aceptación:**
  - Versión MVP: `localStorage` con clave `seenFeatures` (array de keys).
  - Versión completa: persistencia en `user_settings` (migración).
  - Decisión recomendada: empezar con `localStorage` (MVP), migrar a BD si
    se requiere cross-device (coherente con el patrón del changelog).

#### 9.3 — Aplicar badge en navegación y secciones

- **Como** usuario, **quiero** ver el badge “Nuevo” junto a las entradas de
  menú de Grupos/Familia y Tarjetas, y en los headers de esas páginas.
- **Archivos:**
  - `apps/webClient/src/presentation/components/dashboard/sidebar.tsx`
  - `apps/webClient/src/presentation/pages/...` (cards, family)
  - `apps/webClient/src/presentation/components/ui/page-header.tsx`
- **Criterios de aceptación:**
  - Badge visible en sidebar para `family` y `cards` mientras no se hayan
    visitado.
  - Badge desaparece al visitar la sección.
  - No rompe el layout en mobile.

#### 9.4 — Integración con changelog

- **Como** sistema, **quiero** que el badge se alinee con las entradas del
  changelog (1.20 familia, tarjetas y pagos programados).
- **Criterios de aceptación:**
  - Las keys de feature coinciden con las versiones del changelog.
  - Al marcar el changelog como visto, se marcan también las features
    correspondientes (opcional).

### Dependencias y riesgos

- Depende de Épica 8 (tarjetas) para el badge de tarjetas.
- Riesgo: saturación visual si se marcan demasiadas features. Limitar a 3
  features simultáneas como máximo.

---

## Épica 10 — Landing interactiva con módulos animados

**Tipo:** Feature de marketing / rediseño de landing
**Prioridad:** Media-Alta
**Estimación:** 2–3 semanas (en fases)

### Objetivo

Reemplazar las capturas de pantalla estáticas de la landing por pequeños
módulos interactivos con animaciones reales (mouse simulado haciendo una
transacción, moviéndose al dashboard y viendo cambios), presentando las nuevas
features (grupos/familia y tarjetas) de forma viva e interactiva, tomando
como referencia `wallymanager.com` y `flowmit.wrcodex.com`.

### Referencias de diseño

- `https://www.wallymanager.com` — módulos interactivos, animaciones de
  mouse, presentación de features como demos vivos.
- `https://flowmit.wrcodex.com` — módulos de producto, animaciones fluidas,
  iconos animados en hover.
- `DESIGN.md` — tokens, tipografía, iconos Lucide AnimateIcons, aurora,
  Playfair solo en hero.

### Building blocks de animación (proporcionados por el usuario)

Los siguientes componentes se tomarán como referencia técnica y se adaptarán
al stack de la landing (Astro + React islands) o se portarán a Astro:

| Componente | Uso en la landing |
|---|---|
| `AnimatedNumber` | Contadores animados en módulos (saldo, gastos, ahorro). |
| `Skeleton` | Estados de carga de los módulos interactivos. |
| `ProductPreview` | Base para el mini-dashboard animado (kanban → finanzas). |
| `LoginHero` | Referencia de layout hero con preview de producto. |
| `SessionSplash` | Referencia de transición de carga. |

### Historias

#### 10.1 — Auditoría de la landing actual y plan de módulos

- **Como** equipo, **quiero** un inventario de las secciones actuales
  (Hero, Features, Showcase, HowItWorks, Security, FAQ) y decidir cuáles
  se convierten en módulos interactivos.
- **Archivos:**
  - `apps/landing/src/components/*.astro`
  - `docs/epica-10-landing-interactiva.md` (NEW, sub-plan)
- **Criterios de aceptación:**
  - Documento con la lista de módulos propuestos y su prioridad.
  - Decisión de qué capturas se eliminan y cuáles se mantienen como
    fallback (JS desactivado).

#### 10.2 — Infraestructura de módulos interactivos en Astro

- **Como** desarrollador, **quiero** un sistema para incrustar islas React
  interactivas en Astro con animaciones, respetando `prefers-reduced-motion`
  y degradando a imagen estática sin JS.
- **Archivos:**
  - `apps/landing/src/components/InteractiveModule.astro` (NEW)
  - `apps/landing/astro.config.mjs` (integración React)
  - `apps/landing/package.json` (dependencias React, framer-motion opcional)
- **Criterios de aceptación:**
  - Un módulo se renderiza como isla React con `client:visible`.
  - Con JS desactivado, se muestra una imagen estática (fallback).
  - `prefers-reduced-motion` desactiva las animaciones automáticas.
  - Build de landing pasa (`pnpm --filter landing build`).

#### 10.3 — Módulo “Transacción con mouse”

- **Como** visitante, **quiero** ver un mouse simulado haciendo una
  transacción (escribir concepto, importe, categoría) y viendo cómo aparece
  en la lista, para entender el producto sin leer.
- **Archivos:**
  - `apps/landing/src/components/modules/TransactionModule.tsx` (NEW)
  - `apps/landing/src/components/modules/TransactionModule.astro` (NEW)
- **Criterios de aceptación:**
  - Animación de mouse (cursor SVG) que se mueve a los campos, escribe y
    pulsa “Guardar”.
  - La transacción aparece en la lista con animación de entrada.
  - Loop suave con pausa al final.
  - Accesible: `aria-hidden` en el cursor animado, texto descriptivo.

#### 10.4 — Módulo “Dashboard con cambios en vivo”

- **Como** visitante, **quiero** ver cómo al añadir una transacción cambian
  los totales del dashboard (saldo, gastos del mes, presupuesto), usando
  `AnimatedNumber`.
- **Archivos:**
  - `apps/landing/src/components/modules/DashboardModule.tsx` (NEW)
- **Criterios de aceptación:**
  - Contadores animados con `AnimatedNumber`.
  - Al “añadir transacción”, los números se actualizan con ease-out.
  - Barras de presupuesto se animan.

#### 10.5 — Módulo “Familia: añadir familiar”

- **Como** visitante, **quiero** ver un mouse agregando un familiar en un
  módulo (invitación QR/enlace, elección de qué compartir), para entender
  la feature de grupos/familia.
- **Archivos:**
  - `apps/landing/src/components/modules/FamilyModule.tsx` (NEW)
- **Criterios de aceptación:**
  - Animación de mouse: abrir panel familia, generar invitación, “otro
    dispositivo” se une.
  - Muestra el badge “Nuevo” (Épica 9) asociado.
  - Texto en ES/EN.

#### 10.6 — Módulo “Pago de suscripción automatizado”

- **Como** visitante, **quiero** ver un módulo donde se automatiza un pago
  de suscripción (iconos de Netflix y Codex) para entender los pagos
  programados.
- **Archivos:**
  - `apps/landing/src/components/modules/SubscriptionModule.tsx` (NEW)
- **Criterios de aceptación:**
  - Iconos de Netflix y Codex (SVG de marca o placeholders genéricos si no
    se tienen derechos).
  - Animación: día llega → pago marcado → saldo de tarjeta se mueve →
    siguiente fecha calculada.
  - Usa `AnimatedNumber` para el saldo.

#### 10.7 — Reemplazar capturas por módulos en la landing

- **Como** visitante, **quiero** que el Hero y Showcase usen los módulos
  interactivos en lugar de imágenes estáticas.
- **Archivos:**
  - `apps/landing/src/components/Hero.astro`
  - `apps/landing/src/components/Showcase.astro`
- **Criterios de aceptación:**
  - Hero muestra el módulo de transacción/dashboard en lugar de la imagen.
  - Showcase muestra 2–3 módulos (familia, suscripción, tarjetas) en grid.
  - Fallback a imagen estática sin JS.
  - LCP no empeora (medir antes/después).

#### 10.8 — Copy e i18n para los nuevos módulos

- **Como** visitante, **quiero** que los textos de los módulos estén en
  español e inglés.
- **Archivos:**
  - `apps/landing/src/i18n.ts` (o equivalente)
- **Criterios de aceptación:**
  - Todas las cadenas de los módulos traducidas.
  - Sin texto hardcodeado en los componentes.

#### 10.9 — Performance y accesibilidad

- **Como** usuario, **quiero** que las animaciones no bloqueen la carga ni
  excluyan a usuarios con movimiento reducido.
- **Criterios de aceptación:**
  - `prefers-reduced-motion`: animaciones desactivadas, contenido estático.
  - Lighthouse Performance ≥ 90 en mobile.
  - Sin layout shift (CLS < 0.1).

### Dependencias y riesgos

- Requiere integración React en Astro (verificar si ya está).
- Riesgo legal: iconos de Netflix/Codex. Usar iconos genéricos o pedir
  permiso. Decisión: usar iconos genéricos de suscripción y mencionar
  “Netflix” solo como texto si es necesario; o usar logos oficiales con
  licencia.
- Riesgo de performance: animaciones pesadas en mobile. Mitigar con
  `client:visible` y lazy loading.
- Riesgo de scope creep: la landing es un producto en sí. Dividir en
  fases (10.1–10.4 primero, 10.5–10.9 después).

### Fases sugeridas

| Fase | Historias | Entregable |
|---|---|---|
| Fase 1 | 10.1, 10.2, 10.3 | Infra + módulo de transacción |
| Fase 2 | 10.4, 10.7 (parcial) | Dashboard animado + hero |
| Fase 3 | 10.5, 10.6 | Familia + suscripción |
| Fase 4 | 10.8, 10.9, 10.7 (completo) | Polish + a11y + perf |

---

## Orden de ejecución recomendado

1. **Épica 8** (fix de producción, alta prioridad, corta).
2. **Épica 9** (badge, depende parcialmente de 8).
3. **Épica 10** (landing, mayor scope, puede ir en paralelo con 9 en Fase 1).

## Riesgos transversales

- **Scope creep en landing:** la Épica 10 es grande; dividir en fases y
  entregar incrementalmente.
- **Iconos de marca:** verificar derechos antes de usar logos de Netflix/Codex.
- **Performance:** medir LCP/CLS antes y después de cada fase.
- **Accesibilidad:** `prefers-reduced-motion` obligatorio en todos los
  módulos animados.

## Criterios de “done” por épica

| Épica | Criterio |
|---|---|
| 8 | Backend rechaza 5.ª tarjeta; frontend deshabilita botón; tests pasan. |
| 9 | Badge visible en sidebar para features nuevas; desaparece al visitar. |
| 10 | Landing usa módulos interactivos en hero y showcase; build pasa; a11y OK. |

---

## Notas para el equipo

- El usuario proporcionó código de referencia para `AnimatedNumber`, `Skeleton`,
  `ProductPreview`, `LoginHero` y `SessionSplash`. Estos deben adaptarse al
  stack de Astro/React de la landing, no copiarse tal cual (usan
  `lucide-react`, que está prohibido en el proyecto — usar
  `@animateicons/react` o `@animateicons/vanilla`).
- Las animaciones deben ser “reales” (mouse simulado), no solo CSS. Evaluar
  `framer-motion` o animaciones con `requestAnimationFrame`.
- La landing actual usa `@animateicons/vanilla` con `<animate-icons>`; los
  nuevos módulos React deben usar `@animateicons/react` a través de
  `animated-icons.tsx` si se portan al SPA, o vanilla en Astro.
