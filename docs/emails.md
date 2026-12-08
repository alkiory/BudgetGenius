# Emails transaccionales (Resend)

Estado de la configuración de Resend para la API, las variables de entorno y
el estado de los registros DNS del dominio de envío. Complementa la sección
“Password recovery with Resend” del README.

## Variables

| Variable | Dónde | Qué hace |
|---|---|---|
| `RESEND_API_KEY` | `apps/api/.env.production` en el servidor | Clave con permiso *Sending access*. Sin ella la API no arranca: el mailer falla en el constructor a propósito. |
| `MAIL_FROM` | `apps/api/.env.production` en el servidor | Remitente. Debe estar en un dominio verificado. Para este proyecto: `My Kinyuu <no-reply@alkiory.com>`. |
| `MAILER_COUNTER_MILESTONE` | opcional | Cada cuántos envíos correctos se registra una línea de totales (por defecto 25). |

El buzón de pruebas es el alias `mykinyuu@alkiory.com` (Namecheap free
forwarding hacia el correo de desarrollo). No se usa como remitente: solo como
destinatario para validar plantillas sin tocar usuarios reales.

## API del mailer

`ResendMailerService` es el único transporte. Las plantillas viven en
`apps/api/src/infrastructure/mail/email-templates.ts` y se renderizan sin red,
así que se pueden testear de forma unitaria.

```ts
await mailer.sendTransactional(to, 'password-reset', { resetUrl });
await mailer.sendTransactional(to, 'welcome', { name, verifyUrl });
await mailer.sendTransactional(to, 'export-ready', { filename, downloadUrl });
```

El nombre de la plantilla y sus datos están tipados por `TransactionalEmails`:
añadir una plantilla es añadir una entrada ahí y su renderer; una llamada con
datos incompletos falla en compilación. `sendPasswordReset` y `sendCampaign`
siguen existiendo como atajos y comparten contadores, logging y el mismo
camino de fallo.

## Bienvenida y confirmación de cuenta (11.2)

Un registro con correo y contraseña recibe un email de bienvenida al
crearse la cuenta. El enlace lleva a `/auth/verify-email?token=…` y está
firmado con `JWT_SECRET` como token de propósito `email-verify`, con 24 h de
vida. Al abrirlo, `POST /auth/verify-email` sella `users.emailVerifiedAt`
(migración `1800000000040`); no hay tabla de tokens porque el único efecto es
ese sello y repetir la visita dentro de la ventana es inofensivo.

El envío es best-effort: la cuenta y la sesión ya están creadas, así que un
fallo de Resend o un `FRONTEND_URL` ausente se registra en el log y el
registro continúa. Las cuentas creadas con Google no reciben el correo: el
proveedor ya demostró que el buzón es suyo.

## Exportación lista (11.4)

Cuando termina una exportación —los movimientos en PDF o Excel
(`GET /api/transactions/export`) o el informe anual (`GET /api/reports/export`)—
la API sigue devolviendo el archivo en la misma respuesta y, además,
`ExportDeliveryService` guarda una copia en `UPLOAD_DIR/exports` y envía la
plantilla `export-ready` con el enlace de descarga.

El enlace es `${PUBLIC_API_URL}/api/exports/download?token=…`: un JWT de
propósito `export-download` firmado con `JWT_SECRET` y `expiresIn: '7d'`.
`GET /api/exports/download` es público a propósito (la credencial es el token,
como en el reset): firma inválida, caducado, propósito equivocado o nombre
fuera del patrón responden el mismo 400, y un 404 solo cuando el enlace era
válido y la copia ya no está. El archivo se sirve con su nombre original.

Se respeta `settings.emailNotifications`: con la preferencia desactivada no se
envía correo **ni** se guarda copia. El aviso es best-effort —un fallo de
Resend se registra en el log y la descarga del usuario no se ve afectada— y la
URL no se escribe en el log, porque sigue siendo una credencial durante 7 días.

Las copias se podan al guardar la siguiente exportación (más de 7 días), así
que `UPLOAD_DIR/exports` es un buffer, no un histórico. En producción necesita
volumen persistente y una sola instancia que sirva la descarga;
`PUBLIC_API_URL` debe estar configurado o el enlace caerá a
`http://localhost:5000`.

## Previsualizar y enviar de muestra (11.7)

Las plantillas son HTML renderizado por `email-templates.ts`, no componentes de
React Email, así que no hay dev server que arrancar. `pnpm --filter api
mail:preview` renderiza todas con datos de ejemplo en archivos reales dentro de
`<tmp>/mykinyuu-mail-preview/` (imprime la ruta) y añade el envoltorio de
campaña, para revisar el diseño en el navegador sin tocar la base de datos.

