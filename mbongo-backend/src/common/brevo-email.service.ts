import { Injectable, Logger } from '@nestjs/common';

export interface BrevoEmailOptions {
  to: { email: string; name?: string };
  subject: string;
  htmlContent: string;
  textContent?: string;
}

const BRAND = {
  primary: '#C9A84C',
  dark: '#111111',
  bg: '#F7F6F2',
  text: '#1A1A1A',
  muted: '#666666',
  border: '#E8E3D8',
  green: '#1A7A4A',
};

function emailShell(bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mbongo</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:'Helvetica Neue',Helvetica,Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg}">
<tr><td align="center" style="padding:32px 16px">
<table width="100%" style="max-width:520px;background:#fff;border-radius:16px;overflow:hidden;border:1px solid ${BRAND.border}">

  <!-- En-tête -->
  <tr><td style="background:${BRAND.dark};padding:28px 36px">
    <table width="100%"><tr>
      <td><span style="font-size:22px;font-weight:900;color:#fff;letter-spacing:-0.5px">M<span style="color:${BRAND.primary}">.</span>bongo</span></td>
      <td align="right"><span style="font-size:11px;color:#ffffff60;font-weight:600;letter-spacing:1.5px;text-transform:uppercase">Banque mobile CADECO</span></td>
    </tr></table>
  </td></tr>

  <!-- Corps -->
  <tr><td style="padding:36px 36px 28px">
    ${bodyHtml}
  </td></tr>

  <!-- Pied de page -->
  <tr><td style="background:#F2EFE8;padding:20px 36px;border-top:1px solid ${BRAND.border}">
    <p style="margin:0;font-size:11px;color:${BRAND.muted};line-height:1.6">
      Cet email a été envoyé par <strong>Mbongo</strong>, la banque mobile de la CADECO.<br>
      Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.<br>
      <span style="color:${BRAND.primary}">mbongo.app</span> · République Démocratique du Congo
    </p>
  </td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

/**
 * Service d'envoi d'emails transactionnels via Brevo.
 * Env vars requises:
 *   BREVO_API_KEY        — clé API Brevo
 *   BREVO_FROM_EMAIL     — ex: noreply@mbongo.app
 *   BREVO_FROM_NAME      — ex: Mbongo
 */
@Injectable()
export class BrevoEmailService {
  private readonly logger = new Logger(BrevoEmailService.name);
  private readonly apiKey = process.env.BREVO_API_KEY ?? '';
  private readonly fromEmail = process.env.BREVO_FROM_EMAIL ?? 'noreply@mbongo.app';
  private readonly fromName = process.env.BREVO_FROM_NAME ?? 'Mbongo';

