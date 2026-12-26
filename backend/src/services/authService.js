import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User, RefreshToken } from '../models/index.js';
import { ApiError } from '../utils/errors.js';
import { runAsSystem, runAsPlatform } from '../utils/tenant.js';
import { consumeSignInCode, issueSignInCode } from './signInCodeService.js';

const BCRYPT_ROUNDS = 12;
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const SESSION_HOURS = 8;
let dummyHash;
const getDummyHash = async () => { dummyHash ||= await bcrypt.hash(crypto.randomBytes(16).toString('hex'), BCRYPT_ROUNDS); return dummyHash; };
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const INVALID = 'Invalid email or password';

export const hashPassword = (pw) => bcrypt.hash(pw, BCRYPT_ROUNDS);

export function assertPasswordPolicy(pw) {
  if (typeof pw !== 'string' || pw.length < 10 || !/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/\d/.test(pw)) {
    throw ApiError.badRequest('Password must be at least 10 characters and include upper-case, lower-case and a digit');
  }
}

function assertConsoleAdmin(user) {
  if (user.organizationId || (user.roleId && user.roleId.code !== 'PLATFORM_ADMIN')) throw ApiError.forbidden('Your account cannot use this console');
}

const signAccessToken = (user) => jwt.sign({ sub: user._id.toString(), scope: 'PLATFORM' }, env.jwtSecret, { expiresIn: env.jwtExpiresIn, algorithm: 'HS256' });

async function issueRefreshToken(user, { family, expiresAt, meta } = {}) {
  const token = crypto.randomBytes(48).toString('base64url');
  await RefreshToken.create({
    userId: user._id,
    scope: 'PLATFORM',
    tokenHash: hashToken(token),
    family: family || crypto.randomUUID(),
    expiresAt: expiresAt || new Date(Date.now() + SESSION_HOURS * 3600000),
    userAgent: meta?.userAgent?.slice(0, 300),
    ipAddress: meta?.ip
  });
  return token;
}

export async function revokeAllSessions(userId, session) {
  await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } }, { session });
}

async function findUserForLogin(email) {
  return runAsSystem(() => User.findOne({ email: String(email).toLowerCase().trim(), organizationId: null }).select('+passwordHash').populate('roleId'));
}

export async function login(email, password, meta) {
  const user = await findUserForLogin(email);
  const ok = await bcrypt.compare(String(password), user?.passwordHash || await getDummyHash());
  if (!user) throw ApiError.unauthorized(INVALID);
  return runAsSystem(async () => {
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw ApiError.tooMany(`Account temporarily locked after repeated failed logins. Try again after ${user.lockedUntil.toISOString().slice(11, 16)} UTC`);
    }
    if (!ok) {
      user.failedLoginCount = (user.failedLoginCount || 0) + 1;
      if (user.failedLoginCount >= MAX_FAILED_LOGINS) { user.lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60000); user.failedLoginCount = 0; }
      await user.save();
      throw ApiError.unauthorized(INVALID);
    }
    if (user.accountStatus === 'DEACTIVATED') throw ApiError.forbidden('Your account has been deactivated');
    if (user.accountStatus !== 'ACTIVATED') throw ApiError.unauthorized(INVALID);
    assertConsoleAdmin(user);
    user.failedLoginCount = 0;
    user.lockedUntil = undefined;
    user.lastLoginAt = new Date();
    await user.save();
    const refreshToken = await issueRefreshToken(user, { meta });
    return { accessToken: signAccessToken(user), refreshToken, user };
  });
}