Con `--send=<dirección>` envía además ese mismo juego a la dirección indicada
(asunto prefijado `[preview]`), usando `RESEND_API_KEY` y `MAIL_FROM` del
entorno. El destino natural es el alias de pruebas `mykinyuu@alkiory.com`. Si
`MAIL_FROM` sigue en `@resend.dev` el script avisa: ese remitente solo entrega
al dueño de la cuenta de Resend.

```bash
pnpm --filter api mail:preview
pnpm --filter api mail:preview -- --send=mykinyuu@alkiory.com
```

## Estado de los registros DNS

Estado declarado en la épica al escribir este documento (2026-12-05):
DKIM/SPF verificados, DMARC sin empezar y tracking pendiente. No se
re-verificó desde el repositorio — **confírmalo en Resend → Domains →
alkiory.com antes de anunciar envíos**, porque la API de Resend no se consulta
desde aquí.

| Registro | Estado declarado | Cómo comprobarlo |
|---|---|---|
| DKIM | verificado | Resend → Domains → alkiory.com → DKIM |
| SPF | verificado | `dig TXT alkiory.com` debe incluir `include:amazonses.com` |
| DMARC | not_started | `dig TXT _dmarc.alkiory.com` (vacío = sin política) |
| Tracking de enlaces | pending | CNAME del subdominio de tracking en Resend |

> `mykinyuu.alkiory.com` resuelve hoy a `links2.resend-dns.com` (CloudFront de
> Resend) y responde HTTP 400. Ese subdominio pertenece al tracking de Resend:
> no se puede apuntar a Firebase Hosting sin mover antes el tracking a otro
> hostname (por ejemplo `links.mykinyuu.alkiory.com`).

DMARC es el único registro que falta para una entrega sana a Gmail/Outlook.
Mientras no exista, el remitente funciona pero sin política de alineación; un
`p=none` con reporte es el primer paso habitual.

## Comprobación de un envío

1. `pnpm --filter api dev` con `RESEND_API_KEY` y `MAIL_FROM` configurados.
2. `POST /api/auth/forgot-password` con una cuenta de prueba.
3. El log debe mostrar `📨 Password reset email sent to …` con un id de Resend
   y no debe aparecer el aviso de `@resend.dev`.
4. El correo llega al alias de pruebas con el enlace
   `${FRONTEND_URL}/auth/reset-password?token=…`.

El servicio cuenta intentos, éxitos y fallos, y registra cada fallo con el
motivo (`Resend API:` o `Network/SDK:`). Al llegar al umbral configurado emite
una línea `📊 Mailer counter milestone` con los totales acumulados del proceso.

## Webhooks de entrega y rebote (11.5)

Hasta ahora solo se registraba lo que la API entregaba a Resend: un rebote o
una queja por spam posterior no llegaba a ningún sitio. `POST
/api/mail/resend/webhook` recibe esos eventos y los escribe en el log.

La ruta es pública porque Resend no puede presentar una sesión: la firma es la
autenticación. Resend firma con Svix (`svix-id`, `svix-timestamp`,
`svix-signature`) y el cuerpo exacto que envió, así que `main.ts` guarda el
buffer crudo de esa ruta antes del parser JSON global —reserializar el objeto
cambiaría el orden de claves y la firma no cuadraría—. `ResendWebhookService`
comprueba el HMAC-SHA256 con `RESEND_WEBHOOK_SECRET` y rechaza firmas
inválidas (401) y peticiones con más de 5 minutos de antigüedad (replay).

| Variable | Qué hace |
|---|---|
| `RESEND_WEBHOOK_SECRET` | Secreto de firma del webhook (`whsec_…`, en Resend → Webhooks). Si falta, la ruta responde 503 en vez de aceptar eventos sin verificar. |

Qué se registra, por tipo de evento:

| Evento | Nivel | Línea |
|---|---|---|
| `email.delivered` | info | `✅ Resend delivered to …` |
| `email.bounced` | warn | `⚠️ Resend bounce (tipo/subtipo) for … — detalle` |
| `email.complained` | error | `🚨 Resend spam complaint from …` |
| `email.delivery_delayed` | warn | `⏳ Resend delivery delayed for …` |
| otro `email.*` | info | `📨 Resend event <tipo> for …` |
| no `email.*` | info | `📭 Resend webhook ignored …` |

Los rebotes y las quejas van por encima de `info` para que un dominio de envío
en problemas aparezca en `logs/error.log`, no enterrado en el flujo de éxitos.
Una queja pide además dar de baja esa dirección del correo de marketing, que
sigue siendo opt-in (`user_settings.marketingEmails`).

Para probarlo: `curl` sin firma debe responder 401, con el secreto sin
configurar 503, y desde Resend → Webhooks el botón *Send test event* deja la
línea correspondiente en el log de la API.
