import { query } from '../config/db.js';

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO product_requests (
      product_name, category, requested_quantity, unit, notes, status, requested_by
    ) VALUES (?, ?, ?, ?, ?, 'PENDING', ?)`,
    [
      data.product_name,
      data.category || null,
      data.requested_quantity ?? 1,
      data.unit || 'pcs',
      data.notes || null,
      data.requested_by,
    ],
    connection
  );
  return findById(result.insertId, connection);
}

export async function findById(id, connection = null) {
  const rows = await query(
    `SELECT pr.*, u.full_name AS requested_by_name, h.full_name AS handled_by_name
     FROM product_requests pr
     JOIN users u ON u.id = pr.requested_by
     LEFT JOIN users h ON h.id = pr.handled_by
     WHERE pr.id = ?`,
    [id],
    connection
  );
  return rows[0] || null;
}

export async function findAll({ status, requestedBy, limit = 20, offset = 0 } = {}, connection = null) {
  const where = [];
  const params = [];

  if (status) {
    where.push('pr.status = ?');
    params.push(status);
  }
  if (requestedBy) {
    where.push('pr.requested_by = ?');
    params.push(Number(requestedBy));
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM product_requests pr ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT pr.*, u.full_name AS requested_by_name, h.full_name AS handled_by_name
     FROM product_requests pr
     JOIN users u ON u.id = pr.requested_by
     LEFT JOIN users h ON h.id = pr.handled_by
     ${whereClause}
     ORDER BY pr.created_at DESC, pr.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );
  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function updateStatus(id, { status, handledBy, handlerNotes }, connection = null) {
  await query(
    `UPDATE product_requests
     SET status = ?, handled_by = ?, handler_notes = ?, handled_at = NOW()
     WHERE id = ?`,
    [status, handledBy, handlerNotes || null, id],
    connection
  );
  return findById(id, connection);
}
