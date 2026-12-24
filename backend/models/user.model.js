import { query } from '../config/db.js';

const SAFE_COLUMNS =
  'id, full_name, username, email, phone, role, is_active, last_login_at, created_at, updated_at';

export async function findById(id, connection = null) {
  const rows = await query(`SELECT ${SAFE_COLUMNS} FROM users WHERE id = ?`, [id], connection);
  return rows[0] || null;
}

export async function findByIdWithPassword(id, connection = null) {
  const rows = await query('SELECT * FROM users WHERE id = ?', [id], connection);
  return rows[0] || null;
}

export async function findByUsername(username, connection = null) {
  const rows = await query('SELECT * FROM users WHERE username = ?', [username], connection);
  return rows[0] || null;
}

export async function findByEmail(email, connection = null) {
  const rows = await query('SELECT * FROM users WHERE email = ?', [email], connection);
  return rows[0] || null;
}

export async function findByLoginIdentifier(identifier, connection = null) {
  const rows = await query(
    'SELECT * FROM users WHERE username = ? OR email = ? LIMIT 1',
    [identifier, identifier],
    connection
  );
  return rows[0] || null;
}

export async function countAll(connection = null) {
  const rows = await query('SELECT COUNT(*) AS total FROM users', [], connection);
  return Number(rows[0]?.total || 0);
}

export async function findAll({ search, role, isActive, limit = 20, offset = 0 } = {}, connection = null) {
  const where = [];
  const params = [];

  if (search) {
    where.push('(full_name LIKE ? OR username LIKE ? OR email LIKE ? OR phone LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  if (role) {
    where.push('role = ?');
    params.push(role);
  }
  if (isActive !== undefined && isActive !== null && isActive !== '') {
    where.push('is_active = ?');
    params.push(isActive === true || isActive === '1' || isActive === 'true' ? 1 : 0);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(`SELECT COUNT(*) AS total FROM users ${whereClause}`, params, connection);
  const rows = await query(
    `SELECT ${SAFE_COLUMNS} FROM users ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );

  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO users (full_name, username, email, phone, password_hash, role, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      data.full_name,
      data.username,
      data.email || null,
      data.phone || null,
      data.password_hash,
      data.role || 'cashier',
      data.is_active !== undefined ? (data.is_active ? 1 : 0) : 1,
    ],
    connection
  );
  return findById(result.insertId, connection);
}

export async function update(id, data, connection = null) {
  const fields = [];
  const params = [];
  const allowed = ['full_name', 'email', 'phone', 'role', 'password_hash', 'is_active', 'last_login_at'];

  for (const key of allowed) {
    if (data[key] !== undefined) {
      fields.push(`${key} = ?`);
      params.push(key === 'is_active' ? (data[key] ? 1 : 0) : data[key]);
    }
  }

  if (fields.length === 0) {
    return findById(id, connection);
  }

  params.push(id);
  await query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, params, connection);
  return findById(id, connection);
}

export async function remove(id, connection = null) {
  await query('UPDATE users SET is_active = 0 WHERE id = ?', [id], connection);
  return findById(id, connection);
}
