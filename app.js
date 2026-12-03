import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errors, limiter, requestId, restrictOrigin, sanitize } from './middleware/security.js';
import { apiRoutes } from './routes/index.js';
import { fail } from './utils/http.js';

export const app = express();
app.disable('x-powered-by');
if (process.env.RENDER === 'true') app.set('trust proxy', 1);
app.use(helmet({ strictTransportSecurity: env.production ? undefined : false }));
app.get('/', (_req, res) => res.redirect('/api/v1/salud'));
app.use(['/api/v1', '/api'], requestId, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
}, restrictOrigin, cors({
  origin: env.externalOrigins, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Violetta-Request', 'Idempotency-Key'],
  exposedHeaders: ['X-Correlation-Id', 'Location']
}), limiter(500), express.json({ limit: '100kb' }), sanitize, apiRoutes);
app.use((_req, _res) => fail(404, 'Recurso no encontrado.'));
app.use(errors);
