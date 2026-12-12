/**
 * Transactional email templates for My Kinyuu.
 *
 * Rendering lives here, separated from the Resend transport, so copy and HTML
 * can be unit-tested without a client or network. Every renderer returns the
 * subject, the HTML body and the label the mailer prints in its per-send log
 * line, and adding a template means adding one entry to `TransactionalEmails`
 * plus its renderer — the mailer's `sendTransactional` picks it up from there.
 */

/** Data each transactional template needs, keyed by template name. */
export interface TransactionalEmails {
  'password-reset': { resetUrl: string };
  /** Sent right after an email/password signup; `name` is user input. */
  welcome: { name: string; verifyUrl: string };
  /** Sent when an export is ready; both values are generated server-side. */
  'export-ready': { filename: string; downloadUrl: string };
  /**
   * Security notice after a Google account sets its first password. Carries no
   * credential and no link: it only tells the owner that the change happened.
   */
  'password-created': { email: string };
}

export type TransactionalTemplate = keyof TransactionalEmails;

export interface RenderedEmail {
  subject: string;
  html: string;
  /** Text used in the per-send log line, e.g. "Password reset email". */
  label: string;
}

type Renderers = {
  [K in TransactionalTemplate]: (data: TransactionalEmails[K]) => RenderedEmail;
};

/** Escape operator/campaign copy before it reaches the HTML body. */
export const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const renderers: Renderers = {
  'password-reset': ({ resetUrl }) => ({
    subject: '🔐 Restablece tu contraseña de My Kinyuu',
    label: 'Password reset email',
    html: `
      <div style="font-family: system-ui, sans-serif; max-width: 600px; margin: auto;">
        <h2 style="color: #0f766e;">Restablece tu contraseña</h2>
        <p>Hola,</p>
        <p>Recibimos una solicitud para restablecer la contraseña de tu cuenta en My Kinyuu.
           Si no fuiste tú, puedes ignorar este mensaje — tu contraseña seguirá siendo la misma.</p>
        <p style="margin: 32px 0; text-align: center;">
          <a href="${resetUrl}"
             style="background-color: #0f766e; color: white; padding: 12px 24px;
                    text-decoration: none; border-radius: 6px; display: inline-block;">
            Restablecer contraseña
          </a>
        </p>
        <p>O copia y pega este enlace en tu navegador:</p>
        <p style="word-break: break-all; color: #555;">${resetUrl}</p>
        <p style="color: #999; font-size: 12px; margin-top: 32px;">
          Este enlace expira en 1 hora. Por tu seguridad, después de usarlo ya no servirá.
        </p>
      </div>
    `,
  }),
  'export-ready': ({ filename, downloadUrl }) => ({
    subject: '📎 Tu exportación de My Kinyuu está lista',
    label: 'Export ready email',
    html: `
      <div style="font-family: system-ui, sans-serif; max-width: 600px; width: 100%; margin: auto; padding: 0 16px; font-size: 16px; line-height: 1.5; color: #0f172a;">
        <h2 style="color: #0f766e;">Tu exportación está lista</h2>
        <p>Hola,</p>
        <p>El archivo <strong>${escapeHtml(
          filename,
        )}</strong> que pediste en My Kinyuu ya está generado.</p>
        <p style="margin: 32px 0; text-align: center;">
          <a href="${escapeHtml(downloadUrl)}"
             style="background-color: #0f766e; color: white; padding: 14px 24px;
                    text-decoration: none; border-radius: 6px; display: inline-block;
                    font-size: 16px;">
            Descargar archivo
          </a>
        </p>
        <p>O copia y pega este enlace en tu navegador:</p>
        <p style="word-break: break-all; color: #555; font-size: 14px;">${escapeHtml(
          downloadUrl,
        )}</p>
        <p style="color: #64748b; font-size: 14px; margin-top: 32px;">
          El enlace caduca en 7 días. Puedes desactivar estos avisos en tu
          perfil, en Preferencias de Notificaciones.
        </p>
      </div>
    `,
  }),
  'password-created': ({ email }) => ({
    subject: '🔑 Se creó una contraseña en tu cuenta de My Kinyuu',
    label: 'Password created notice email',
    html: `
      <div style="font-family: system-ui, sans-serif; max-width: 600px; width: 100%; margin: auto; padding: 0 16px; font-size: 16px; line-height: 1.5; color: #0f172a;">
        <h2 style="color: #0f766e;">Se añadió una contraseña</h2>
        <p>Hola,</p>
        <p>La cuenta <strong>${escapeHtml(
          email,
        )}</strong> entraba solo con Google. Ahora también tiene una contraseña,
           así que se puede entrar con el correo y la contraseña.</p>
        <p>Si no fuiste tú, entra con Google y cambia esa contraseña en
           Perfil → Seguridad. Si no puedes entrar, pide un enlace en
           «Olvidé mi contraseña» desde la pantalla de inicio de sesión.</p>
        <p style="color: #64748b; font-size: 14px; margin-top: 32px;">
          Te enviamos este aviso porque la contraseña es una forma nueva de
          entrar a tu cuenta.
        </p>
      </div>
    `,
  }),
  welcome: ({ name, verifyUrl }) => ({
    subject: '👋 Te damos la bienvenida a My Kinyuu',
    label: 'Welcome email',
    html: `
      <div style="font-family: system-ui, sans-serif; max-width: 600px; width: 100%; margin: auto; padding: 0 16px; font-size: 16px; line-height: 1.5; color: #0f172a;">
        <h2 style="color: #0f766e;">¡Hola, ${escapeHtml(name)}!</h2>
        <p>Tu cuenta en My Kinyuu ya está creada.</p>
        <p>Antes de empezar, confirma que este correo es tuyo. Así podemos
           ayudarte a recuperar la cuenta y avisarte de lo importante.</p>
        <p style="margin: 32px 0; text-align: center;">
          <a href="${escapeHtml(verifyUrl)}"
             style="background-color: #0f766e; color: white; padding: 14px 24px;
                    text-decoration: none; border-radius: 6px; display: inline-block;
                    font-size: 16px;">
            Confirmar mi correo
          </a>
        </p>
        <p>O copia y pega este enlace en tu navegador:</p>
        <p style="word-break: break-all; color: #555; font-size: 14px;">${escapeHtml(
          verifyUrl,
        )}</p>
        <p style="color: #64748b; font-size: 14px; margin-top: 32px;">
          El enlace expira en 24 horas. Si no creaste esta cuenta, ignora este
          mensaje y no se confirmará nada.
        </p>
      </div>
    `,
  }),
};

