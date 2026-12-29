import { query } from '../config/db.js';

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO borrow_ids (borrow_id, customer_id, status, credit_limit, issued_by, notes, eligibility_reason)
     VALUES (?, ?, 'ACTIVE', ?, ?, ?, ?)`,
    [
      data.borrow_id,
      data.customer_id,
      data.credit_limit ?? 5000,
      data.issued_by,
      data.notes || null,
      data.eligibility_reason || null,
    ],
    connection
  );
  return findById(result.insertId, connection);
}

export async function findById(id, connection = null) {
  const rows = await query(
    `SELECT b.*, c.full_name AS customer_name, c.phone AS customer_phone,
            u.full_name AS issued_by_name,
            COALESCE((SELECT SUM(d.outstanding_balance) FROM debts d WHERE d.customer_id = b.customer_id AND d.status IN ('OPEN', 'PARTIAL')), 0) AS outstanding_debt
     FROM borrow_ids b
     JOIN customers c ON c.id = b.customer_id
     JOIN users u ON u.id = b.issued_by
     WHERE b.id = ?`,
    [id],
    connection
  );
  return rows[0] || null;
}

export async function findByCode(borrowCode, connection = null) {
  const rows = await query(
    `SELECT b.*, c.full_name AS customer_name, c.phone AS customer_phone, c.is_active AS customer_is_active,
            u.full_name AS issued_by_name,
            COALESCE((SELECT SUM(d.outstanding_balance) FROM debts d WHERE d.customer_id = b.customer_id AND d.status IN ('OPEN', 'PARTIAL')), 0) AS outstanding_debt
     FROM borrow_ids b
     JOIN customers c ON c.id = b.customer_id
     JOIN users u ON u.id = b.issued_by
     WHERE b.borrow_id = ?
     LIMIT 1`,
    [borrowCode],
    connection
  );
  return rows[0] || null;
}

export async function findAll({ search, customerId, status, limit = 20, offset = 0 } = {}, connection = null) {
  const where = [];
  const params = [];

  if (search) {
    const like = `%${search}%`;
    where.push('(b.borrow_id LIKE ? OR c.full_name LIKE ? OR c.phone LIKE ?)');
    params.push(like, like, like);
  }
  if (customerId) {
    where.push('b.customer_id = ?');
    params.push(Number(customerId));
  }
  if (status) {
    where.push('b.status = ?');
    params.push(status);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM borrow_ids b JOIN customers c ON c.id = b.customer_id ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT b.*, c.full_name AS customer_name, c.phone AS customer_phone,
            u.full_name AS issued_by_name,
            COALESCE((SELECT SUM(d.outstanding_balance) FROM debts d WHERE d.customer_id = b.customer_id AND d.status IN ('OPEN', 'PARTIAL')), 0) AS outstanding_debt
     FROM borrow_ids b
     JOIN customers c ON c.id = b.customer_id
     JOIN users u ON u.id = b.issued_by
     ${whereClause}
     ORDER BY b.issued_at DESC, b.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );
  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function updateStatus(id, status, notes = undefined, creditLimit = undefined, connection = null) {
  const fields = ['status = ?'];
  const params = [status];
  if (notes !== undefined) {
    fields.push('notes = ?');
    params.push(notes);
  }
  if (creditLimit !== undefined) {
    fields.push('credit_limit = ?');
    params.push(creditLimit);
  }
  params.push(id);
  await query(`UPDATE borrow_ids SET ${fields.join(', ')} WHERE id = ?`, params, connection);
  return findById(id, connection);
}
