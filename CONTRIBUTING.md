# Guía de contribución

Esta guía describe cómo se trabaja en BudgetGenius/My Kinyuu: ramas, entorno local, checks y revisión. Para la arquitectura, empieza por [`docs/arquitectura.md`](docs/arquitectura.md); para el esquema, por [`docs/base-de-datos.md`](docs/base-de-datos.md).

---

## 1. Modelo de ramas

| Rama | Uso |
|---|---|
| `develop` | Integración. Todo cambio entra aquí mediante PR. |
| `main` | Producción. Solo recibe merges de release; no trabajes ni hagas push directo. |
| `feature/mykin-<id>-<slug>` | Una tarea o épica. Se crea desde `origin/develop`. |

```bash
git fetch origin
git switch develop
git pull --ff-only origin develop
git switch -c feature/mykin-123-descripcion-corta
```

- No commitees directamente en `main` ni en `develop`.
- No mergees tu propia PR salvo petición explícita.
- Un cambio no trivial sigue el proceso [RPI](docs/rpi/README.md): Research → Plan → Implement.
- Los commits siguen el estilo del repositorio: `feat(scope): …`, `fix(scope): …`, `docs: …`, `test(scope): …`, con el id de la tarea entre paréntesis cuando exista (`MYKIN-123`).
- No añadas atribución de herramientas, `Co-Authored-By` ni firmas generadas.

---

## 2. Entorno local

### Requisitos

- **Node.js 22 LTS** (CI y Docker usan Node 22).
- **pnpm 12.23.0** (`packageManager` en el `package.json` raíz).
- **Docker + Docker Compose** para PostgreSQL y Redis.
- **Git** y, para el APK, Android Studio/JDK según `apps/mobile/README.md`.

### Opción rápida

```bash
git clone <repository-url>
cd BudgetGenius
chmod +x scripts/bootstrap.sh
./scripts/bootstrap.sh
```

El bootstrap instala dependencias, crea `apps/api/.env.development` y `apps/webClient/.env.development` desde los `.env.example`, genera `JWT_SECRET` y puede levantar PostgreSQL + Redis.

### Opción manual

```bash
pnpm install

cp apps/api/.env.example apps/api/.env.development
cp apps/webClient/.env.example apps/webClient/.env.development

# Edita apps/api/.env.development:
#   DB_HOST=localhost, DB_USER=postgres_admin_dev,
#   DB_PASS=dev_password, DB_NAME=budgetgenius_dev,
#   REDIS_HOST=localhost, JWT_SECRET=<openssl rand -hex 32>,
#   RESEND_API_KEY=<clave de pruebas>

docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d database redis
pnpm --filter api migration:run
pnpm dev
```

`pnpm dev` arranca API y SPA. La landing se levanta aparte con `pnpm --filter landing dev` si necesitas revisar `/`, `/es/` o `/changelog`.

### Archivos de entorno

| Archivo | Se commitea | Para qué |
|---|---|---|
| `apps/api/.env.example` | Sí | Plantilla de la API local. |
| `apps/api/.env.development` | No | Valores locales de la API. |
| `apps/api/.env.production` | No | Valores del servidor de producción. |
| `apps/webClient/.env.example` | Sí | Plantilla de la SPA. |
| `apps/webClient/.env.development` | No | Valores locales de Vite. |
| `apps/webClient/.env.production` | No | Build de producción/APK. |
| `apps/landing/.env.example` | Sí | `PUBLIC_APP_URL`, `PUBLIC_APK_URL`. |
| `.env.secrets` | No | `DB_PASSWORD`, `REDIS_PASSWORD` en el servidor. |

Nunca commitees claves reales, tokens, contraseñas, `google-services.json` con secretos ni archivos `.env.*` locales. Si una clave se filtra, rótala; borrarla del commit no la saca del historial.

---

## 3. Checks antes de pedir revisión

Ejecuta lo que corresponda al cambio. Como mínimo:

```bash
# API
pnpm --filter api test
pnpm --filter api build

# SPA
pnpm --filter frontend-web check-types
pnpm --filter frontend-web test:unit

# Documentación / formato
pnpm exec prettier --check README.md CONTRIBUTING.md docs/**/*.md
```

