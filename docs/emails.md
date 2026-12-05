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
```

El nombre de la plantilla y sus datos están tipados por `TransactionalEmails`:
añadir una plantilla es añadir una entrada ahí y su renderer; una llamada con
datos incompletos falla en compilación. `sendPasswordReset` y `sendCampaign`
siguen existiendo como atajos y comparten contadores, logging y el mismo
camino de fallo.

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
