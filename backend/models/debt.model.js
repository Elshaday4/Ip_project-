import { query } from '../config/db.js';

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO debts (
      borrow_id, customer_id, sale_id, payment_allocation_id,
      customer_borrow_id_id, issued_borrow_code,
      principal_amount, amount_paid, outstanding_balance,
      status, due_date, notes, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 'OPEN', ?, ?, ?)`,
    [
      data.borrow_id,
      data.customer_id,
      data.sale_id || null,
      data.payment_allocation_id || null,
      data.customer_borrow_id_id || null,
      data.issued_borrow_code || null,
      data.principal_amount,
      data.principal_amount,
      data.due_date || null,
      data.notes || null,
      data.created_by,
    ],
    connection
  );
  return findById(result.insertId, connection);
}

export async function findById(id, connection = null) {
  const rows = await query(
    `SELECT d.*, c.full_name AS customer_name, c.phone AS customer_phone,
            s.receipt_number, u.full_name AS created_by_name
     FROM debts d
     JOIN customers c ON c.id = d.customer_id
     LEFT JOIN sales s ON s.id = d.sale_id
     JOIN users u ON u.id = d.created_by
     WHERE d.id = ?`,
    [id],
    connection
  );
  if (!rows[0]) return null;
  const repayments = await query(
    `SELECT dr.*, u.full_name AS received_by_name
     FROM debt_repayments dr
     JOIN users u ON u.id = dr.received_by
     WHERE dr.debt_id = ?
     ORDER BY dr.created_at DESC, dr.id DESC`,
    [id],
    connection
  );
  return { ...rows[0], repayments };
}

export async function findByBorrowId(borrowId, connection = null) {
  const rows = await query('SELECT id FROM debts WHERE borrow_id = ?', [borrowId], connection);
  if (!rows[0]) return null;
  return findById(rows[0].id, connection);
}

export async function findByIdForUpdate(id, connection) {
  const rows = await query('SELECT * FROM debts WHERE id = ? FOR UPDATE', [id], connection);
  return rows[0] || null;
}

export async function findBySaleId(saleId, connection = null) {
  return query('SELECT * FROM debts WHERE sale_id = ?', [saleId], connection);
}

export async function findAll(
  { customerId, status, borrowId, overdue, startDate, endDate, limit = 20, offset = 0 } = {},
  connection = null
) {
  const where = [];
  const params = [];

  if (customerId) {
    where.push('d.customer_id = ?');
    params.push(Number(customerId));
  }
  if (status) {
    where.push('d.status = ?');
    params.push(status);
  }
  if (borrowId) {
    where.push('d.borrow_id LIKE ?');
    params.push(`%${borrowId}%`);
  }
  if (overdue === true || overdue === 'true' || overdue === '1') {
    where.push("d.status IN ('OPEN', 'PARTIAL') AND d.due_date IS NOT NULL AND d.due_date < CURDATE()");
  }
  if (startDate) {
    where.push('DATE(d.created_at) >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('DATE(d.created_at) <= ?');
    params.push(endDate);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(`SELECT COUNT(*) AS total FROM debts d ${whereClause}`, params, connection);
  const rows = await query(
    `SELECT d.*,
            COALESCE(
              (SELECT cp.buyer_name FROM credit_purchases cp WHERE cp.debt_id = d.id OR (d.sale_id IS NOT NULL AND cp.sale_id = d.sale_id) ORDER BY cp.id ASC LIMIT 1),
              c.full_name
            ) AS customer_name,
            c.phone AS customer_phone,
            s.receipt_number, u.full_name AS created_by_name
     FROM debts d
     JOIN customers c ON c.id = d.customer_id
     LEFT JOIN sales s ON s.id = d.sale_id
     JOIN users u ON u.id = d.created_by
     ${whereClause}
     ORDER BY d.created_at DESC, d.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );
  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function createRepayment(data, connection = null) {
  const result = await query(
    `INSERT INTO debt_repayments (
      debt_id, customer_id, amount, method, reference_code, notes, received_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      data.debt_id,
      data.customer_id,
      data.amount,
      data.method,
      data.reference_code || null,
      data.notes || null,
      data.received_by,
    ],
    connection
  );
  const rows = await query('SELECT * FROM debt_repayments WHERE id = ?', [result.insertId], connection);
  return rows[0] || null;
}

export async function updateBalance(id, { amountPaid, outstandingBalance, status }, connection = null) {
  await query(
    'UPDATE debts SET amount_paid = ?, outstanding_balance = ?, status = ? WHERE id = ?',
    [amountPaid, outstandingBalance, status, id],
    connection
  );
  return findById(id, connection);
}

export async function markCancelled(id, connection = null) {
  await query(
    "UPDATE debts SET status = 'CANCELLED', outstanding_balance = 0 WHERE id = ?",
    [id],
    connection
  );
  return findById(id, connection);
}
