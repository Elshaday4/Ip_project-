import { query } from '../config/db.js';

export async function findById(id, connection = null) {
  const rows = await query('SELECT * FROM customers WHERE id = ?', [id], connection);
  return rows[0] || null;
}

export async function findByIdForUpdate(id, connection) {
  const rows = await query('SELECT * FROM customers WHERE id = ? FOR UPDATE', [id], connection);
  return rows[0] || null;
}

export async function findByPhone(phone, connection = null) {
  if (!phone) return null;
  const rows = await query('SELECT * FROM customers WHERE phone = ?', [phone], connection);
  return rows[0] || null;
}

export async function findAll(
  { search, hasDebt, isActive, limit = 20, offset = 0 } = {},
  connection = null
) {
  const where = [];
  const params = [];

  if (search) {
    const like = `%${search}%`;
    where.push('(full_name LIKE ? OR phone LIKE ? OR email LIKE ?)');
    params.push(like, like, like);
  }
  if (hasDebt === true || hasDebt === 'true' || hasDebt === '1') {
    where.push('current_debt > 0');
  }
  if (isActive !== undefined && isActive !== null && isActive !== '') {
    where.push('is_active = ?');
    params.push(isActive === true || isActive === '1' || isActive === 'true' ? 1 : 0);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM customers ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT * FROM customers ${whereClause} ORDER BY full_name ASC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );

  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO customers (full_name, phone, email, address, credit_limit, current_debt, notes, is_active)
     VALUES (?, ?, ?, ?, ?, 0, ?, 1)`,
    [
      data.full_name,
      data.phone || null,
      data.email || null,
      data.address || null,
      data.credit_limit ?? 0,
      data.notes || null,
    ],
    connection
  );
  return findById(result.insertId, connection);
}

export async function update(id, data, connection = null) {
  const fields = [];
  const params = [];
  const allowed = ['full_name', 'phone', 'email', 'address', 'credit_limit', 'notes', 'is_active'];

  for (const key of allowed) {
    if (data[key] !== undefined) {
      fields.push(`${key} = ?`);
      params.push(key === 'is_active' ? (data[key] ? 1 : 0) : data[key]);
    }
  }
  if (fields.length === 0) return findById(id, connection);
  params.push(id);
  await query(`UPDATE customers SET ${fields.join(', ')} WHERE id = ?`, params, connection);
  return findById(id, connection);
}

export async function updateDebt(id, newDebt, connection = null) {
  await query('UPDATE customers SET current_debt = ? WHERE id = ?', [newDebt, id], connection);
  return findById(id, connection);
}

export async function remove(id, connection = null) {
  await query('UPDATE customers SET is_active = 0 WHERE id = ?', [id], connection);
  return findById(id, connection);
}
