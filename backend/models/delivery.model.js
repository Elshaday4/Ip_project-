import { query } from '../config/db.js';

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO delivery_requests (
      delivery_code, sale_id, receipt_number, customer_name, cashier_id, status, notes
    ) VALUES (?, ?, ?, ?, ?, 'PENDING', ?)`,
    [
      data.delivery_code,
      data.sale_id,
      data.receipt_number,
      data.customer_name || 'Walk-in Customer',
      data.cashier_id,
      data.notes || null,
    ],
    connection
  );
  return findById(result.insertId, connection);
}

export async function findById(id, connection = null) {
  const rows = await query(
    `SELECT dr.*, u.full_name AS cashier_name, cu.full_name AS confirmed_by_name,
            s.created_at AS sale_created_at, s.total_amount AS sale_total_amount, s.status AS sale_status
     FROM delivery_requests dr
     JOIN users u ON u.id = dr.cashier_id
     JOIN sales s ON s.id = dr.sale_id
     LEFT JOIN users cu ON cu.id = dr.confirmed_by
     WHERE dr.id = ?`,
    [id],
    connection
  );
  if (!rows[0]) return null;
  const items = await query(
    `SELECT si.id, si.product_id, p.sku AS product_sku, si.product_name, si.quantity, si.unit_price, si.subtotal
     FROM sale_items si
     LEFT JOIN products p ON p.id = si.product_id
     WHERE si.sale_id = ?
     ORDER BY si.id ASC`,
    [rows[0].sale_id],
    connection
  );
  return { ...rows[0], items };
}

export async function findByIdForUpdate(id, connection) {
  const rows = await query('SELECT * FROM delivery_requests WHERE id = ? FOR UPDATE', [id], connection);
  return rows[0] || null;
}

export async function findBySaleId(saleId, connection = null) {
  const rows = await query('SELECT * FROM delivery_requests WHERE sale_id = ?', [saleId], connection);
  return rows[0] || null;
}

export async function findAll({ status, cashierId, search, limit = 20, offset = 0 } = {}, connection = null) {
  const where = [];
  const params = [];

  if (status) {
    where.push('dr.status = ?');
    params.push(status);
  }
  if (cashierId) {
    where.push('dr.cashier_id = ?');
    params.push(Number(cashierId));
  }
  if (search) {
    const like = `%${search}%`;
    where.push('(dr.customer_name LIKE ? OR dr.receipt_number LIKE ? OR dr.delivery_code LIKE ?)');
    params.push(like, like, like);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM delivery_requests dr ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT dr.*, u.full_name AS cashier_name, cu.full_name AS confirmed_by_name,
            s.created_at AS sale_created_at, s.total_amount AS sale_total_amount, s.status AS sale_status
     FROM delivery_requests dr
     JOIN users u ON u.id = dr.cashier_id
     JOIN sales s ON s.id = dr.sale_id
     LEFT JOIN users cu ON cu.id = dr.confirmed_by
     ${whereClause}
     ORDER BY dr.created_at DESC, dr.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );

  // Attach items for each delivery request
  for (const row of rows) {
    row.items = await query(
      `SELECT si.id, si.product_id, p.sku AS product_sku, si.product_name, si.quantity, si.unit_price, si.subtotal
       FROM sale_items si
       LEFT JOIN products p ON p.id = si.product_id
       WHERE si.sale_id = ?
       ORDER BY si.id ASC`,
      [row.sale_id],
      connection
    );
  }

  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function updateStatus(id, { status, confirmedBy = null, notes = undefined }, connection = null) {
  if (status === 'DELIVERED') {
    await query(
      `UPDATE delivery_requests
       SET status = 'DELIVERED', confirmed_by = ?, confirmed_at = NOW(), notes = COALESCE(?, notes)
       WHERE id = ?`,
      [confirmedBy, notes !== undefined ? notes : null, id],
      connection
    );
  } else if (notes !== undefined) {
    await query('UPDATE delivery_requests SET status = ?, notes = ? WHERE id = ?', [status, notes, id], connection);
  } else {
    await query('UPDATE delivery_requests SET status = ? WHERE id = ?', [status, id], connection);
  }
  return findById(id, connection);
}

export async function cancelBySaleId(saleId, connection = null) {
  await query(
    `UPDATE delivery_requests SET status = 'CANCELLED' WHERE sale_id = ? AND status <> 'DELIVERED'`,
    [saleId],
    connection
  );
}
