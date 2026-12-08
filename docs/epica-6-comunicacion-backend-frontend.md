# Comunicación backend → frontend: qué hay, si SSE aporta algo y qué costaría en el APK

Análisis de la épica 6 (MYKIN-22). Cubre el inventario (6.1), la decisión de
alcance (6.2) y el impacto cross-platform (6.3).

**Fecha:** 3 de diciembre de 2026
**Decisión propuesta:** mantener el SSE que ya existe para la familia y no
extenderlo al resto de la app. Para los datos de cuenta, el polling con revisión
cubre la necesidad; generalizar SSE exigiría resolver autenticación en la WebView
y fanout entre réplicas sin una mejora de UX que el usuario note.

> **Corrección de la premisa:** la tarea decía que no había SSE implementado. Ya
> lo hay, acotado a los eventos de familia (`GET /api/groups/events`). El
> inventario de abajo lo incluye y la decisión parte de ese código, no de cero.

---

## 1. Inventario: qué hay hoy (6.1)

La comunicación servidor → cliente tiene cuatro piezas:

| Mecanismo | Dónde | Cadencia | Qué resuelve |
|---|---|---|---|
| SSE de familia | `apps/api/src/adapters/group/http/group.controller.ts` → `GET /api/groups/events`; cliente en `apps/webClient/src/adapters/query/family.tsx` | Conexión abierta; heartbeat 20 s; resincronización de membresía 5 s | Que un miembro vea al instante que otro entra, sale o cambia lo que comparte (solo web) |
| Revisión de sincronización | `apps/webClient/src/infrastructure/use-cross-device-sync.ts` → `GET /api/sync/revision` | 15 s, solo con la pestaña visible | Que dos sesiones de la misma cuenta (APK + web, o dos pestañas) se vean los cambios |
| Anuncios en vivo | `apps/webClient/src/adapters/query/announcements.tsx` → `GET /api/notifications` | 60 s, `staleTime` 30 s | Que un aviso publicado o programado desde el backoffice aparezca sin recargar |
| Cola offline | `apps/webClient/src/infrastructure/offline-queue.ts` y `offline-queue.model.ts` | Al volver `online` y por reintentos con backoff | Que una escritura que la API no recibió no se pierda |

La cola offline no es un canal servidor → cliente: solo reintenta peticiones del
cliente. Se documenta en `docs/offline-queue.md`.

No hay push nativo: la preferencia «Notificaciones Push» está deshabilitada como
«Próximamente» porque no hay FCM ni web-push conectados.

### 1.1 SSE de familia

El controlador expone `@Sse('events')` detrás de `JwtAuthGuard`. El stream:

- emite un `ping` cada 20 s para que proxies y túneles no cierren la conexión;
- vuelve a leer la membresía cada 5 s, así crear o unirse a una familia empieza a
  recibir eventos sin recargar la página;
- publica un evento `family` cuando cambia la composición o el reparto de datos.

El fanout es **en memoria**: `GroupEventsService` guarda un `Subject` por
conexión en un `Map<groupId, Set<Subject>>`, y su propio comentario señala Redis
pub/sub como la vía si la API se escala a más de una réplica.

En el cliente, `useFamilyLiveUpdates` solo se monta en la página de familia, no
en el layout. Usa `EventSource` con `withCredentials: true` y se salta el canal
en nativo:

```ts
if (isNativePlatform() || typeof EventSource === "undefined") return;
```

La razón está escrita en el controlador y en `api.config.ts`: la WebView de
Capacitor no comparte cookies cross-origin, así que el stream no se autentica
allí. Por eso `useFetchFamily` mantiene un `refetchInterval` de 15 s como red de
seguridad, también en web.

### 1.2 Revisión de sincronización

`SyncService.getRevision` (`apps/api/src/application/sync/sync.service.ts`)
calcula un SHA-1 de 20 caracteres a partir de:

- número de filas y `MAX(updatedAt)` de `transactions`, `budgets`,
  `budget_categories` y `expense_categories` del usuario;
- `MAX(updatedAt)` de `user_settings`;
- número de filas y `MAX(updatedAt)` de los anuncios vivos.

Incluye el conteo además de la fecha porque un borrado no cambia el
`MAX(updatedAt)` de las filas que quedan. Todo sale en **una sola consulta** con
CTEs (un escaneo por tabla) y la respuesta se cachea **5 segundos por usuario**
en Redis; si Redis falla, se consulta la base.

En el cliente, un cambio de revisión invalida diez raíces de React Query
(`dashboard`, `transactions`, `budgets`, `budget-categories`,
`budget-reconciliation`, `expense-categories`, `recent-summary`, `reports`,
`announcements`, `user-settings`). La primera respuesta es la línea base y no
dispara nada. Al volver a primer plano se invalida la propia consulta de
revisión, para no esperar al siguiente tick.

El polling se detiene con la pestaña en segundo plano
(`refetchIntervalInBackground: false`).

### 1.3 Anuncios

`useLiveAnnouncements` pide los anuncios vivos cada 60 s. El backend
(`AnnouncementService.findLive`) aplica la ventana `published` + `publishedAt <=
ahora` + `expiresAt` nulo o futuro, ordena por publicación y devuelve como máximo
cinco. El descarte del lector se guarda en `localStorage` con la firma
`id:updatedAt`, así que editar y republicar un aviso lo muestra otra vez.

