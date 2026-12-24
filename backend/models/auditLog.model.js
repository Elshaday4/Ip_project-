import { query } from '../config/db.js';

export async function create(data, connection = null) {
  const detailsJson = data.details ? JSON.stringify(data.details) : null;
  const result = await query(
    `INSERT INTO audit_logs (
      user_id, action, entity_type, entity_id, details, ip_address, user_agent
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      data.user_id || null,
      data.action,
      data.entity_type,
      data.entity_id || null,
      detailsJson,
      data.ip_address || null,
      data.user_agent || null,
    ],
    connection
  );
  const rows = await query('SELECT * FROM audit_logs WHERE id = ?', [result.insertId], connection);
  return rows[0] || null;
}

export async function findAll(
  { userId, action, entityType, entityId, startDate, endDate, limit = 20, offset = 0 } = {},
  connection = null
) {
  const where = [];
  const params = [];

  if (userId) {
    where.push('al.user_id = ?');
    params.push(Number(userId));
  }
  if (action) {
    where.push('al.action = ?');
    params.push(action);
  }
  if (entityType) {
    where.push('al.entity_type = ?');
    params.push(entityType);
  }
  if (entityId) {
    where.push('al.entity_id = ?');
    params.push(Number(entityId));
  }
  if (startDate) {
    where.push('DATE(al.created_at) >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('DATE(al.created_at) <= ?');
    params.push(endDate);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM audit_logs al ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT al.*, u.full_name AS user_name, u.username AS user_username, u.role AS user_role
     FROM audit_logs al
     LEFT JOIN users u ON u.id = al.user_id
     ${whereClause}
     ORDER BY al.created_at DESC, al.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );

  return { rows, total: Number(countRows[0]?.total || 0) };
}
