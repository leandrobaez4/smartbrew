import { instagramClientPortalOrigin } from './instagram-portal-origin';

export function portalEmailConfig() {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.PORTAL_EMAIL_FROM;
  const origin = new URL(instagramClientPortalOrigin());
  if (!key || !from || /[\r\n]/.test(from) || origin.protocol !== 'https:') throw new Error('Email not configured');
  return { key, from, loginUrl: `${origin.origin}/portal/login` };
}

async function sendPortalEmail(config: ReturnType<typeof portalEmailConfig>, email: string, subject: string, text: string, idempotencyKey: string) {
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ from: config.from, to: [email], subject, text }),
    });
    const data = await response.json();
    if (!response.ok || typeof data.id !== 'string' || !data.id) throw new Error();
    return data.id as string;
  } catch { throw new Error('No se pudo confirmar el envío del email.'); }
}

export async function sendPortalInvitation(email: string, code: string, inviteHash: string) {
  const config = portalEmailConfig();
  // A fragment keeps the token out of HTTP URLs, access logs and referrer headers.
  const activationUrl = `${new URL(config.loginUrl).origin}/portal/activate#token=${encodeURIComponent(code)}`;
  return sendPortalEmail(config, email, 'Tu invitación a SmartBrew Flow',
    `Te invitaron a SmartBrew Flow para automatizar mensajes y comentarios de Instagram.\n\nAceptar invitación:\n${activationUrl}\n\nEl enlace identifica tu invitación: solo tenés que elegir una contraseña nueva de SmartBrew Flow (mínimo 12 caracteres). Vence en 7 días y se usa una sola vez al confirmar la activación. No compartas este enlace ni ingreses tu contraseña de Instagram en SmartBrew Flow. Después podrás conectar Instagram mediante su pantalla oficial.\n\nSi no esperabas esta invitación, ignorá este mensaje.`,
    `portal-invite/${inviteHash}`);
}

export async function sendSignupConfirmation(email: string, token: string, tokenHash: string) {
  const config = portalEmailConfig();
  const confirmationUrl = `${new URL(config.loginUrl).origin}/portal/signup/confirm#token=${encodeURIComponent(token)}`;
  return sendPortalEmail(config, email, 'Confirmá tu correo de SmartBrew Flow',
    `Solicitaste crear una cuenta de SmartBrew Flow.\n\nConfirmá tu correo y elegí tu contraseña:\n${confirmationUrl}\n\nEl enlace vence en 30 minutos y se utiliza una sola vez. Después podrás conectar tu Instagram desde tu dashboard. Si no solicitaste el registro, ignorá este mensaje.`,
    `flow-signup/${tokenHash}`);
}
