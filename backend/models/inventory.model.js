import { query } from '../config/db.js';

export async function createMovement(data, connection = null) {
  const movementDate = data.movement_date || new Date().toISOString().slice(0, 10);
  const result = await query(
    `INSERT INTO inventory_movements (
      product_id, variant_id, variant_label, movement_type, quantity, quantity_before, quantity_after,
      unit_cost, transport_expense, loading_expense, other_expense, total_acquisition_cost,
      supplier_id, reason, damage_or_expiry_details, movement_date,
      reference_type, reference_id, performed_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.product_id,
      data.variant_id || null,
      data.variant_label || null,
      data.movement_type,
      data.quantity,
      data.quantity_before,
      data.quantity_after,
      data.unit_cost !== undefined ? data.unit_cost : null,
      data.transport_expense ?? 0,
      data.loading_expense ?? 0,
      data.other_expense ?? 0,
      data.total_acquisition_cost ?? 0,
      data.supplier_id || null,
      data.reason || null,
      data.damage_or_expiry_details || null,
      movementDate,
      data.reference_type || null,
      data.reference_id || null,
      data.performed_by,
    ],
    connection
  );
  const rows = await query('SELECT * FROM inventory_movements WHERE id = ?', [result.insertId], connection);
  return rows[0] || null;
}

export async function findMovements(
  { productId, variantId, supplierId, movementType, startDate, endDate, limit = 20, offset = 0 } = {},
  connection = null
) {
  const where = [];
  const params = [];

  if (productId) {
    where.push('im.product_id = ?');
    params.push(Number(productId));
  }
  if (variantId) {
    where.push('im.variant_id = ?');
    params.push(Number(variantId));
  }
  if (supplierId) {
    where.push('im.supplier_id = ?');
    params.push(Number(supplierId));
  }
  if (movementType) {
    where.push('im.movement_type = ?');
    params.push(movementType);
  }
  if (startDate) {
    where.push('im.movement_date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('im.movement_date <= ?');
    params.push(endDate);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM inventory_movements im ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT im.*, p.name AS product_name, p.sku AS product_sku,
            s.name AS supplier_name, u.full_name AS performed_by_name
     FROM inventory_movements im
     JOIN products p ON p.id = im.product_id
     LEFT JOIN suppliers s ON s.id = im.supplier_id
     JOIN users u ON u.id = im.performed_by
     ${whereClause}
     ORDER BY im.created_at DESC, im.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );
  return { rows, total: Number(countRows[0]?.total || 0) };
}
