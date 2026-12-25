import 'dotenv/config';

const required = (name, value) => {
  if (value === undefined || value === '') throw new Error(`Missing required environment variable ${name}`);
  return value;
};
const list = (v, fallback) => (v || fallback).split(',').map((s) => s.trim()).filter(Boolean);


const publicUrl = (process.env.RENDER_EXTERNAL_URL ).replace(/\/$/, '');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT),
  mongoUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ,
  corsOrigin: list(process.env.CORS_ORIGIN, `${publicUrl},http://localhost:5174`),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  enableScheduler: process.env.ENABLE_SCHEDULER !== 'false',
  platformName: process.env.PLATFORM_NAME || 'Aser',
  suspendAfterOverdueDays: Number(process.env.SUSPEND_AFTER_OVERDUE_DAYS ?? 7),
  clientAppUrl: process.env.CLIENT_APP_URL || publicUrl,
  consoleAppUrl: process.env.CONSOLE_APP_URL || `${publicUrl}/console`,
  verimailKey: process.env.VERIMAIL_API_KEY || '',
  brevoKey: process.env.BREVO_API_KEY || '', 
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT ),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM 
  }
};

export function assertEnv() {
  required('MONGODB_URI', env.mongoUri);
  required('JWT_SECRET', env.jwtSecret);
  if (env.jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
}
