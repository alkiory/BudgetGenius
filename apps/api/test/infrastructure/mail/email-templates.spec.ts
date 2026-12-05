import {
  escapeHtml,
  renderCampaignEmail,
  renderTransactionalEmail,
} from '@infrastructure/mail/email-templates';

describe('email templates', () => {
  it('renders the password reset email with the My Kinyuu brand and the reset link', () => {
    const email = renderTransactionalEmail('password-reset', {
      resetUrl: 'https://mykinyuu.alkiory.com/auth/reset-password?token=abc123',
    });

    expect(email.label).toBe('Password reset email');
    expect(email.subject).toContain('My Kinyuu');
    expect(email.subject).not.toContain('BudgetGenius');
    expect(email.html).toContain(
      'https://mykinyuu.alkiory.com/auth/reset-password?token=abc123',
    );
    expect(email.html).toContain('My Kinyuu');
    expect(email.html).toContain('expira en 1 hora');
  });

  it('renders the welcome email with the confirmation link and escapes the name', () => {
    const email = renderTransactionalEmail('welcome', {
      name: 'Ana <b>Ruiz</b>',
      verifyUrl: 'https://mykinyuu.alkiory.com/auth/verify-email?token=abc',
    });

    expect(email.label).toBe('Welcome email');
    expect(email.subject).toContain('My Kinyuu');
    expect(email.html).toContain('Ana &lt;b&gt;Ruiz&lt;/b&gt;');
    expect(email.html).not.toContain('Ana <b>Ruiz</b>');
    expect(email.html).toContain(
      'https://mykinyuu.alkiory.com/auth/verify-email?token=abc',
    );
    expect(email.html).toContain('24 horas');
  });

  it('renders the export-ready email with the file name, the link and its expiry', () => {
    const email = renderTransactionalEmail('export-ready', {
      filename: 'transactions-2026-12-05.pdf',
      downloadUrl: 'https://api.test/api/exports/download?token=abc',
    });

    expect(email.label).toBe('Export ready email');
    expect(email.subject).toContain('My Kinyuu');
    expect(email.html).toContain('transactions-2026-12-05.pdf');
    expect(email.html).toContain(
      'https://api.test/api/exports/download?token=abc',
    );
    expect(email.html).toContain('7 días');
    expect(email.html).toContain('Preferencias de Notificaciones');
  });

  it('escapes campaign copy so an operator cannot inject markup', () => {
    const email = renderCampaignEmail(
      'Hola <script>alert(1)</script>',
      'Primera línea\n\nSegunda <b>línea</b>',
      'es',
    );

    expect(email.label).toBe('Campaign email');
    expect(email.html).toContain('Hola &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(email.html).toContain('Segunda &lt;b&gt;línea&lt;/b&gt;');
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('activaste los correos de marketing');
  });

  it('keeps the English opt-out note for the English locale', () => {
    const email = renderCampaignEmail('Hello', 'Body', 'en');

    expect(email.html).toContain(
      'You receive this email because you turned on',
    );
    expect(email.html).toContain('My Kinyuu');
  });

  it('escapes the five HTML-significant characters', () => {
    expect(escapeHtml(`& < > " '`)).toBe('&amp; &lt; &gt; &quot; &#39;');
  });
});
