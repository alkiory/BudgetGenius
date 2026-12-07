# Arquitectura y servicios

> **Estado:** 2026-12-07 · **Versión de referencia:** `package.json` `1.19.0`
> **Audiencia:** quien va a desplegar, depurar o cambiar la frontera entre apps.
> Para el detalle de tablas, ver [`base-de-datos.md`](base-de-datos.md). Para el detalle de correo, ver [`emails.md`](emails.md).

---

## 1. Vista de contexto

```mermaid
flowchart TB
  subgraph Clientes["Clientes"]
    Visitor["Visitante"]
    Browser["Navegador<br/>SPA React"]
    Apk["APK Android<br/>Capacitor"]
    Operator["Operador<br/>backoffice"]
  end

  subgraph Publicacion["Publicación"]
    Hosting["Firebase Hosting<br/>landing en / · SPA en /app/"]
    Npm["Nginx Proxy Manager<br/>único entrypoint de la API"]
  end

  subgraph Servidor["Servidor autohospedado"]
    Api["API NestJS 11<br/>:5000 interno"]
    Pg[("PostgreSQL 15<br/>bg_public")]
    Redis[("Redis 7.2<br/>refresh tokens · throttle · caché")]
  end

  subgraph Externos["Servicios externos"]
    Resend["Resend<br/>correo transaccional"]
    Provider["Proveedor OpenAI-compatible<br/>Finny"]
    Firebase["Firebase Admin<br/>verificación de ID tokens"]
    Google["Google OAuth 2.0"]
  end

  Visitor --> Hosting
  Browser --> Hosting
  Browser -->|"/api/*"| Npm
  Apk --> Npm
  Operator --> Hosting
  Hosting -.->|"rewrite /api"| Npm
  Npm --> Api
  Api --> Pg
  Api --> Redis
  Api --> Resend
  Api --> Provider
  Api --> Firebase
  Browser -.->|"login Google"| Google
  Api -.->|"intercambio OAuth"| Google
  Resend -->|"SMTP/API"| Inbox["Buzón del usuario"]
```

**Lectura rápida**

- La web pública y la SPA se publican juntas en **Firebase Hosting**: la landing Astro ocupa `/` y la SPA React `/app/` (más `/auth/**` y páginas legales).
- El **APK** empaqueta el mismo bundle de la SPA; no descarga la web desde Firebase.
- La API **no publica un puerto al host** en producción. Nginx Proxy Manager es el único punto de entrada y la alcanza por la red Docker `npm_network`.
- PostgreSQL y Redis viven en la red interna `app-network`; no se publican.
- Resend es el único transporte de correo. Finny usa cualquier API compatible con OpenAI configurada por el operador.

---

## 2. Apps del monorepo

| App | Stack | Responsabilidad | Salida |
|---|---|---|---|
| `apps/landing` | Astro 7.4, estático, EN/ES | Marketing, legal, changelog público | `dist/` en `/` |
| `apps/webClient` | React 19, Vite 6, TypeScript, Tailwind, React Query, Redux Toolkit | SPA autenticada y páginas de auth | `dist/` en `/app/` |
| `apps/api` | NestJS 11, TypeORM 0.3, PostgreSQL, Redis, Passport | API REST, auth, datos, correo, Finny, backoffice | Contenedor `bg-backend-prod` |
| `apps/mobile` | Capacitor 7 + Android Gradle | APK que carga el bundle de la SPA | AAB/APK en GitHub Releases |

La regla de dependencias es la misma en API y SPA: `presentation → application → domain`, con `adapters` e `infrastructure` implementando los puertos. En la API no hay capa `presentation`; los controladores viven en `adapters`.

---

## 3. Despliegue de producción

