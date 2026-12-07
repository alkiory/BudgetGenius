# Auditoría de documentación — 2026-12-07

> **Épica:** 13 · MYKIN-54 · **Rama:** `feature/mykin-54-epica-13-auditoria-y-actualizacion-de-do`
> **Alcance:** documentación de producto, operación, arquitectura y contribución del monorepo.
> **Método:** contraste de README, guías y ejemplos de entorno contra manifests, código, migraciones, `docker-compose*.yml`, `firebase.json` y workflows. No se ejecutó la aplicación ni se validaron servicios externos.

---

## 1. Veredicto

| Área | Estado | Comentario |
|---|---|---|
| README | **Actualizado en esta PR** | Tenía la versión, la arquitectura, el modelo de auth y el flujo de ramas desactualizados; se corrigió y se enlazó a las guías nuevas. |
| Arquitectura y modelo de datos | **Creado en esta PR** | No existía una vista mantenible de servicios, despliegue ni entidades; el diagrama vivía solo en el README y omitía landing, APK, NPM, Resend y el proveedor de IA configurable. |
| Contribución y variables | **Creado en esta PR** | No había `CONTRIBUTING.md` ni `apps/webClient/.env.example`; el README pedía copiar un archivo que no existía. |
| Changelog de producto | **Pendiente de decisión** | `docs/changelog.md` llega a `v1.19.0`, pero el changelog público muestra `1.35` con fecha 2026-12-07. No se tocó: requiere decidir si son numeraciones distintas o si el flujo de release dejó de sincronizar ambos. |
| `knowledge.md` | **Parcialmente corregido** | Es la guía de ingeniería más extensa, pero arrastraba NestJS 10, puertos antiguos, tokens de 1 h, metas financieras y “OpenAI” como único proveedor. Se corrigieron las afirmaciones de mayor riesgo; una revisión completa queda como seguimiento. |
| Documentos históricos | **Conservados** | Auditorías y notas de épicas son registro de una fecha, no documentación viva. Se mantienen sin reescribir para no falsear su contexto. |

**Conclusión:** la documentación de entrada ya describe el producto y el despliegue actuales. El riesgo restante no es de redacción sino de proceso: el changelog público y el versionado del repositorio no están correlacionados, y `knowledge.md` necesita una revisión profunda fuera de esta PR.

---

## 2. Hallazgos y acciones