  async send(opts: BrevoEmailOptions): Promise<void> {
    if (!this.apiKey) {
      this.logger.warn('Service email non configuré ; aucun envoi');
      throw new Error('Service email non configuré');
    }

    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      headers: {
        'api-key': this.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: this.fromName, email: this.fromEmail },
        to: [opts.to],
        subject: opts.subject,
        htmlContent: opts.htmlContent,
        textContent: opts.textContent,
      }),
    });

    if (!resp.ok) {
      this.logger.error(`Brevo email failed: ${resp.status}`);
      throw new Error(`Email send failed: ${resp.status}`);
    }

    this.logger.log('Email accepté par le service');
  }

  async sendOtp(email: string, name: string, code: string): Promise<void> {
    const safeName = name.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
    const digits = code.split('').map(d =>
      `<span style="display:inline-block;width:44px;height:56px;line-height:56px;text-align:center;background:#F7F6F2;border:2px solid ${BRAND.border};border-radius:10px;font-size:26px;font-weight:900;color:${BRAND.text};margin:0 3px">${d}</span>`
    ).join('');

    await this.send({
      to: { email, name },
      subject: `${code} — Code de vérification Mbongo`,
      htmlContent: emailShell(`
        <h2 style="margin:0 0 8px;font-size:22px;font-weight:900;color:${BRAND.text}">Code de vérification</h2>
        <p style="margin:0 0 28px;font-size:14px;color:${BRAND.muted}">Bonjour <strong>${safeName}</strong>, voici votre code de vérification Mbongo :</p>
        <div style="text-align:center;margin:0 0 28px">${digits}</div>
        <div style="background:#FFF8E8;border:1px solid ${BRAND.primary}40;border-radius:10px;padding:14px 18px;margin:0 0 24px">
          <p style="margin:0;font-size:13px;color:${BRAND.text}"><strong>⏱ Ce code expire dans 10 minutes.</strong><br>Ne le partagez jamais — Mbongo ne vous demandera jamais votre code par téléphone ou email.</p>
        </div>
        <p style="margin:0;font-size:13px;color:${BRAND.muted}">Si vous n'avez pas demandé ce code, ignorez cet email. Votre compte reste sécurisé.</p>
      `),
      textContent: `Votre code Mbongo : ${code} (valable 10 minutes). Ne le partagez pas.`,
    });
  }

  async sendKycStatusEmail(email: string, name: string, status: 'APPROVED' | 'REJECTED', reason?: string): Promise<void> {
    const approved = status === 'APPROVED';
    const icon = approved ? '✅' : '⚠️';
    const title = approved ? 'Vérification approuvée' : 'Vérification à corriger';
    const accentColor = approved ? BRAND.green : '#B05000';

    const body = approved
      ? `<p style="font-size:14px;color:${BRAND.text};line-height:1.7">Félicitations ! Votre identité a été <strong style="color:${BRAND.green}">vérifiée avec succès</strong>. Vous avez désormais accès à toutes les fonctionnalités Mbongo : transferts, retraits, paiements et plus encore.</p>
         <div style="background:#F0FAF4;border:1px solid ${BRAND.green}40;border-radius:10px;padding:16px 18px;margin:20px 0">
           <p style="margin:0;font-size:13px;color:${BRAND.green};font-weight:700">Votre compte est maintenant pleinement actif.</p>
         </div>`
      : `<p style="font-size:14px;color:${BRAND.text};line-height:1.7">Votre dossier de vérification d'identité n'a pas pu être validé en l'état.</p>
         ${reason ? `<div style="background:#FFF5F0;border:1px solid #B0500040;border-radius:10px;padding:16px 18px;margin:20px 0"><p style="margin:0 0 6px;font-size:12px;color:${BRAND.muted};font-weight:700;text-transform:uppercase;letter-spacing:1px">Motif</p><p style="margin:0;font-size:14px;color:${BRAND.text}">${reason}</p></div>` : ''}
         <p style="font-size:14px;color:${BRAND.text};line-height:1.7">Veuillez soumettre à nouveau vos documents en vous assurant qu'ils sont <strong>lisibles, en cours de validité</strong> et conformes aux exigences.</p>`;

    await this.send({
      to: { email, name },
      subject: `${icon} ${title} — Mbongo`,
      htmlContent: emailShell(`
        <div style="display:flex;align-items:center;margin:0 0 20px">
          <div style="width:48px;height:48px;border-radius:12px;background:${accentColor}18;display:flex;align-items:center;justify-content:center;margin-right:14px;font-size:24px;line-height:48px;text-align:center">${icon}</div>
          <div>
            <h2 style="margin:0;font-size:20px;font-weight:900;color:${BRAND.text}">${title}</h2>
            <p style="margin:4px 0 0;font-size:13px;color:${BRAND.muted}">Dossier KYC — Mbongo</p>
          </div>
        </div>
        <p style="margin:0 0 16px;font-size:14px;color:${BRAND.muted}">Bonjour <strong style="color:${BRAND.text}">${name}</strong>,</p>
        ${body}
      `),
    });
  }

  async sendAdminPinResetEmail(email: string, nameOrPhone: string, resetToken: string): Promise<void> {
    const adminPanelUrl = process.env.ADMIN_PANEL_URL ?? 'https://mbongo-admin.vercel.app';
    const resetUrl = `${adminPanelUrl}/reset-pin?token=${resetToken}`;
    await this.send({
      to: { email, name: nameOrPhone },
      subject: 'Réinitialisation de votre accès Mbongo Admin',
      htmlContent: emailShell(`
        <h2 style="margin:0 0 8px;font-size:22px;font-weight:900;color:${BRAND.text}">Réinitialiser votre PIN admin</h2>
        <p style="margin:0 0 24px;font-size:14px;color:${BRAND.muted}">Bonjour <strong>${nameOrPhone}</strong>,</p>
        <p style="font-size:14px;color:${BRAND.text};line-height:1.7">Nous avons reçu une demande de réinitialisation de votre code PIN administrateur. Cliquez sur le bouton ci-dessous pour en définir un nouveau :</p>
        <div style="text-align:center;margin:28px 0">
          <a href="${resetUrl}" style="display:inline-block;background:${BRAND.dark};color:${BRAND.primary};padding:16px 36px;border-radius:12px;font-size:15px;font-weight:900;text-decoration:none;letter-spacing:0.3px">Réinitialiser mon PIN →</a>
        </div>
        <div style="background:#F7F6F2;border:1px solid ${BRAND.border};border-radius:10px;padding:14px 18px;margin:0 0 20px">
          <p style="margin:0;font-size:12px;color:${BRAND.muted}">Ce lien est <strong>valable 15 minutes</strong> et ne peut être utilisé qu'une seule fois.<br>
          Si le bouton ne fonctionne pas : <a href="${resetUrl}" style="color:${BRAND.primary};word-break:break-all">${resetUrl}</a></p>
        </div>
        <p style="margin:0;font-size:13px;color:${BRAND.muted}">Si vous n'avez pas demandé cette réinitialisation, aucune action n'est requise. Votre PIN reste inchangé.</p>
      `),
      textContent: `Réinitialisez votre PIN admin Mbongo : ${resetUrl} (valable 15 min)`,
    });
  }

  async sendTransactionEmail(email: string, name: string, amount: number, currency: string, type: string, reference: string): Promise<void> {
    const fmt = new Intl.NumberFormat('fr-FR').format(amount);
    const typeLabel = type.replace(/_/g, ' ').replace(/:/g, ' — ');
    await this.send({
      to: { email, name },
      subject: `Confirmation de transaction — ${fmt} ${currency}`,
      htmlContent: emailShell(`
        <h2 style="margin:0 0 8px;font-size:22px;font-weight:900;color:${BRAND.text}">Transaction confirmée</h2>
        <p style="margin:0 0 24px;font-size:14px;color:${BRAND.muted}">Bonjour <strong>${name}</strong>, votre opération a bien été traitée.</p>
        <table width="100%" style="border-collapse:collapse;margin:0 0 24px">
          <tr style="background:#F7F6F2"><td style="padding:12px 16px;font-size:13px;color:${BRAND.muted};width:40%">Type</td><td style="padding:12px 16px;font-size:13px;font-weight:700;color:${BRAND.text}">${typeLabel}</td></tr>
          <tr><td style="padding:12px 16px;font-size:13px;color:${BRAND.muted};border-top:1px solid ${BRAND.border}">Montant</td><td style="padding:12px 16px;border-top:1px solid ${BRAND.border};font-size:20px;font-weight:900;color:${BRAND.primary}">${fmt} ${currency}</td></tr>
          <tr style="background:#F7F6F2"><td style="padding:12px 16px;font-size:13px;color:${BRAND.muted};border-top:1px solid ${BRAND.border}">Référence</td><td style="padding:12px 16px;border-top:1px solid ${BRAND.border};font-size:13px;font-family:monospace;color:${BRAND.text}">${reference}</td></tr>
        </table>
        <p style="margin:0;font-size:12px;color:${BRAND.muted}">Conservez cette référence pour tout litige. L'équipe Mbongo reste à votre disposition.</p>
      `),
    });
  }
}
