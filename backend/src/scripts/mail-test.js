
import { env } from '../config/env.js';

const to = process.argv[2];
if (!to) { console.error('Usage: npm run mail:test -- you@example.com'); process.exit(1); }
if (!env.smtp.host) { console.error('SMTP_HOST is empty in backend/.env, so e-mails are only printed to the console. Fill in the SMTP_* settings first.'); process.exit(1); }

const nodemailer = (await import('nodemailer')).default;
const t = nodemailer.createTransport({
  host: env.smtp.host, port: env.smtp.port, secure: env.smtp.secure,
  auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined
});
try {
  await t.verify();
  console.log(`Connected to ${env.smtp.host}:${env.smtp.port} as ${env.smtp.user || '(no login)'}.`);
  const info = await t.sendMail({ from: env.smtp.from, to, subject: `${env.platformName}: test e-mail`, text: `Your ${env.platformName} e-mail settings work. Sign-in codes will now be sent by e-mail.` });
  console.log(`Sent to ${to} (${info.messageId}). Check the inbox and the spam folder.`);
} catch (err) {
  console.error(`E-mail failed: ${err.message}`);
  if (/auth|credentials|535|534/i.test(err.message)) console.error('Check SMTP_USER and SMTP_PASS. For Gmail use an App Password.');
  if (/ECONNREFUSED|ETIMEDOUT|ENOTFOUND/i.test(err.message)) console.error('Check SMTP_HOST and SMTP_PORT (587 with SMTP_SECURE=false, or 465 with SMTP_SECURE=true).');
  process.exit(1);
}