- **Cambios de esquema:** añade una migración; no edites una migración ya aplicada. Prueba `migration:run` y, si es reversible, `migration:revert` sobre una base local.
- **Cambios de contrato HTTP/CORS:** actualiza `apps/api/src/cors.ts` y sus tests; un header nuevo en el cliente debe existir antes en la allowlist.
- **Cambios de UI:** revisa `DESIGN.md`; usa los tokens y componentes existentes.
- **Cambios de correo:** actualiza `docs/emails.md` si cambia el remitente, la plantilla o el flujo.
- **Cambios de despliegue:** actualiza `docs/arquitectura.md` y las variables de entorno afectadas.
- **APK:** sigue `apps/mobile/README.md`; un cambio de login nativo requiere probar SHA-1 y `google-services.json`.

No se acepta como verificación “compila”: si el cambio es visual o de flujo, indica qué viste y qué no pudiste probar.

> **CI y `develop`:** los workflows actuales escuchan `dev`, no `develop` en el evento `pull_request`; un push a `feature/**` sí ejecuta CI. Ejecuta los checks en local y, si tu rama no encaja en ese patrón, lanza el workflow manualmente; la alineación de triggers es un seguimiento de infraestructura.

---

## 4. Pull request

1. Sincroniza `develop` y crea la rama.
2. Implementa el cambio con sus tests o documentación.
3. Ejecuta los checks aplicables y revisa el diff (`git diff --stat`, `git diff`).
4. Haz commit con un mensaje específico; sin atribución.
5. Push de la rama y PR contra `develop`.
6. Rellena la plantilla [`.github/workflows/PULL_REQUEST_TEMPLATE.md`](.github/workflows/PULL_REQUEST_TEMPLATE.md) con:
   - qué cambia y por qué;
   - tarea/épica de Flowmit;
   - checks ejecutados y resultados;
   - riesgos, migraciones o pasos de despliegue;
   - capturas solo si aportan (no para cambios triviales).
7. No mergees hasta que la revisión esté completa.

```bash
git push -u origin feature/mykin-123-descripcion-corta
```

---

## 5. Convenciones de código

- **Capas:** `presentation → application → domain`; `adapters` e `infrastructure` implementan los puertos. No importes infraestructura desde el dominio.
- **Imports:** usa los alias (`@domain/`, `@application/`, `@infrastructure/`, `@adapters/`, `@presentation/`), no rutas relativas entre capas.
- **Archivos:** kebab-case; clases PascalCase; variables y funciones camelCase.
- **Base de datos:** todo en `bg_public`; cada consulta de usuario se filtra por el id de la sesión. Crea una migración para cada cambio de esquema.
- **Errores:** no los silencies; los `catch` vacíos y los `any` para “que compile” son deuda.
- **Comentarios:** explican el *por qué* y las trampas; no repiten el código.
- **Commits:** atómicos y con el alcance correcto; no mezcles refactors ajenos con la tarea.

---

## 6. Documentación

- **README:** entrada, setup y enlaces. Si cambias puertos, variables, apps o despliegue, actualízalo.
- **`docs/arquitectura.md`:** servicios, flujos y fronteras.
- **`docs/base-de-datos.md`:** tablas, relaciones y reglas de integridad.
- **`docs/emails.md`:** Resend, plantillas, alias y DNS.
- **`docs/offline-queue.md`:** cola de escrituras offline.
- **`knowledge.md`:** guía profunda de ingeniería; consúltala antes de tocar auth, sync o datos.
- **`docs/changelog.md`:** no se edita a mano; lo genera el flujo de release.

Si un documento histórico (`docs/auditoria-*`, notas de épicas) deja de ser cierto, no lo reescribas: añade una nota de vigencia o enlaza al documento actual.

---

## 7. Checklist de revisión

- [ ] La rama sale de `develop` y la PR apunta a `develop`.
- [ ] El cambio hace lo pedido y nada más.
- [ ] Tests/checks aplicables ejecutados; los fallos están explicados.
- [ ] Migraciones incluidas y probadas si hay cambios de esquema.
- [ ] Variables nuevas documentadas en el `.env.example` correcto.
- [ ] README/arquitectura/BD actualizados si cambia el contrato o el despliegue.
- [ ] Sin secretos, archivos generados ni cambios ajenos en el diff.
- [ ] Commits sin atribución.
