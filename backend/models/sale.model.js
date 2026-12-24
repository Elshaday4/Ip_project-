import { query } from '../config/db.js';

export async function createSale(data, connection = null) {
  const result = await query(
    `INSERT INTO sales (
      receipt_number, customer_id, cashier_id, subtotal, discount_amount,
      tax_amount, total_amount, amount_paid, debt_amount, change_amount,
      payment_status, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?)`,
    [
      data.receipt_number,
      data.customer_id || null,
      data.cashier_id,
      data.subtotal,
      data.discount_amount,
      data.tax_amount,
      data.total_amount,
      data.amount_paid,
      data.debt_amount,
      data.change_amount,
      data.payment_status,
      data.notes || null,
    ],
    connection
  );
  return result.insertId;
}

export async function createSaleItem(data, connection = null) {
  const result = await query(
    `INSERT INTO sale_items (
      sale_id, product_id, product_name, unit_price, unit_cost,
      quantity, discount_amount, line_total
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.sale_id,
      data.product_id,
      data.product_name,
      data.unit_price,
      data.unit_cost,
      data.quantity,
      data.discount_amount,
      data.line_total,
    ],
    connection
  );
  return result.insertId;
}

export async function createSalePayment(data, connection = null) {
  const result = await query(
    `INSERT INTO sale_payments (
      sale_id, payment_method, amount, reference_code, received_by
    ) VALUES (?, ?, ?, ?, ?)`,
    [
      data.sale_id,
      data.payment_method,
      data.amount,
      data.reference_code || null,
      data.received_by,
    ],
    connection
  );
  return result.insertId;
}

export async function findById(id, connection = null) {
  const rows = await query(
    `SELECT s.*, c.full_name AS customer_name, c.phone AS customer_phone,
            u.full_name AS cashier_name, cu.full_name AS cancelled_by_name
     FROM sales s
     LEFT JOIN customers c ON c.id = s.customer_id
     JOIN users u ON u.id = s.cashier_id
     LEFT JOIN users cu ON cu.id = s.cancelled_by
     WHERE s.id = ?`,
    [id],
    connection
  );
  if (!rows[0]) return null;
  const items = await query('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id ASC', [id], connection);
  const payments = await query('SELECT * FROM sale_payments WHERE sale_id = ? ORDER BY id ASC', [id], connection);
  return { ...rows[0], items, payments };
}

export async function findByIdForUpdate(id, connection) {
  const rows = await query('SELECT * FROM sales WHERE id = ? FOR UPDATE', [id], connection);
  return rows[0] || null;
}

export async function findItemsBySaleId(saleId, connection = null) {
  return query('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id ASC', [saleId], connection);
}

export async function findByReceiptNumber(receiptNumber, connection = null) {
  const rows = await query('SELECT id FROM sales WHERE receipt_number = ?', [receiptNumber], connection);
  if (!rows[0]) return null;
  return findById(rows[0].id, connection);
}

export async function findAll(
  { search, customerId, cashierId, status, paymentStatus, startDate, endDate, limit = 20, offset = 0 } = {},
  connection = null
) {
  const where = [];
  const params = [];

  if (search) {
    where.push('(s.receipt_number LIKE ? OR c.full_name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (customerId) {
    where.push('s.customer_id = ?');
    params.push(Number(customerId));
  }
  if (cashierId) {
    where.push('s.cashier_id = ?');
    params.push(Number(cashierId));
  }
  if (status) {
    where.push('s.status = ?');
    params.push(status);
  }
  if (paymentStatus) {
    where.push('s.payment_status = ?');
    params.push(paymentStatus);
  }
  if (startDate) {
    where.push('DATE(s.created_at) >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('DATE(s.created_at) <= ?');
    params.push(endDate);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total
     FROM sales s
     LEFT JOIN customers c ON c.id = s.customer_id
     ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT s.*, c.full_name AS customer_name, u.full_name AS cashier_name
     FROM sales s
     LEFT JOIN customers c ON c.id = s.customer_id
     JOIN users u ON u.id = s.cashier_id
     ${whereClause}
     ORDER BY s.created_at DESC, s.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );

  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function markCancelled(id, { cancelledBy, reason }, connection = null) {
  await query(
    `UPDATE sales
     SET status = 'cancelled',
         payment_status = 'cancelled',
         cancelled_by = ?,
         cancelled_at = NOW(),
         cancellation_reason = ?
     WHERE id = ?`,
    [cancelledBy, reason, id],
    connection
  );
  return findById(id, connection);
}
