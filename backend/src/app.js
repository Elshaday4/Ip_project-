import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import config from '../config/env.js';
import apiRoutes from '../routes/index.js';
import { apiLimiter } from '../middleware/rateLimiter.js';
import { errorHandler, notFoundHandler } from '../middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '../../frontend');

const app = express();

// Security & middleware
app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: false,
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

// Static frontend hosting
app.use(express.static(frontendDir));

// API routes
app.use('/api', apiLimiter, apiRoutes);

// 404 handler for unknown API routes
app.use('/api/*', notFoundHandler);

// Global error handler
app.use(errorHandler);

export default app;
