import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import config from '../config/environment.js';
import { hashPassword } from '../utils/password.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const seedSqlPath = path.resolve(__dirname, '../../database/seed.sql');

async function seed() {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    multipleStatements: true,
  });

  try {
    const ownerUsername = process.env.SEED_OWNER_USERNAME || 'owner';
    const ownerPassword = process.env.SEED_OWNER_PASSWORD || 'ChangeMe123!';
    const ownerEmail = process.env.SEED_OWNER_EMAIL || 'owner@suqflow.local';
    const ownerName = process.env.SEED_OWNER_NAME || 'Shop Owner';

    const [existing] = await connection.query('SELECT id FROM users WHERE username = ?', [
      ownerUsername,
    ]);

    if (existing.length === 0) {
      const passwordHash = await hashPassword(ownerPassword);
      await connection.query(
        `INSERT INTO users (full_name, username, email, password_hash, role, is_active, token_version)
         VALUES (?, ?, ?, ?, 'OWNER', 1, 0)`,
        [ownerName, ownerUsername, ownerEmail, passwordHash]
      );
      console.log(`Seeded OWNER user: ${ownerUsername}`);
    } else {
      console.log(`OWNER user '${ownerUsername}' already exists. Skipping.`);
    }

    const sql = await fs.readFile(seedSqlPath, 'utf8');
    await connection.query(sql);
    console.log('Seed data loaded from database/seed.sql');
  } finally {
    await connection.end();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
