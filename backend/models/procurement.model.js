import { query } from '../config/db.js';

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO procurement_requests (
      request_code, product_id, is_new_product, product_name, category, unit,
      selling_price, reorder_level, description, supplier_id, quantity,
      purchase_cost, transport_expense, loading_expense, other_expense,
      total_acquisition_cost, purchase_date, status, requested_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
    [
      data.request_code,
      data.product_id || null,
      data.is_new_product ? 1 : 0,
      data.product_name,
      data.category || 'General',
      data.unit || 'pcs',
      data.selling_price ?? 0,
      data.reorder_level ?? 5,
      data.description || null,
      data.supplier_id || null,
      data.quantity,
      data.purchase_cost,
      data.transport_expense ?? 0,
      data.loading_expense ?? 0,
      data.other_expense ?? 0,
      data.total_acquisition_cost,
      data.purchase_date,
      data.requested_by,
    ],
    connection
  );
  return findById(result.insertId, connection);
}

export async function findById(id, connection = null) {
  const rows = await query(
    `SELECT pr.*, p.sku AS product_sku, p.stock_quantity AS current_stock,
            s.name AS supplier_name, u.full_name AS requested_by_name,
            cu.full_name AS confirmed_by_name, mu.full_name AS mismatch_reported_by_name
     FROM procurement_requests pr
     LEFT JOIN products p ON p.id = pr.product_id
     LEFT JOIN suppliers s ON s.id = pr.supplier_id
     JOIN users u ON u.id = pr.requested_by
     LEFT JOIN users cu ON cu.id = pr.confirmed_by
     LEFT JOIN users mu ON mu.id = pr.mismatch_reported_by
     WHERE pr.id = ?`,
    [id],
    connection
  );
  return rows[0] || null;
}

export async function findByIdForUpdate(id, connection) {
  const rows = await query('SELECT * FROM procurement_requests WHERE id = ? FOR UPDATE', [id], connection);
  return rows[0] || null;
}

export async function findAll({ status, supplierId, startDate, endDate, limit = 20, offset = 0 } = {}, connection = null) {
  const where = [];
  const params = [];

  if (status) {
    where.push('pr.status = ?');
    params.push(status);
  }
  if (supplierId) {
    where.push('pr.supplier_id = ?');
    params.push(Number(supplierId));
  }
  if (startDate) {
    where.push('pr.purchase_date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('pr.purchase_date <= ?');
    params.push(endDate);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM procurement_requests pr ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT pr.*, p.sku AS product_sku, s.name AS supplier_name,
            u.full_name AS requested_by_name, cu.full_name AS confirmed_by_name,
            mu.full_name AS mismatch_reported_by_name
     FROM procurement_requests pr
     LEFT JOIN products p ON p.id = pr.product_id
     LEFT JOIN suppliers s ON s.id = pr.supplier_id
     JOIN users u ON u.id = pr.requested_by
     LEFT JOIN users cu ON cu.id = pr.confirmed_by
     LEFT JOIN users mu ON mu.id = pr.mismatch_reported_by
     ${whereClause}
     ORDER BY pr.created_at DESC, pr.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );
  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function updateDetails(id, data, connection = null) {
  const fields = [];
  const params = [];
  const allowed = [
    'product_name',
    'category',
    'unit',
    'selling_price',
    'reorder_level',
    'description',
    'supplier_id',
    'quantity',
    'purchase_cost',
    'transport_expense',
    'loading_expense',
    'other_expense',
    'total_acquisition_cost',
    'purchase_date',
    'status',
    'mismatch_reason',
  ];

  for (const key of allowed) {
    if (data[key] !== undefined) {
      fields.push(`${key} = ?`);
      params.push(data[key]);
    }
  }
  if (fields.length === 0) return findById(id, connection);
  params.push(id);
  await query(`UPDATE procurement_requests SET ${fields.join(', ')} WHERE id = ?`, params, connection);
  return findById(id, connection);
}

export async function markMismatch(id, { reason, reportedBy }, connection = null) {
  await query(
    `UPDATE procurement_requests
     SET status = 'MISMATCH',
         mismatch_reason = ?,
         mismatch_reported_by = ?,
         mismatch_reported_at = NOW()
     WHERE id = ?`,
    [reason, reportedBy, id],
    connection
  );
  return findById(id, connection);
}

export async function markConfirmed(id, { productId, confirmedBy, inventoryMovementId }, connection = null) {
  await query(
    `UPDATE procurement_requests
     SET status = 'CONFIRMED',
         product_id = ?,
         confirmed_by = ?,
         confirmed_at = NOW(),
         inventory_movement_id = ?
     WHERE id = ?`,
    [productId, confirmedBy, inventoryMovementId, id],
    connection
  );
  return findById(id, connection);
}