```mermaid
flowchart LR
  subgraph Firebase["Firebase Hosting"]
    Landing["/ · Astro"]
    Spa["/app/ · React"]
    Rewrites["rewrites /auth, /privacy-policy,<br/>/terms-and-conditions, /changelog"]
  end

  subgraph Docker["docker-compose.prod.yml"]
    Migrate["bg-migrate-prod<br/>one-shot: setup-db + migrate"]
    Backend["bg-backend-prod<br/>NestJS :5000"]
    Db[("bg-db-prod<br/>pgdata_prod")]
    Cache[("bg-redis-prod<br/>redisdata_prod")]
    Uploads[("api_uploads<br/>/data")]
  end

  Npm["Nginx Proxy Manager<br/>npm_network"]
  User["Usuario"] --> Firebase
  User --> Npm
  Npm --> Backend
  Migrate --> Db
  Backend --> Db
  Backend --> Cache
  Backend --> Uploads
  Backend -.->|"correo"| Resend["Resend"]
  Backend -.->|"IA"| Provider["Proveedor OpenAI-compatible"]
```

- `bg-migrate-prod` ejecuta `setup-db` y las migraciones compiladas **una vez por `up`**; el backend espera a que termine con éxito.
- `DB_PASSWORD` y `REDIS_PASSWORD` se interpolan desde `.env.secrets` en el servidor. Redis arranca con `--requirepass`.
- `UPLOAD_DIR=/data` y el volumen `api_uploads` conservan imágenes del catálogo y exportaciones.
- La API se reconstruye en el servidor; el workflow de deploy solo publica la web en Firebase Hosting.
- El host canónico y los orígenes heredados están en `brand.config.json`; la API mantiene un espejo en `apps/api/src/config/brand.ts` y un test que detecta divergencias.

### Modos locales

| Modo | Datos | API | SPA | Landing |
|---|---|---|---|---|
| A — híbrido (recomendado) | Docker `database` + `redis` | `pnpm dev` en `:5000` | Vite `:5173` | Astro `:4321` |
| B — todo Docker | Docker | contenedor publicado en `:3000` | nginx en `:3001` | build estático |
| APK | API real o local | según `VITE_API_URL` | WebView con bundle local | — |

En modo A, `apps/api/.env.development` usa `localhost`; `docker-compose.dev.yml` sobrescribe los hosts a `database`/`redis` cuando la API corre en contenedor.

---

## 4. Flujos principales

### 4.1 Petición web

1. El navegador carga la landing o la SPA desde Firebase Hosting.
2. Las llamadas a `/api/*` salen al origen de la API (NPM en producción, `localhost:5000` en desarrollo).
3. La API valida la cookie `accessToken` o el `Authorization: Bearer`.
4. TypeORM consulta `bg_public`; Redis guarda refresh tokens, contadores de throttle, revisión de sync e historial de Finny.
5. La respuesta vuelve con CORS restringido a los orígenes configurados.

### 4.2 Login y sesión

- **Email/contraseña:** `POST /auth/login` valida bcrypt, emite access token, refresh token y cookie con `7d`. El refresh se guarda en Redis.
- **Google web:** Firebase entrega un ID token; la API lo verifica con Firebase Admin en `POST /auth/firebase-login`.
- **Google nativo:** `@capgo/capacitor-social-login` obtiene el ID token en Android y llama al mismo endpoint.
- **Renovación:** `POST /auth/refresh` rota el refresh token; un cambio de contraseña, reset o degradación de rol revoca el token y sube el epoch de sesión.
- **Superadmin:** además del rol, la API exige que el email coincida con `SUPERADMIN_EMAIL`.

### 4.3 Correo transaccional

```mermaid
sequenceDiagram
  participant U as Usuario
  participant API as API
  participant DB as PostgreSQL
  participant R as Resend
  participant A as Alias de pruebas
  participant I as Buzón real

  U->>API: POST /auth/forgot-password
  API->>DB: guarda hash SHA-256 + createdAt (1 h)
  API->>R: sendTransactional('password-reset')
  R-->>I: entrega en el dominio verificado
  Note over R,A: mykinyuu@alkiory.com es alias de pruebas<br/>(Namecheap → correo de desarrollo), no remitente
  I->>U: enlace /auth/reset-password?token=…
```

Plantillas actuales: `password-reset`, `welcome`, `export-ready` y campañas de marketing. El remitente debe estar en un dominio verificado (`MAIL_FROM`, por ejemplo `no-reply@alkiory.com`). Sin `RESEND_API_KEY` la API no arranca. El estado DNS se mantiene en [`emails.md`](emails.md).

### 4.4 Finny

