import { query } from '../config/db.js';

export async function findAll({ status, search, limit, offset }) {
  const where = [];
  const params = [];

  if (status) {
    where.push('cp.status = ?');
    params.push(String(status).trim().toUpperCase());
  }
  if (search) {
    const like = `%${String(search).trim()}%`;
    where.push('(cp.buyer_name LIKE ? OR cp.buyer_fan LIKE ? OR cp.product_name LIKE ? OR cp.credit_code LIKE ?)');
    params.push(like, like, like, like);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM credit_purchases cp ${whereClause}`,
    params
  );
  const rows = await query(
    `SELECT cp.*, u.full_name AS recorded_by_name
     FROM credit_purchases cp
     JOIN users u ON u.id = cp.recorded_by
     ${whereClause}
     ORDER BY cp.created_at DESC, cp.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function findById(id) {
  const rows = await query(
    `SELECT cp.*, u.full_name AS recorded_by_name
     FROM credit_purchases cp
     JOIN users u ON u.id = cp.recorded_by
     WHERE cp.id = ?`,
    [id]
  );
  return rows[0] || null;
}

export async function findByFan(cleanFan) {
  const cpRows = await query(
    `SELECT buyer_name, buyer_fan, amount_owed, status, notes, created_at
     FROM credit_purchases
     WHERE buyer_fan = ?
     ORDER BY created_at DESC, id DESC`,
    [cleanFan]
  );
  const custRows = await query(
    `SELECT full_name, phone, address
     FROM customers
     WHERE notes LIKE ?
     ORDER BY id DESC
     LIMIT 1`,
    [`%${cleanFan}%`]
  );
  return { cpRows, custRows };
}

export async function create(data) {
  const result = await query(
    `INSERT INTO credit_purchases (
      credit_code, buyer_name, buyer_fan, product_name, quantity,
      unit_price, total_amount, amount_paid, amount_owed, status, notes, recorded_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 'OPEN', ?, ?)`,
    [
      data.credit_code,
      data.buyer_name,
      data.buyer_fan,
      data.product_name,
      data.quantity,
      data.unit_price,
      data.total_amount,
      data.amount_owed,
      data.notes || null,
      data.recorded_by,
    ]
  );
  return result.insertId;
}
