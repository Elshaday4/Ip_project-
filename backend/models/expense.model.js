import { query } from '../config/db.js';

export async function findById(id, connection = null) {
  const rows = await query(
    `SELECT e.*, u.full_name AS recorded_by_name
     FROM expenses e
     JOIN users u ON u.id = e.recorded_by
     WHERE e.id = ?`,
    [id],
    connection
  );
  return rows[0] || null;
}

export async function findAll(
  { category, paymentMethod, search, startDate, endDate, limit = 20, offset = 0 } = {},
  connection = null
) {
  const where = [];
  const params = [];

  if (category) {
    where.push('e.category = ?');
    params.push(category);
  }
  if (paymentMethod) {
    where.push('e.payment_method = ?');
    params.push(paymentMethod);
  }
  if (search) {
    where.push('(e.title LIKE ? OR e.notes LIKE ? OR e.reference_code LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  if (startDate) {
    where.push('e.expense_date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('e.expense_date <= ?');
    params.push(endDate);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM expenses e ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT e.*, u.full_name AS recorded_by_name
     FROM expenses e
     JOIN users u ON u.id = e.recorded_by
     ${whereClause}
     ORDER BY e.expense_date DESC, e.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );

  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function create(data, connection = null) {
  const expenseDate = data.expense_date || new Date().toISOString().slice(0, 10);
  const result = await query(
    `INSERT INTO expenses (
      category, title, amount, payment_method, expense_date, reference_code, notes, recorded_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.category,
      data.title,
      data.amount,
      data.payment_method || 'cash',
      expenseDate,
      data.reference_code || null,
      data.notes || null,
      data.recorded_by,
    ],
    connection
  );
  return findById(result.insertId, connection);
}

export async function update(id, data, connection = null) {
  const fields = [];
  const params = [];
  const allowed = ['category', 'title', 'amount', 'payment_method', 'expense_date', 'reference_code', 'notes'];

  for (const key of allowed) {
    if (data[key] !== undefined) {
      fields.push(`${key} = ?`);
      params.push(data[key]);
    }
  }
  if (fields.length === 0) return findById(id, connection);
  params.push(id);
  await query(`UPDATE expenses SET ${fields.join(', ')} WHERE id = ?`, params, connection);
  return findById(id, connection);
}

export async function remove(id, connection = null) {
  const result = await query('DELETE FROM expenses WHERE id = ?', [id], connection);
  return result.affectedRows > 0;
}