| # | Prioridad | Hallazgo | Evidencia | Acción |
|---|---|---|---|---|
| 1 | **P0** | El README pedía `cp apps/webClient/.env.example apps/webClient/.env.development`, pero ese archivo no existía. El bootstrap lo referenciaba y lo omitía en silencio. | `README.md`, `scripts/bootstrap.sh`, `apps/webClient/` | Se creó `apps/webClient/.env.example` con las variables `VITE_*` reales y se actualizó el README. |
| 2 | **P1** | El README anunciaba `v1.14.0` y el paquete raíz está en `1.19.0`; el tag más reciente es `v1.19.0`. | `package.json`, `git tag`, README | Se actualizaron badge y “What's New” a `v1.19.0`. |
| 3 | **P1** | El README describía “Financial Goals” como entidad y función separada. La tabla `goals` fue eliminada; las metas de ahorro son `budgets.type = 'savings'`. | `1800000000000-DropGoals.ts`, `budget.entity.ts` | Se eliminó la sección duplicada y se explicó el modelo actual. |
| 4 | **P1** | El README decía JWT de acceso de 1 h. El código firma acceso, refresh y cookie con `7d`. | `auth.service.ts`, `auth.module.ts`, `README.md` | Se corrigió a 7 días. |
| 5 | **P1** | El flujo de contribución decía crear rama y PR contra `dev`; el repositorio integra en `develop`. | README, historial de PR, `git branch -r` | Se corrigió y se creó `CONTRIBUTING.md` con el flujo real. |
| 6 | **P1** | El diagrama de arquitectura omitía la landing Astro, el APK Capacitor, Nginx Proxy Manager, Firebase Hosting, Resend y el proveedor de IA configurable. | `apps/landing`, `apps/mobile`, `docker-compose.prod.yml`, `docs/emails.md` | Se reemplazó por una vista actual y se creó `docs/arquitectura.md`. |
| 7 | **P1** | El README decía que Finny usa “OpenAI”; el backend acepta cualquier API compatible y la clave/endpoint/modelo se gestionan en el backoffice. | `app-provider-key.entity.ts`, `provider-endpoint.ts`, README §Finny | Se corrigió el texto y el stack. |
| 8 | **P1** | `knowledge.md` describía NestJS 10, puertos 3000/3001, pnpm 10, tokens de 1 h, metas financieras y gating premium. | `knowledge.md` | Se corrigieron las afirmaciones de arquitectura, auth, IA y estado actual; queda revisión completa. |
| 9 | **P1** | El changelog público va por `1.35` y el repositorio por `1.19.0`; no hay una regla documentada que explique la diferencia. | `apps/webClient/src/presentation/data/changelog.ts`, `package.json`, `docs/changelog.md` | Se documenta como pendiente de release; no se edita el changelog a mano. |
| 10 | **P2** | El README presentaba “Investment Tracking” y “Premium” como funciones con gating; el guard de acceso premium fue retirado y no existe una entidad de inversiones. | `jwt-ai.guard.ts`, `user.entity.ts`, búsqueda de entidades | Se retiraron las promesas de gating y de seguimiento de cartera. |
| 11 | **P2** | El README incluía `DB_URL` como variable de API, pero la API no la lee; el ejemplo raíz la conserva para otras herramientas. | `apps/api/README.md`, código de configuración | Se aclaró que la API usa `DB_*`; `DB_URL` queda como compatibilidad del ejemplo. |
| 12 | **P2** | El README decía que `AGENT_API_KEY` era un fallback; el código ignora esa variable para Finny y solo usa las claves del backoffice. | README §Finny, `ai.service.ts` | Se alineó el README con el comportamiento real. |
| 13 | **P2** | El bootstrap anunciaba Node v18 aunque CI y Docker usan Node 22. | `scripts/bootstrap.sh`, workflows, Dockerfile | Se actualizó el mensaje a Node 22. |
| 14 | **P2** | El README no documentaba el alias de correo de pruebas ni el estado DNS de Resend. | `docs/emails.md` | Se enlazó `docs/emails.md` desde la guía de arquitectura y se mantuvo el detalle operativo allí. |
| 15 | **P2** | No había una vista ER de las tablas actuales; el README solo nombraba algunas. | `apps/api/src/domain`, migraciones | Se creó `docs/base-de-datos.md` con diagrama y catálogo. |
| 16 | **P1** | CI y Build APK escuchan `dev`, pero la integración del repositorio es `develop`. El evento `pull_request` no incluye `develop`, aunque los pushes a `feature/**` sí ejecutan CI. | `.github/workflows/ci.yml`, `.github/workflows/build-apk.yml`, historial de PR | Documentado en README y en `CONTRIBUTING.md`; la alineación de triggers queda como seguimiento de infraestructura, fuera del alcance documental. |
| 17 | **P2** | El README decía que `/privacy-policy`, `/terms-and-conditions` y `/contact-sales` se servían desde la SPA; `firebase.json` sirve las dos primeras (y `/cookie-policy`) como páginas estáticas de Astro. | `firebase.json`, README §Web Surfaces | Se corrigió la tabla de superficies. |

---

## 3. Inventario de documentación

