import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import api from './routes/index.js';
import swaggerUi from 'swagger-ui-express';
import { listEndpoints, publicList, buildOpenApi, renderIndexHtml } from './routes/apiIndex.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

function sanitize(obj) {
  if (Array.isArray(obj)) return obj.map(sanitize);
  if (obj && typeof obj === 'object' && obj.constructor === Object) {
    return Object.fromEntries(Object.entries(obj).filter(([k]) => !k.startsWith('$') && !k.includes('.')).map(([k, v]) => [k, sanitize(v)]));
  }
  return obj;
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: env.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use((req, _res, next) => {
    req.body = sanitize(req.body);
    
    for (const k of Object.keys(req.query)) {
      if (k.startsWith('$') || k.includes('.')) delete req.query[k];
      else if (typeof req.query[k] === 'object') delete req.query[k]; 
    }
    next();
  });
  app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 600, standardHeaders: 'draft-7', legacyHeaders: false }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    const db = mongoose.connection.readyState === 1 ? 'up' : 'down';
    res.status(db === 'up' ? 200 : 503).json({ status: db === 'up' ? 'ok' : 'degraded', database: db, time: new Date().toISOString() });
  });
  
  let endpoints; let openapi;
  const getEndpoints = () => (endpoints ||= listEndpoints(api));
  app.get('/favicon.ico', (_req, res) => res.status(204).end());
  app.get('/', (req, res) => res.type('html').send(renderIndexHtml(getEndpoints(), `${req.protocol}://${req.get('host')}`)));
  app.get('/api', (_req, res) => res.json({ data: publicList(getEndpoints()), meta: { total: getEndpoints().length } }));
  app.get('/api/schema', (_req, res) => res.json(openapi ||= buildOpenApi(getEndpoints())));
  app.use('/api/schema/swagger-ui', swaggerUi.serve, swaggerUi.setup(null, {
    customSiteTitle: 'Aser console API — Swagger UI',
    swaggerOptions: { url: '/api/schema', persistAuthorization: true, displayRequestDuration: true, docExpansion: 'none', filter: true, tryItOutEnabled: true }
  }));

  app.use('/api/v1', api);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
