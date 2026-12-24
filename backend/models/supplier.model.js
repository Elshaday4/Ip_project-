import { query } from '../config/db.js';

export async function findById(id, connection = null) {
  const rows = await query('SELECT * FROM suppliers WHERE id = ?', [id], connection);
  return rows[0] || null;
}

export async function findAll({ search, isActive, limit = 20, offset = 0 } = {}, connection = null) {
  const where = [];
  const params = [];

  if (search) {
    const like = `%${search}%`;
    where.push('(name LIKE ? OR contact_person LIKE ? OR phone LIKE ? OR email LIKE ?)');
    params.push(like, like, like, like);
  }
  if (isActive !== undefined && isActive !== null && isActive !== '') {
    where.push('is_active = ?');
    params.push(isActive === true || isActive === '1' || isActive === 'true' ? 1 : 0);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM suppliers ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT * FROM suppliers ${whereClause} ORDER BY name ASC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );

  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO suppliers (name, contact_person, phone, email, address, notes, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
    [
      data.name,
      data.contact_person || null,
      data.phone || null,
      data.email || null,
      data.address || null,
      data.notes || null,
    ],
    connection
  );
  return findById(result.insertId, connection);
}

export async function update(id, data, connection = null) {
  const fields = [];
  const params = [];
  const allowed = ['name', 'contact_person', 'phone', 'email', 'address', 'notes', 'is_active'];

  for (const key of allowed) {
    if (data[key] !== undefined) {
      fields.push(`${key} = ?`);
      params.push(key === 'is_active' ? (data[key] ? 1 : 0) : data[key]);
    }
  }
  if (fields.length === 0) return findById(id, connection);
  params.push(id);
  await query(`UPDATE suppliers SET ${fields.join(', ')} WHERE id = ?`, params, connection);
  return findById(id, connection);
}

export async function remove(id, connection = null) {
  await query('UPDATE suppliers SET is_active = 0 WHERE id = ?', [id], connection);
  return findById(id, connection);
}
