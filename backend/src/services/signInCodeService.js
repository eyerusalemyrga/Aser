import crypto from 'node:crypto';
import { SignInCode } from '../models/index.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/errors.js';
import { sendMail } from './mailService.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; 
const CODE_LENGTH = 8;
const CODE_TTL_MS = 24 * 3600 * 1000;
export const MAX_CODE_ATTEMPTS = 5;

const hashCode = (code) => crypto.createHmac('sha256', env.jwtSecret).update(String(code).trim().toUpperCase()).digest('hex');
function generateCode() {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return out;
}


export async function issueSignInCode(ctx, user, { purpose = 'INVITE', organizationName } = {}) {
  await SignInCode.updateMany({ userId: user._id, usedAt: null, cancelledAt: null }, { $set: { cancelledAt: new Date() } });
  const code = generateCode();
  await SignInCode.create({ userId: user._id, codeHash: hashCode(code), purpose, expiresAt: new Date(Date.now() + CODE_TTL_MS), sentBy: ctx.user?._id });

  const platform = !user.organizationId;
  const link = platform ? `${env.consoleAppUrl}/activate` : `${env.clientAppUrl}/activate`;
  const brand = env.platformName;
  const where = platform ? `the ${brand} console` : `${organizationName || 'your organization'} on ${brand}`;
  const subject = purpose === 'RESET' ? `Your ${brand} password reset code` : `Your ${brand} sign-in code`;
  const text = [
    `Hello ${user.firstName},`,
    '',
    purpose === 'RESET'
      ? `Your password for ${where} was reset. Use this one-time code to choose a new password:`
      : `You have been invited to ${where}. Use this one-time code to choose your password:`,
    '',
    `    ${code}`,
    '',
    `Open ${link}, enter your e-mail address (${user.email}) and the code, then choose your password.`,
    `The code works once and expires in 24 hours. ${brand} will never e-mail you a password.`
  ].join('\n');
  const mail = await sendMail({ to: user.email, subject, text });
  const result = { emailDelivered: mail.delivered, ...(mail.delivered ? {} : { emailError: mail.error }) };
  if (!env.smtp.host && !env.brevoKey && env.nodeEnv !== 'production') result.devSignInCode = code;
  return result;
}

export async function consumeSignInCode(user, code) {
  const record = await SignInCode.findOne({ userId: user._id, usedAt: null, cancelledAt: null }).sort('-createdAt');
  const invalid = ApiError.badRequest('The e-mail address or sign-in code is not valid');
  if (!record || record.expiresAt < new Date()) throw invalid;
  if (record.codeHash !== hashCode(code)) {
    record.failedAttempts += 1;
    if (record.failedAttempts >= MAX_CODE_ATTEMPTS) record.cancelledAt = new Date();
    await record.save();
    throw invalid;
  }
  const claimed = await SignInCode.findOneAndUpdate({ _id: record._id, usedAt: null }, { $set: { usedAt: new Date() } });
  if (!claimed) throw invalid;
  return record;
}
