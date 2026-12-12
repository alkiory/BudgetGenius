/**
 * Email preview / sample send (MYKIN-61).
 *
 * Templates are HTML strings rendered by `email-templates.ts`, not React Email
 * components, so there is no dev server to boot: this tool renders every
 * template with sample data into real `.html` files you can open in a browser,
 * and can send the same set to a test address through Resend.
 *
 *   pnpm --filter api mail:preview
 *   pnpm --filter api mail:preview --send=mykinyuu@alkiory.com
 *
 * A send needs `RESEND_API_KEY` and `MAIL_FROM` in the environment. Sending to
 * a real user from here is a mistake, not a feature: the script always writes
 * the previews first and prints the recipient it used.
 */
import { mkdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Resend } from 'resend';
import {
  renderCampaignEmail,
  renderTransactionalEmail,
  type TransactionalEmails,
  type TransactionalTemplate,
} from '@infrastructure/mail/email-templates';

const samples: TransactionalEmails = {
  'password-reset': {
    resetUrl: 'https://mykinyuu.alkiory.com/auth/reset-password?token=sample',
  },
  welcome: {
    name: 'Ana',
    verifyUrl: 'https://mykinyuu.alkiory.com/auth/verify-email?token=sample',
  },
  'export-ready': {
    filename: 'movimientos-2026-12.pdf',
    downloadUrl:
      'https://mykinyuu.alkiory.com/api/exports/download?token=sample',
  },
  'password-created': { email: 'ana@example.com' },
};

const templates = Object.keys(samples) as TransactionalTemplate[];

const sendTo = process.argv
  .find((arg) => arg.startsWith('--send='))
  ?.slice('--send='.length)
  ?.trim();

const outDir = join(tmpdir(), 'mykinyuu-mail-preview');
mkdirSync(outDir, { recursive: true });

const rendered = templates.map((template) => {
  const email = renderTransactionalEmail(template, samples[template]);
  const file = join(outDir, `${template}.html`);
  writeFileSync(file, email.html, 'utf8');
  console.log(`📝 ${template}: ${file} — "${email.subject}"`);
  return { template, ...email };
});

const campaign = renderCampaignEmail(
  'Novedades de diciembre',
  'Ya puedes cerrar el mes con el ritmo del mes y el panel familiar.\n\nEste es un correo de ejemplo para revisar la plantilla.',
  'es',
);
const campaignFile = join(outDir, 'campaign.html');
writeFileSync(campaignFile, campaign.html, 'utf8');
console.log(`📝 campaign: ${campaignFile} — "${campaign.subject}"`);

async function send() {
  if (!sendTo) return;

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM ?? 'My Kinyuu <onboarding@resend.dev>';
  if (!apiKey) {
    console.error('❌ RESEND_API_KEY is not set; previews were written, nothing was sent.');
    process.exitCode = 1;
    return;
  }
  if (/@resend\.dev/i.test(from)) {
    console.warn(
      '⚠️ MAIL_FROM uses Resend\'s test sender: only the Resend account owner receives it.',
    );
  }

  const client = new Resend(apiKey);
  for (const email of [...rendered, campaign]) {
    const result = await client.emails.send({
      from,
      to: sendTo,
      subject: `[preview] ${email.subject}`,
      html: email.html,
    });
    if (result.error) {
      console.error(`❌ ${email.label}: ${result.error.message}`);
      process.exitCode = 1;
    } else {
      console.log(`📨 ${email.label} sent to ${sendTo} (id: ${result.data?.id})`);
    }
  }
}

void send();
