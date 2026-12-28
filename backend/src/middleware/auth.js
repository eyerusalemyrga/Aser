import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ApiError } from '../utils/errors.js';
import { loadSessionUser } from '../services/authService.js';

export const authenticate = Object.assign(async (req, _res, next) => {
  try {
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) throw ApiError.unauthorized();
    let payload;
    try {
      payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    } catch {
      throw ApiError.unauthorized('Invalid or expired access token');
    }
    if (payload.scope !== 'PLATFORM') throw ApiError.unauthorized('This session belongs to the other login');
    const user = await loadSessionUser(payload);
    req.user = {
      id: user._id.toString(),
      _id: user._id,
      firstName: user.firstName,
      lastName: user.lastName,
      fullName: user.fullName,
      email: user.email,
      mustChangePassword: user.mustChangePassword
    };
    req.tenant = { scope: 'PLATFORM' };
    next();
  } catch (err) {
    next(err);
  }
}, { isAuthenticate: true });

export function requirePasswordCurrent(req, _res, next) {
  if (req.user?.mustChangePassword) return next(ApiError.forbidden('You must set your password before continuing'));
  next();
}
