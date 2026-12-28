import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authController as c } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.js';
import { loginSchema, changePasswordSchema, activateSchema, forgotPasswordSchema } from '../validators/index.js';
import { validate, doc } from './_helpers.js';
import { env } from '../config/env.js';

const limiter = (limit, keyBy) => rateLimit({
  windowMs: 15 * 60 * 1000, limit, standardHeaders: 'draft-7', legacyHeaders: false, skip: () => env.nodeEnv === 'test',
  ...(keyBy ? { keyGenerator: keyBy } : {}),
  message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts; try again later' } }
});
const byEmail = (req) => `email:${String(req.body?.email || '').toLowerCase()}`;

const r = Router();
r.post('/login', doc('Log in'), limiter(30), limiter(10, byEmail), validate(loginSchema), c.login);
r.post('/activate', doc('Choose a new password with the e-mailed code'), limiter(20), limiter(8, byEmail), validate(activateSchema), c.activate);
r.post('/forgot-password', doc('E-mail a code to choose a new password'), limiter(10), limiter(3, byEmail), validate(forgotPasswordSchema), c.forgotPassword);
r.post('/refresh', doc('Get a new access token from the session cookie'), c.refresh);
r.post('/logout', doc('End this session'), c.logout);
r.get('/me', doc('Who is signed in'), authenticate, c.me);
r.post('/change-password', doc('Change your own password (ends your other sessions)'), limiter(10), authenticate, validate(changePasswordSchema), c.changePassword);
export default r;