1. El operador configura una o más claves en **Backoffice → API keys → Claves de Finny**.
2. Cada fila guarda proveedor, `baseUrl`, modelo, prioridad y salud; la clave se cifra con AES-256-GCM usando `PROVIDER_KEYS_SECRET` (o `JWT_SECRET` como fallback).
3. En cada prompt, `AiService` prueba las claves activas por prioridad; una clave rechazada se marca y se pasa a la siguiente.
4. El historial y la caché de respuestas viven en Redis; la configuración y la salud, en PostgreSQL.

No hay una integración fija con OpenAI: el endpoint por defecto es OpenAI, pero cualquier API compatible sirve. La clave nunca se envía a un endpoint distinto del de su propia fila.

### 4.5 Sync y familia

- `GET /api/sync/revision` devuelve una revisión derivada de movimientos, presupuestos, categorías, ajustes, módulos y avisos. La SPA y el APK la consultan cada 15 s (pausado en segundo plano) e invalidan las consultas cuando cambia.
- La familia usa `GET /api/groups/events` (SSE) para eventos acotados al grupo. El estado autoritativo sigue en PostgreSQL; el SSE es una notificación, no la fuente de verdad.
- Los movimientos compartidos se filtran por `group_members.sharesTransactions`; los presupuestos, por `sharesBudgets`.

---

## 5. Fronteras y decisiones

| Decisión | Motivo |
|---|---|
| Landing estática separada de la SPA | SEO y rendimiento sin cargar React en la portada. |
| Misma SPA en web y APK | Una sola implementación de producto; Capacitor solo aporta plugins nativos. |
| API detrás de NPM | TLS, host y control de acceso en un único entrypoint; la API no expone puerto. |
| PostgreSQL en `bg_public` | Aislamiento del esquema y migraciones explícitas; cada consulta se filtra por `userId`. |
| Redis para sesión y throttle | Revocación inmediata y límites por dispositivo; la base no guarda refresh tokens en claro. |
| Resend como único mailer | Una sola integración, plantillas tipadas y fallo rápido si falta la clave. |
| Proveedor de IA configurable | Rotar claves o proveedor sin desplegar; failover por prioridad. |

---

## 6. Variables de entorno por capa

| Capa | Ejemplo | Variables clave |
|---|---|---|
| API local | `apps/api/.env.example` → `.env.development` | `DB_*`, `REDIS_*`, `JWT_SECRET`, `RESEND_API_KEY`, `MAIL_FROM`, `FRONTEND_URL` |
| API producción | `apps/api/.env.production` en el servidor | Las anteriores más `PUBLIC_API_URL`, `COOKIE_DOMAIN`, `SUPERADMIN_*`, `PROVIDER_KEYS_SECRET`, `UPLOAD_DIR` |
| SPA | `apps/webClient/.env.example` → `.env.development` | `VITE_API_URL`, `VITE_GOOGLE_WEB_CLIENT_ID`, `VITE_FIREBASE_*`, `VITE_LANDING_URL`, `VITE_PUBLIC_SITE_URL`, `VITE_CAPACITOR` |
| Landing | `apps/landing/.env.example` | `PUBLIC_APP_URL`, `PUBLIC_APK_URL` |
| Compose | `.env.secrets` en el servidor | `DB_PASSWORD`, `REDIS_PASSWORD` |

Nunca se commitean valores reales. Los secretos de producción viven en el servidor o en la configuración del proveedor, no en el repositorio.

---

## 7. Dónde mirar antes de cambiar algo

- **Frontera HTTP/CORS:** `apps/api/src/cors.ts` y sus tests.
- **Auth:** `apps/api/src/application/auth/`, `apps/api/src/infrastructure/auth/`.
- **Esquema:** `apps/api/src/migrations/` y [`base-de-datos.md`](base-de-datos.md).
- **Cola offline:** [`offline-queue.md`](offline-queue.md).
- **Correo:** [`emails.md`](emails.md).
- **Publicación web:** `firebase.json`, `scripts/assemble-web.mjs`, `apps/webClient/nginx.conf`.
- **Producción:** `docker-compose.prod.yml` y la sección de despliegue del README.