/** Render a registered transactional template. */
export function renderTransactionalEmail<K extends TransactionalTemplate>(
  template: K,
  data: TransactionalEmails[K],
): RenderedEmail {
  const render = renderers[template] as (
    payload: TransactionalEmails[K],
  ) => RenderedEmail;
  return render(data);
}

/** Branded wrapper for campaign copy; every paragraph is escaped text. */
export const renderCampaignEmail = (
  subject: string,
  text: string,
  locale: 'es' | 'en' = 'es',
): RenderedEmail => {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map(
      (paragraph) =>
        `<p style="margin: 0 0 16px;">${escapeHtml(paragraph).replace(
          /\n/g,
          '<br />',
        )}</p>`,
    )
    .join('');

  return {
    subject,
    label: 'Campaign email',
    html: `
    <div style="font-family: system-ui, sans-serif; max-width: 600px; margin: auto; color: #0f172a;">
      <h1 style="font-size: 22px; margin: 0 0 20px; color: #0f766e;">${escapeHtml(
        subject,
      )}</h1>
      ${paragraphs}
      <p style="color: #94a3b8; font-size: 12px; margin-top: 32px;">
        ${
          locale === 'en'
            ? 'You receive this email because you turned on marketing emails in My Kinyuu. You can turn them off in your profile, under Notification Preferences.'
            : 'Recibes este correo porque activaste los correos de marketing en My Kinyuu. Puedes desactivarlos en tu perfil, en Preferencias de Notificaciones.'
        }
      </p>
    </div>
  `,
  };
};
