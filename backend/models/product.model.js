import { query } from '../config/db.js';

export async function findById(id, connection = null) {
  const rows = await query('SELECT * FROM products WHERE id = ?', [id], connection);
  return rows[0] || null;
}

export async function findByIdForUpdate(id, connection) {
  const rows = await query('SELECT * FROM products WHERE id = ? FOR UPDATE', [id], connection);
  return rows[0] || null;
}

export async function findBySku(sku, connection = null) {
  const rows = await query('SELECT * FROM products WHERE sku = ?', [sku], connection);
  return rows[0] || null;
}

export async function findByBarcode(barcode, connection = null) {
  const rows = await query('SELECT * FROM products WHERE barcode = ?', [barcode], connection);
  return rows[0] || null;
}

export async function findAll(
  { search, category, lowStock, isActive, sortField = 'created_at', sortOrder = 'DESC', limit = 20, offset = 0 } = {},
  connection = null
) {
  const where = [];
  const params = [];

  if (search) {
    const like = `%${search}%`;
    where.push('(name LIKE ? OR sku LIKE ? OR barcode LIKE ?)');
    params.push(like, like, like);
  }
  if (category) {
    where.push('category = ?');
    params.push(category);
  }
  if (lowStock === true || lowStock === 'true' || lowStock === '1') {
    where.push('stock_quantity <= reorder_level');
  }
  if (isActive !== undefined && isActive !== null && isActive !== '') {
    where.push('is_active = ?');
    params.push(isActive === true || isActive === '1' || isActive === 'true' ? 1 : 0);
  }

  const allowedSort = ['name', 'sku', 'category', 'selling_price', 'cost_price', 'stock_quantity', 'created_at'];
  const orderBy = allowedSort.includes(sortField) ? sortField : 'created_at';
  const dir = sortOrder === 'ASC' ? 'ASC' : 'DESC';

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(`SELECT COUNT(*) AS total FROM products ${whereClause}`, params, connection);
  const rows = await query(
    `SELECT * FROM products ${whereClause} ORDER BY ${orderBy} ${dir} LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );
  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function findLowStock(connection = null) {
  return query(
    `SELECT * FROM products
     WHERE is_active = 1 AND stock_quantity <= reorder_level
     ORDER BY stock_quantity ASC, name ASC`,
    [],
    connection
  );
}

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO products (
      sku, barcode, name, category, unit,
      cost_price, selling_price, stock_quantity, reorder_level,
      description, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      data.sku,
      data.barcode || null,
      data.name,
      data.category || 'General',
      data.unit || 'pcs',
      data.cost_price,
      data.selling_price,
      data.stock_quantity ?? 0,
      data.reorder_level ?? 5,
      data.description || null,
    ],
    connection
  );
  return findById(result.insertId, connection);
}

export async function update(id, data, connection = null) {
  const fields = [];
  const params = [];
  const allowed = [
    'sku',
    'barcode',
    'name',
    'category',
    'unit',
    'cost_price',
    'selling_price',
    'reorder_level',
    'description',
    'is_active',
  ];

  for (const key of allowed) {
    if (data[key] !== undefined) {
      fields.push(`${key} = ?`);
      params.push(key === 'is_active' ? (data[key] ? 1 : 0) : data[key]);
    }
  }
  if (fields.length === 0) return findById(id, connection);
  params.push(id);
  await query(`UPDATE products SET ${fields.join(', ')} WHERE id = ?`, params, connection);
  return findById(id, connection);
}

export async function updateStock(id, newStockQuantity, costPrice = undefined, connection = null) {
  if (costPrice !== undefined && costPrice !== null) {
    await query(
      'UPDATE products SET stock_quantity = ?, cost_price = ? WHERE id = ?',
      [newStockQuantity, costPrice, id],
      connection
    );
  } else {
    await query('UPDATE products SET stock_quantity = ? WHERE id = ?', [newStockQuantity, id], connection);
  }
  return findById(id, connection);
}

export async function deactivate(id, connection = null) {
  await query('UPDATE products SET is_active = 0 WHERE id = ?', [id], connection);
  return findById(id, connection);
}
