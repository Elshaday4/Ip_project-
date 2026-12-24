import { query } from '../config/db.js';

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO daily_closings (
      closing_code, user_id, role, closing_date, summary_json, report_filename, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, 'SUBMITTED', ?)`,
    [
      data.closing_code,
      data.user_id,
      data.role,
      data.closing_date,
      JSON.stringify(data.summary),
      data.report_filename,
      data.notes || null,
    ],
    connection
  );
  return findById(result.insertId, connection);
}

function hydrate(row) {
  if (!row) return null;
  let summary = null;
  try {
    summary = typeof row.summary_json === 'string' ? JSON.parse(row.summary_json) : row.summary_json;
  } catch {
    summary = null;
  }
  const { summary_json: _raw, ...rest } = row;
  return { ...rest, summary };
}

export async function findById(id, connection = null) {
  const rows = await query(
    `SELECT dc.*, u.full_name AS user_name, u.username AS user_username
     FROM daily_closings dc
     JOIN users u ON u.id = dc.user_id
     WHERE dc.id = ?`,
    [id],
    connection
  );
  return hydrate(rows[0] || null);
}

export async function findByUserAndDate(userId, closingDate, connection = null) {
  const rows = await query(
    'SELECT id FROM daily_closings WHERE user_id = ? AND closing_date = ? LIMIT 1',
    [userId, closingDate],
    connection
  );
  if (!rows[0]) return null;
  return findById(rows[0].id, connection);
}

export async function findAll({ userId, role, startDate, endDate, limit = 20, offset = 0 } = {}, connection = null) {
  const where = [];
  const params = [];

  if (userId) {
    where.push('dc.user_id = ?');
    params.push(Number(userId));
  }
  if (role) {
    where.push('dc.role = ?');
    params.push(role);
  }
  if (startDate) {
    where.push('dc.closing_date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('dc.closing_date <= ?');
    params.push(endDate);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM daily_closings dc ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT dc.*, u.full_name AS user_name, u.username AS user_username
     FROM daily_closings dc
     JOIN users u ON u.id = dc.user_id
     ${whereClause}
     ORDER BY dc.closing_date DESC, dc.submitted_at DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );
  return { rows: rows.map(hydrate), total: Number(countRows[0]?.total || 0) };
}