export async function refresh(rawToken, meta) {
  if (!rawToken) throw ApiError.unauthorized('Missing session');
  return runAsSystem(async () => {
    const record = await RefreshToken.findOne({ tokenHash: hashToken(rawToken) });
    if (!record || record.scope !== 'PLATFORM') throw ApiError.unauthorized('Invalid session');
    if (record.revokedAt) {
      await RefreshToken.updateMany({ family: record.family, revokedAt: null }, { $set: { revokedAt: new Date() } });
      throw ApiError.unauthorized('Session reuse detected; please log in again');
    }
    if (record.expiresAt < new Date()) throw ApiError.unauthorized('Session expired; please log in again');
    const user = await User.findById(record.userId).populate('roleId');
    if (!user || user.accountStatus !== 'ACTIVATED') throw ApiError.unauthorized('Account is not active');
    assertConsoleAdmin(user);
    const claimed = await RefreshToken.findOneAndUpdate({ _id: record._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    if (!claimed) throw ApiError.unauthorized('Session already refreshed');
    const refreshToken = await issueRefreshToken(user, { family: record.family, expiresAt: record.expiresAt, meta });
    await RefreshToken.updateOne({ _id: record._id }, { $set: { replacedBy: hashToken(refreshToken) } });
    return { accessToken: signAccessToken(user), refreshToken, user, expiresAt: record.expiresAt };
  });
}

export async function logout(rawToken) {
  if (!rawToken) return;
  await runAsSystem(() => RefreshToken.updateOne({ tokenHash: hashToken(rawToken), revokedAt: null }, { $set: { revokedAt: new Date() } }));
}

export async function activate({ email, code, newPassword }, meta) {
  assertPasswordPolicy(newPassword);
  const user = await findUserForLogin(email);
  const invalid = ApiError.badRequest('The e-mail address or sign-in code is not valid');
  if (!user || user.accountStatus === 'DEACTIVATED') throw invalid;
  return runAsSystem(async () => {
    assertConsoleAdmin(user);
    await consumeSignInCode(user, code);
    user.passwordHash = await hashPassword(newPassword);
    user.accountStatus = 'ACTIVATED';
    user.mustChangePassword = false;
    user.passwordChangedAt = new Date();
    user.failedLoginCount = 0;
    user.lockedUntil = undefined;
    user.lastLoginAt = new Date();
    await user.save();
    await revokeAllSessions(user._id);
    const refreshToken = await issueRefreshToken(user, { meta });
    return { accessToken: signAccessToken(user), refreshToken, user };
  });
}


export async function forgotPassword(email) {
  const user = await findUserForLogin(email);
  const answer = { sent: true };
  if (!user || user.accountStatus === 'DEACTIVATED') return answer;
  const { devSignInCode } = await runAsPlatform(() => issueSignInCode({ user }, user, { purpose: 'RESET' }));
  return devSignInCode ? { ...answer, devSignInCode } : answer;
}

export async function changePassword(ctx, currentPassword, newPassword) {
  const user = await User.findById(ctx.user._id).select('+passwordHash');
  if (!user || !user.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) throw ApiError.badRequest('Current password is incorrect');
  assertPasswordPolicy(newPassword);
  if (await bcrypt.compare(newPassword, user.passwordHash)) throw ApiError.badRequest('New password must differ from the current password');
  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  user.passwordChangedAt = new Date();
  await user.save();
  await runAsSystem(() => revokeAllSessions(user._id)); 
  const refreshToken = await runAsSystem(() => issueRefreshToken(user, { meta: { ip: ctx.ip } }));
  return { accessToken: signAccessToken(user), refreshToken };
}

export async function loadSessionUser(payload) {
  return runAsSystem(async () => {
    const user = await User.findById(payload.sub).populate('roleId').lean();
    if (!user || user.accountStatus !== 'ACTIVATED') throw ApiError.unauthorized('Account is not active');
    if (user.passwordChangedAt && payload.iat * 1000 < user.passwordChangedAt.getTime() - 1000) throw ApiError.unauthorized('Session is no longer valid');
    assertConsoleAdmin(user);
    return user;
  });
}

export async function refreshExpiry(rawToken) {
  const rec = await runAsSystem(() => RefreshToken.findOne({ tokenHash: hashToken(rawToken) }).select('expiresAt').lean());
  return rec?.expiresAt;
}
