import { env } from '../config/env.js';
import { asyncHandler } from '../utils/errors.js';
import * as auth from '../services/authService.js';
import { ok, handle, ctxFrom } from './_respond.js';

const COOKIE = 'aser_console_session';
const cookieOpts = (expiresAt) => ({
  httpOnly: true, secure: env.cookieSecure, sameSite: 'strict', path: '/api/v1/platform/auth',
  ...(expiresAt ? { expires: new Date(expiresAt) } : {})
});
const meta = (req) => ({ ip: req.ip, userAgent: req.get('user-agent') });

const person = (user) => ({
  id: user._id, firstName: user.firstName, lastName: user.lastName, fullName: user.fullName, email: user.email, mustChangePassword: user.mustChangePassword
});

async function sessionResponse(res, { accessToken, refreshToken, user }) {
  const expiresAt = await auth.refreshExpiry(refreshToken);
  res.cookie(COOKIE, refreshToken, cookieOpts(expiresAt));
  ok(res, { accessToken, sessionExpiresAt: expiresAt, ...(user ? { user: person(user) } : {}) });
}

export const authController = {
  login: asyncHandler(async (req, res) => sessionResponse(res, await auth.login(req.body.email, req.body.password, meta(req)))),
  activate: asyncHandler(async (req, res) => sessionResponse(res, await auth.activate(req.body, meta(req)))),
  forgotPassword: asyncHandler(async (req, res) => ok(res, await auth.forgotPassword(req.body.email))),
  refresh: asyncHandler(async (req, res) => sessionResponse(res, await auth.refresh(req.cookies?.[COOKIE], meta(req)))),
  logout: asyncHandler(async (req, res) => {
    await auth.logout(req.cookies?.[COOKIE]);
    res.clearCookie(COOKIE, cookieOpts());
    ok(res, { loggedOut: true });
  }),
  me: handle((req) => person(req.user)),
  changePassword: asyncHandler(async (req, res) => sessionResponse(res, await auth.changePassword(ctxFrom(req), req.body.currentPassword, req.body.newPassword)))
};
