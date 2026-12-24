import { query } from '../config/db.js';

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO notifications (
      user_id, target_role, type, title, message, reference_type, reference_id, is_read
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      data.user_id || null,
      data.target_role || null,
      data.type || 'system',
      data.title,
      data.message,
      data.reference_type || null,
      data.reference_id || null,
    ],
    connection
  );
  const rows = await query('SELECT * FROM notifications WHERE id = ?', [result.insertId], connection);
  return rows[0] || null;
}

export async function findById(id, connection = null) {
  const rows = await query('SELECT * FROM notifications WHERE id = ?', [id], connection);
  return rows[0] || null;
}

export async function findForUser(
  user,
  { isRead, type, limit = 20, offset = 0 } = {},
  connection = null
) {
  const where = ["(user_id = ? OR target_role = ? OR target_role = 'all')"];
  const params = [user.id, user.role];

  if (isRead !== undefined && isRead !== null && isRead !== '') {
    where.push('is_read = ?');
    params.push(isRead === true || isRead === '1' || isRead === 'true' ? 1 : 0);
  }
  if (type) {
    where.push('type = ?');
    params.push(type);
  }

  const whereClause = `WHERE ${where.join(' AND ')}`;
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM notifications ${whereClause}`,
    params,
    connection
  );
  const unreadRows = await query(
    `SELECT COUNT(*) AS unread_count FROM notifications WHERE (user_id = ? OR target_role = ? OR target_role = 'all') AND is_read = 0`,
    [user.id, user.role],
    connection
  );
  const rows = await query(
    `SELECT * FROM notifications ${whereClause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );

  return {
    rows,
    total: Number(countRows[0]?.total || 0),
    unreadCount: Number(unreadRows[0]?.unread_count || 0),
  };
}

export async function markAsRead(id, connection = null) {
  await query(
    'UPDATE notifications SET is_read = 1, read_at = NOW() WHERE id = ?',
    [id],
    connection
  );
  return findById(id, connection);
}

export async function markAllAsRead(user, connection = null) {
  const result = await query(
    `UPDATE notifications
     SET is_read = 1, read_at = NOW()
     WHERE is_read = 0 AND (user_id = ? OR target_role = ? OR target_role = 'all')`,
    [user.id, user.role],
    connection
  );
  return result.affectedRows || 0;
}