| Documento | Tipo | Estado | Nota |
|---|---|---|---|
| `README.md` | Entrada / how-to | Actualizado | Versión, arquitectura, auth, ramas, entorno y enlaces corregidos. |
| `CONTRIBUTING.md` | How-to | Nuevo | Ramas, entorno, checks, commits y PR. |
| `docs/arquitectura.md` | Reference / explanation | Nuevo | Contexto, despliegue, servicios, correo y flujos. |
| `docs/base-de-datos.md` | Reference | Nuevo | ER actual, catálogo de tablas y reglas de integridad. |
| `docs/emails.md` | Reference operativa | Vigente | Estado DNS declarado el 2026-12-05; revalidar en Resend antes de anunciar envíos. |
| `docs/offline-queue.md` | Explanation | Vigente | Modelo de cola, idempotencia y alcance por cuenta. |
| `docs/changelog.md` | Reference | Desincronizado | Última entrada `v1.19.0`; el changelog público muestra `1.35`. |
| `knowledge.md` | Explanation | Parcial | Guía profunda; se corrigieron datos obsoletos críticos, pero conserva secciones que requieren pasada completa. |
| `DESIGN.md` | Reference | No auditado en profundidad | Sigue siendo la referencia de tokens y componentes. |
| `docs/rpi/` | How-to / process | Vigente | Research → Plan → Implement. |
| `docs/auditoria-2-2026-11-24.md` | Registro histórico | Conservado | No reescribir; refleja la versión 1.10.0. |
| `docs/auditoria-3-2026-11-27.html` | Registro histórico | Conservado | Informe puntual. |
| `docs/auditoria-privacidad-2026-12-05.md` | Registro histórico | Conservado | Sus hallazgos legales siguen siendo seguimiento de producto, no de esta PR. |
| `docs/epica-6-...`, `docs/epica-7-...`, `docs/epica-10-...`, `docs/epica-15-...`, `docs/epica-16-...`, `docs/epica-17-...` | Notas de implementación | Conservadas | Documentan decisiones de una épica concreta. |
| `apps/api/README.md` | How-to de app | Vigente | Se apoya en el README raíz para el entorno; mantiene sus particularidades. |
| `apps/webClient/README.md` | How-to de app | Actualizado | Se amplió la tabla de variables y se enlazó el ejemplo. |
| `apps/mobile/README.md` | How-to de app | Vigente | Playbook de SHA-1 y build APK. |

---

## 4. Cambios aplicados en esta PR

1. `README.md`: versión, resumen, arquitectura, stack, features, estructura, variables, workflows, ramas, contribución y enlaces.
2. `CONTRIBUTING.md`: flujo desde `develop`, convenciones, checks mínimos y checklist de PR.
3. `docs/arquitectura.md`: diagrama de contexto, despliegue, servicios, correo, auth, IA y modos locales.
4. `docs/base-de-datos.md`: diagrama ER, catálogo de tablas, relaciones y reglas de datos.
5. `apps/webClient/.env.example`: variables `VITE_*` que el bundle lee realmente.
6. `apps/webClient/README.md`: tabla de entorno y enlace al ejemplo.
7. `scripts/bootstrap.sh`: mensaje de Node 22.
8. `knowledge.md`: correcciones puntuales de stack, auth, IA y estado actual.

---

## 5. Seguimientos recomendados

- **Release:** decidir la fuente de verdad de la versión pública. Si `changelog.ts` es la timeline de producto, documentar por qué `1.35` convive con `package.json 1.19.0`; si no, corregir el proceso que las separó.
- **`knowledge.md`:** revisar secciones 2, 3, 5 y 13 contra el código actual; es una guía de 1.500 líneas y esta PR solo corrigió lo que podía inducir a error grave.
- **`DESIGN.md`:** verificar tokens y componentes tras los últimos cambios de landing y SPA.
- **`docs/emails.md`:** revalidar DKIM/SPF/DMARC y el estado del tracking de Resend antes de una campaña o de anunciar recuperación de contraseña a usuarios reales.
- **Automatización:** añadir un check de CI que compare la versión del README con `package.json` evitaría repetir el hallazgo #2.

---

## 6. Verificación de esta PR

- Lectura y contraste de los archivos citados.
- `git diff --check` sin errores de whitespace.
- `pnpm --filter frontend-web check-types` con resultado correcto (el ejemplo de entorno no se importa en el bundle).
- Comprobación de que todos los enlaces locales de los documentos nuevos apuntan a archivos existentes.
- No se levantó la aplicación ni se enviaron correos: la auditoría es documental y de configuración.
- No hay un gate de Prettier para Markdown en el repositorio; el estilo existente de README y `knowledge.md` no pasa `prettier --check` de forma global, así que no se usó como criterio de aceptación.
