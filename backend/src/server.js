import config from '../config/environment.js';
import { closePool, testConnection } from '../config/db.js';
import app from './app.js';

const PORT = config.port;

async function startServer() {
  try {
    await testConnection();
    console.log('MySQL database connection established.');
  } catch (err) {
    console.warn(
      `Warning: Could not connect to MySQL on startup (${err.message}). Server will still start.`
    );
  }

  const server = app.listen(PORT, () => {
    console.log(`SuqFlow server running on http://localhost:${PORT}`);
    console.log(`API base URL: http://localhost:${PORT}/api/v1`);
  });

  const shutdown = async (signal) => {
    console.log(`${signal} received. Closing SuqFlow server...`);
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
