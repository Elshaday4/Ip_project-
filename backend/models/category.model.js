import { query } from '../config/db.js';

export async function findById(id, connection = null) {
  const rows = await query('SELECT * FROM categories WHERE id = ?', [id], connection);
  return rows[0] || null;
}

export async function findByName(name, connection = null) {
  const rows = await query('SELECT * FROM categories WHERE name = ?', [name], connection);
  return rows[0] || null;
}

export async function findAll({ search, limit = 100, offset = 0 } = {}, connection = null) {
  const where = [];
  const params = [];

  if (search) {
    where.push('(c.name LIKE ? OR c.description LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM categories c ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT c.*, COUNT(p.id) AS product_count
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.id AND p.is_active = 1
     ${whereClause}
     GROUP BY c.id
     ORDER BY c.name ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );

  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function create(data, connection = null) {
  const result = await query(
    'INSERT INTO categories (name, description) VALUES (?, ?)',
    [data.name, data.description || null],
    connection
  );
  return findById(result.insertId, connection);
}

export async function update(id, data, connection = null) {
  const fields = [];
  const params = [];
  if (data.name !== undefined) {
    fields.push('name = ?');
    params.push(data.name);
  }
  if (data.description !== undefined) {
    fields.push('description = ?');
    params.push(data.description);
  }
  if (fields.length === 0) return findById(id, connection);
  params.push(id);
  await query(`UPDATE categories SET ${fields.join(', ')} WHERE id = ?`, params, connection);
  return findById(id, connection);
}

export async function remove(id, connection = null) {
  const result = await query('DELETE FROM categories WHERE id = ?', [id], connection);
  return result.affectedRows > 0;
}
