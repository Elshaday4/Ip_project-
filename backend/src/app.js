import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import config from '../config/environment.js';
import { testConnection } from '../config/db.js';
import apiV1Routes from '../routes/index.js';
import { apiLimiter } from '../middleware/rateLimiter.js';
import { errorHandler, notFoundHandler } from '../middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '../../frontend');

const app = express();

app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);
app.use(
  cors({
    origin:
      config.cors.origin === '*'
        ? '*'
        : config.cors.origin.split(',').map((origin) => origin.trim()),
    credentials: config.cors.origin !== '*',
  })
);

if (!config.isTest) {
  app.use(morgan(config.isProduction ? 'combined' : 'dev'));
}

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Preserve existing root static frontend hosting
app.use(express.static(frontendDir));

// Legacy health check path for backwards compatibility (verifies live DB connectivity)
app.get('/api/health', async (_req, res) => {
  try {
    await testConnection();
    return res.status(200).json({ status: 'ok', service: 'SuqFlow API', version: 'v1', database: 'connected' });
  } catch {
    return res.status(503).json({ status: 'degraded', service: 'SuqFlow API', version: 'v1', database: 'disconnected' });
  }
});

// Versioned REST API
app.use('/api/v1', apiLimiter, apiV1Routes);

// 404 for unknown API routes
app.use('/api/*', notFoundHandler);

// Centralized error handler
app.use(errorHandler);

export default app;
