import { query } from '../config/db.js';

export async function createSale(data, connection = null) {
  const result = await query(
    `INSERT INTO sales (
      receipt_number, cashier_id, customer_name, subtotal, total_amount, payment_mode, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, 'COMPLETED', ?)`,
    [
      data.receipt_number,
      data.cashier_id,
      data.customer_name || null,
      data.subtotal,
      data.total_amount,
      data.payment_mode,
      data.notes || null,
    ],
    connection
  );
  return result.insertId;
}

export async function createSaleItem(data, connection = null) {
  const result = await query(
    `INSERT INTO sale_items (
      sale_id, product_id, variant_id, product_name, variant_label, unit_price, unit_cost, quantity, subtotal
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.sale_id,
      data.product_id,
      data.variant_id || null,
      data.product_name,
      data.variant_label || null,
      data.unit_price,
      data.unit_cost,
      data.quantity,
      data.subtotal,
    ],
    connection
  );
  return result.insertId;
}

export async function findItemsBySaleId(saleId, connection = null) {
  return query('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id ASC', [saleId], connection);
}

export async function findById(id, connection = null) {
  const rows = await query(
    `SELECT s.*, u.full_name AS cashier_name, cu.full_name AS cancelled_by_name
     FROM sales s
     JOIN users u ON u.id = s.cashier_id
     LEFT JOIN users cu ON cu.id = s.cancelled_by
     WHERE s.id = ?`,
    [id],
    connection
  );
  if (!rows[0]) return null;
  const items = await findItemsBySaleId(id, connection);
  const paymentRows = await query('SELECT * FROM payments WHERE sale_id = ?', [id], connection);
  const allocations = await query(
    `SELECT pa.*, c.full_name AS customer_name
     FROM payment_allocations pa
     LEFT JOIN customers c ON c.id = pa.customer_id
     WHERE pa.sale_id = ?
     ORDER BY pa.id ASC`,
    [id],
    connection
  );
  const debts = await query(
    `SELECT d.*, c.full_name AS customer_name
     FROM debts d
     JOIN customers c ON c.id = d.customer_id
     WHERE d.sale_id = ?
     ORDER BY d.id ASC`,
    [id],
    connection
  );

  return {
    ...rows[0],
    items,
    payment: paymentRows[0] ? { ...paymentRows[0], allocations } : null,
    debts,
  };
}

export async function findByIdForUpdate(id, connection) {
  const rows = await query('SELECT * FROM sales WHERE id = ? FOR UPDATE', [id], connection);
  return rows[0] || null;
}

export async function findByReceiptNumber(receiptNumber, connection = null) {
  const rows = await query('SELECT id FROM sales WHERE receipt_number = ?', [receiptNumber], connection);
  if (!rows[0]) return null;
  return findById(rows[0].id, connection);
}

export async function findAll(
  { search, cashierId, paymentMode, status, startDate, endDate, limit = 20, offset = 0 } = {},
  connection = null
) {
  const where = [];
  const params = [];

  if (search) {
    where.push('s.receipt_number LIKE ?');
    params.push(`%${search}%`);
  }
  if (cashierId) {
    where.push('s.cashier_id = ?');
    params.push(Number(cashierId));
  }
  if (paymentMode) {
    where.push('s.payment_mode = ?');
    params.push(paymentMode);
  }
  if (status) {
    where.push('s.status = ?');
    params.push(status);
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
  const countRows = await query(`SELECT COUNT(*) AS total FROM sales s ${whereClause}`, params, connection);
  const rows = await query(
    `SELECT s.*, u.full_name AS cashier_name,
            COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.sale_id = s.id AND pa.method = 'CASH' AND pa.status = 'COMPLETED'), 0) AS cash_amount,
            COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.sale_id = s.id AND pa.method = 'BANK' AND pa.status = 'COMPLETED'), 0) AS bank_amount,
            COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.sale_id = s.id AND pa.method = 'BORROW' AND pa.status = 'COMPLETED'), 0) AS borrow_amount
     FROM sales s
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
     SET status = 'CANCELLED',
         cancelled_by = ?,
         cancelled_at = NOW(),
         cancellation_reason = ?
     WHERE id = ?`,
    [cancelledBy, reason, id],
    connection
  );
  return findById(id, connection);
}

/**
 * Returns separate per-product records for Sales History (Feature #7)
 * while preserving the parent transaction ID (`receipt_number`, `sale_id`)
 * and without duplicating `sale_total` in report sums.
 */
export async function findLineItemsHistory(
  { search, cashierId, paymentMode, status, startDate, endDate, limit = 50, offset = 0 } = {},
  connection = null
) {
  const where = [];
  const params = [];

  if (search) {
    const like = `%${search}%`;
    where.push('(s.receipt_number LIKE ? OR si.product_name LIKE ? OR p.sku LIKE ? OR s.customer_name LIKE ?)');
    params.push(like, like, like, like);
  }
  if (cashierId) {
    where.push('s.cashier_id = ?');
    params.push(Number(cashierId));
  }
  if (paymentMode) {
    where.push('s.payment_mode = ?');
    params.push(paymentMode);
  }
  if (status) {
    where.push('s.status = ?');
    params.push(status);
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
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     LEFT JOIN products p ON p.id = si.product_id
     ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT si.id AS item_id, si.sale_id, s.receipt_number, s.created_at AS sale_date,
            s.customer_name, s.cashier_id, u.full_name AS cashier_name,
            s.payment_mode, s.status AS sale_status, s.total_amount AS transaction_total,
            dr.status AS delivery_status,
            si.product_id, si.variant_id, si.variant_label, p.sku AS product_sku, si.product_name,
            si.quantity, si.unit_price, si.subtotal
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     JOIN users u ON u.id = s.cashier_id
     LEFT JOIN products p ON p.id = si.product_id
     LEFT JOIN delivery_requests dr ON dr.sale_id = s.id
     ${whereClause}
     ORDER BY s.created_at DESC, s.id DESC, si.id ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );

  return { rows, total: Number(countRows[0]?.total || 0) };
}
