import mysql from 'mysql2/promise';
import config from './env.js';

/**
 * MySQL connection pool configured from environment variables.
 */
let pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: config.db.connectionLimit,
  queueLimit: 0,
  decimalNumbers: true,
  timezone: 'Z',
});

/**
 * Returns the active database pool.
 */
export function getPool() {
  return pool;
}

/**
 * Replaces the active pool (primarily used in automated tests).
 */
export function setPool(customPool) {
  pool = customPool;
}

/**
 * Executes a parameterized query against the pool or an existing connection.
 */
export async function query(sql, params = [], connection = null) {
  const executor = connection || pool;
  const [rows] = await executor.query(sql, params);
  return rows;
}

/**
 * Runs a callback inside a MySQL transaction.
 */
export async function withTransaction(callback) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

/**
 * Verifies database connectivity by acquiring and releasing a connection.
 */
export async function testConnection() {
  const connection = await pool.getConnection();
  try {
    await connection.ping();
  } finally {
    connection.release();
  }
}

export async function closePool() {
  if (pool && typeof pool.end === 'function') {
    await pool.end();
  }
}

export default pool;
