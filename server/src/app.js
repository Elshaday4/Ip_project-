import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDir = path.resolve(__dirname, '../../client');

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(clientDir));

app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'SuqFlow API' });
});

export default app;