La ventana también entra en la revisión de sincronización: cuando un anuncio
programado se abre, cambian el conteo y la fecha máxima, la revisión cambia y la
consulta de anuncios se invalida en el siguiente tick de 15 s. El polling de
60 s es, por tanto, una red de seguridad, no el único camino.

### 1.4 Lo que no existe

- SSE para datos de cuenta: solo familia.
- SSE en el APK: el cliente lo desactiva en nativo.
- Pub/sub: Redis se usa como caché y como almacenamiento del rate limit, no para
  difundir eventos entre réplicas.
- Canal de push: la app es una WebView de Capacitor y no hay FCM ni service
  worker de push.

---

## 2. Decisión: no generalizar SSE (6.2)

### Qué problema real hay

1. Un cambio de datos hecho en otro dispositivo aparece **hasta 15 s después**
   (y solo si la pestaña está visible).
2. Un anuncio aparece **hasta 60 s después** de su ventana, o antes si la
   revisión lo detecta.
3. Un cambio de familia aparece al instante en web; en el APK, hasta 15 s.

No hay edición colaborativa de importes, ni chat, ni presencia. Los presupuestos
familiares se comparten, pero cada persona publica sus propias transacciones: el
caso sigue siendo «otra sesión mía», no «otra persona escribiendo a la vez». El
único flujo con dos personas mirando el mismo objeto (la familia) ya tiene SSE y
solo lo aprovecha en web.

### Lo que el SSE existente demuestra

No hace falta especular: el canal de familia enseña el coste real.

| Pieza | Cómo está hoy en familia | Qué implicaría generalizarlo |
|---|---|---|
| Autenticación | Cookie de sesión en web; el APK no la tiene y por eso no abre el stream | Aceptar el token en la query (queda en logs y proxies) o un plugin nativo que inyecte cabeceras |
| Fanout | `Map` en memoria del proceso | Redis pub/sub; con dos réplicas, un evento publicado en la A no llega al cliente conectado a la B |
| Conexiones | Una por pestaña abierta en la página de familia | Una por pestaña en toda la app, más heartbeats y límites del proxy |
| Fallback | Refetch cada 15 s porque el canal no siempre está | El mismo fallback seguiría siendo obligatorio, así que el polling no desaparece |
| APK | Canal desactivado | Gestionar Doze y la suspensión de la WebView, que corta la conexión igual |

Generalizar SSE no elimina el polling: lo complementa. Añade una segunda ruta
que hay que autenticar, mantener y observar en producción, y deja el APK fuera
hasta resolver su autenticación. La ganancia sería pasar de 15 s a casi
instantáneo en datos que el usuario no está mirando con otra persona.

### Alternativas descartadas

- **WebSockets**: mismo problema de autenticación y fanout, más protocolo y más
  dependencias. Solo se justifica con colaboración en vivo.
- **Push nativo (FCM)**: útil con la app cerrada, no para refrescar datos mientras
  se usa. Es un producto distinto (proyecto Firebase, permisos, token por
  dispositivo) y la preferencia de push ya está aparcada por eso.
- **Bajar el polling**: de 15 s a 5 s multiplica consultas y batería sin resolver
  el fondo. No se propone.

### Decisión

**No se generaliza SSE en la épica 6 y no se añade SSE al APK.** Se mantiene:

- el SSE de familia tal como está, con su refetch de 15 s;
- la revisión de sincronización cada 15 s para los datos de cuenta;
- el polling de anuncios cada 60 s.

Se revisa si alguna de estas condiciones aparece:

- edición colaborativa real (varias personas escribiendo el mismo presupuesto);
- chat o soporte dentro de la app;
- un requisito de latencia menor a un segundo para datos de cuenta;
- despliegue con más de una réplica de la API, que hoy rompería el SSE de familia:
  ahí el primer trabajo es Redis pub/sub, no un canal nuevo.

---

## 3. Impacto cross-platform (6.3)

**Web:** ya usa SSE en la página de familia. El CSP (`connect-src`) permite el
origen de la API y la cookie viaja con `withCredentials`. No hay cambios.

**APK (Capacitor):** la app carga el bundle local en la WebView y habla con la
API por `fetch` con `Authorization`. `EventSource` no permite cabeceras y la
WebView no comparte cookies cross-origin, así que el canal de familia se salta a
propósito y queda el refetch de 15 s. Un SSE general necesitaría token en la URL
o un plugin nativo, además de reconciliar al volver de segundo plano (que es lo
que ya hace la revisión al recibir `visibilitychange`).

**Backend (Nest + Express):** `@Sse` funciona y ya se usa, pero el fanout es por
proceso. Escalar a varias réplicas exige pub/sub en Redis; hoy Redis solo se usa
como caché y almacenamiento del rate limit.

**Conclusión:** la épica no deja trabajo de implementación. El código actual ya
elige el punto medio correcto: SSE donde hay dos personas mirando lo mismo y la
cookie existe, polling en todo lo demás.

---

## 4. Cómo se ha comprobado

- Lectura de `group.controller.ts`, `group.service.ts`,
  `group-events.service.ts`, `family.tsx`, `use-cross-device-sync.ts`,
  `announcements.tsx`, `sync.service.ts`, `announcement.service.ts` y
  `docs/offline-queue.md`.
- Búsqueda en el repositorio de `EventSource`, `text/event-stream`, `@Sse` y
  `WebSocket`: el único uso real es el de familia.
- No se han medido tráfico ni latencias en producción; las cadencias y la caché
  salen del código. No se ha implementado nada.
