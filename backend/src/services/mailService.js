import dns from 'node:dns';
import { env } from '../config/env.js';


dns.setDefaultResultOrder('ipv4first');


let transport;
async function getTransport() {
  if (!env.smtp.host) return null;
  if (!transport) {
    const nodemailer = (await import('nodemailer')).default;
    transport = nodemailer.createTransport({
      host: env.smtp.host, port: env.smtp.port, secure: env.smtp.secure,
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined
    });
  }
  return transport;
}

function parseFrom(from) {
  if (from && typeof from === 'object') return { name: from.name || env.platformName, email: from.address || from.email };
  from = String(from || '');
  const m = /^\s*"?(.*?)"?\s*<([^>]+)>\s*$/.exec(from);
  return m ? { name: m[1] || env.platformName, email: m[2] } : { name: env.platformName, email: from.trim() };
}

async function sendWithBrevo({ to, subject, text }) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { 'api-key': env.brevoKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: parseFrom(env.smtp.from), to: [{ email: to }], subject, textContent: text })
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`Brevo: ${body.message || `HTTP ${res.status}`}`);
  }
}

export async function sendMail({ to, subject, text }) {
  try {
    if (env.brevoKey) {
      await sendWithBrevo({ to, subject, text });
      return { delivered: true, channel: 'brevo' };
    }
    const t = await getTransport();
    if (!t) {
      console.log(`\n[mail:dev] To: ${to}\n[mail:dev] Subject: ${subject}\n${text.split('\n').map((l) => `[mail:dev] ${l}`).join('\n')}\n`);
      return { delivered: true, channel: 'console' };
    }
    await t.sendMail({ from: env.smtp.from, to, subject, text });
    return { delivered: true, channel: 'smtp' };
  } catch (err) {
    const why = err.cause?.code || err.cause?.message;
    const message = why && !err.message.includes(why) ? `${err.message} (${why})` : err.message;
    console.error(`[mail] delivery to ${to} failed:`, message);
    return { delivered: false, error: message };
  }
}
