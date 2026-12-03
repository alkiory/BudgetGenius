# Épica 7.3 — Servidor, arranque y offload

Fecha: 2026-12-03

## Contexto

La 7.2 dejó el cliente en ~271 KB de primera carga. Esta tarea revisa el otro
lado: lo que cuesta construir y arrancar la API, lo que cuesta cada visita a la
web estática y si los reportes PDF/Excel deben salir del request.

No había una medición formal de producción. Las cifras de abajo son locales
(Docker Desktop, Postgres/Redis de `docker-compose.dev.yml`, datos de
desarrollo), suficientes para comparar antes/después del mismo cambio, no para
prometer latencias de producción.

## Cambios

### Imagen de la API

`apps/api/Dockerfile` pasa de una sola etapa a dos:

- **Builder:** Node 22 Alpine (la misma major que CI y la imagen web), pnpm
  12.23.0, e instalación filtrada a la API (`pnpm install --filter api...`).
  Antes se instalaba el workspace entero, incluidas las dependencias de la
  landing y del cliente web.
- **Runner:** solo el árbol de producción que genera `pnpm deploy --prod`, más
  `dist/` copiado explícitamente. No hay `ts-node`, TypeScript, Jest ni
  dependencias de desarrollo en la imagen final.
- Las dependencias que la API importaba pero solo estaban declaradas en la raíz
  (`exceljs`, `pdfkit`, `@types/pdfkit`, `firebase-admin`) se movieron a
  `apps/api/package.json`. Sin eso, el build filtrado podía pasar por la
  resolución del monorepo y la imagen fallaba al arrancar con
  `Cannot find module 'firebase-admin'`.

`.dockerignore` excluye `uploads/`, `coverage/` y `.turbo/`; los uploads son un
volumen y no deben viajar en el contexto ni en la imagen.

### Migraciones

- `src/migrate.ts` es el runner compilado: inicializa el `DataSource`, aplica
  pendientes y cierra el pool.
- `src/data-source.ts` resuelve entidades y migraciones desde `__dirname`, no
  desde `src/` relativo al cwd. Así funciona igual con `ts-node` y con
  `dist/src/*.js`.
- `docker-compose.prod.yml` añade `bg-migrate-prod`, un servicio one-shot que
  ejecuta `setup-db.js` + `migrate.js` y termina. El backend espera
  `service_completed_successfully`; reiniciar la API ya no vuelve a ejecutar
  migraciones.
- `pnpm start` y `pnpm start:prod` usan el runner compilado. `start:prod` apunta
  a `dist/src/main.js` (antes decía `dist/main`, que no existe).

### nginx

`apps/webClient/nginx.conf`:

- gzip para JS, CSS, JSON, XML, SVG y texto;
- `open_file_cache` y `sendfile` para los estáticos;
- los assets con hash (`/_astro/`, `/app/assets/`) siguen con un año e
  `immutable`, sin access log;
- el HTML lleva `Cache-Control: no-cache`: se revalida y un deploy nuevo se ve
  al instante, mientras los assets con hash permanecen cacheados.

### API

- `keepAliveTimeout` de 65 s y `headersTimeout` de 66 s, por encima de los 60 s
  de Nginx Proxy Manager. El default de Node (5 s) cerraba sockets que el proxy
  todavía reutilizaba.
- El logger se registra antes de `listen()`, así los mensajes de arranque salen
  por el mismo logger que el resto de la aplicación.
- El overview mensual usa un rango `[1 ene, 1 ene del año siguiente)` en vez de
  `EXTRACT(YEAR FROM date)`. La función sobre la columna no es sargable; el
  rango sí puede usar `IDX_transactions_userId_date`. El resultado es el mismo
  conjunto de filas y hay un test que fija el rango.

## Medidas

| Medida | Antes | Después |
|---|---:|---:|
| Migraciones no-op con `ts-node` | 10,03 s | — |
| Migraciones no-op compiladas | — | 1,18 s |
| Arranque del contenedor hasta `GET /api` 200 | no medido | 1,65 s |
| Imagen de la API | no medida | 530 MB |

El arranque de 1,65 s es desde `docker start` hasta la primera respuesta, con
Postgres y Redis ya levantados y `NODE_ENV=development` (incluye la consulta del
seeder). En producción el `DataSource` no imprime queries, así que el margen es
igual o mejor.

La imagen de 530 MB incluye `firebase-admin`, `exceljs`, `pdfkit`, TypeORM y el
resto de dependencias de producción. No se construyó la imagen anterior para
comparar; su Dockerfile instalaba todos los proyectos del workspace y
devDependencies, por lo que el tamaño era necesariamente mayor.

## Offload de reportes PDF/Excel

**Decisión: no se hace todavía.** Los motivos:

- El reporte financiero está acotado: 12 filas mensuales y una fila por
  categoría. Generar el PDF/Excel es CPU-bound pero corto.
- La exportación de movimientos no tiene tope de filas; es el único caso que
  podría crecer. Aun así, hoy se resuelve en el request y se devuelve como
  buffer con `Content-Length`, sin uploads ni colas.
- Un offload real exige cola, almacenamiento del archivo, estado del job,
  autorización para descargarlo, caducidad e idempotencia. Cambia el contrato
  (202 + polling) y afecta a APK y web, justo lo que la tarea pide no romper.

Se reconsidera si aparece evidencia de p95 alto o de exportaciones de miles de
filas: el primer paso sería acotar la exportación de movimientos por rango y
medir el tiempo de PDFKit/ExcelJS antes de introducir una cola.

## Verificación

- `pnpm --filter api build`: OK.
- `pnpm --filter api test`: 449 tests en 56 suites, OK.
- `node dist/src/setup-db.js && node dist/src/migrate.js`: OK contra Postgres
  de desarrollo (sin migraciones pendientes).
- `docker build -f apps/api/Dockerfile`: OK.
- Contenedor de la imagen: `GET /api` 200.
- `docker compose -f docker-compose.prod.yml config`: OK con credenciales de
  prueba.
- `nginx -t` dentro de `nginx:stable-alpine`: OK.
- nginx servido con archivos de prueba: `/app/assets/*.js` responde
  `Cache-Control: public, max-age=31536000, immutable` y `Content-Encoding:
  gzip`; `/app/index.html`, `/` y un deep link `/app/settings` responden
  `Cache-Control: no-cache`.
- La imagen descubre 43 migraciones y 18 entidades desde `dist/`.
- No se desplegó a producción ni se ejecutaron migraciones sobre la base real.
