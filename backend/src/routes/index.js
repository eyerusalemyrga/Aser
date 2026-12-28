import { Router } from 'express';
import { authenticate, requirePasswordCurrent } from '../middleware/auth.js';
import authRoutes from './auth.routes.js';
import { platformUrlpatterns } from './platform.routes.js';
import { doc } from './_helpers.js';
import { handle } from '../controllers/_respond.js';
import { downloadEvidence } from '../controllers/evidence.controller.js';
import { platformBranding } from '../services/brandingService.js';

const platform = Router();
platform.use('/auth', authRoutes);
platform.use(authenticate, requirePasswordCurrent);
for (const [prefix, router] of platformUrlpatterns) platform.use(prefix, router);

const api = Router();
api.get('/evidence/:token', doc('Download an evidence file with a short-lived link'), downloadEvidence);
api.get('/branding', doc('Platform name and logo (public: shown on the sign-in page)'), handle(() => platformBranding()));
api.use('/platform', platform);

export default api;
