import { query } from '../config/db.js';

export async function findById(id, connection = null) {
  const rows = await query(
    `SELECT p.*, c.name AS category_name, s.name AS supplier_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     LEFT JOIN suppliers s ON s.id = p.supplier_id
     WHERE p.id = ?`,
    [id],
    connection
  );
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
  { search, categoryId, supplierId, lowStock, isActive, sortField = 'created_at', sortOrder = 'DESC', limit = 20, offset = 0 } = {},
  connection = null
) {
  const where = [];
  const params = [];

  if (search) {
    const like = `%${search}%`;
    where.push('(p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)');
    params.push(like, like, like);
  }
  if (categoryId) {
    where.push('p.category_id = ?');
    params.push(Number(categoryId));
  }
  if (supplierId) {
    where.push('p.supplier_id = ?');
    params.push(Number(supplierId));
  }
  if (lowStock === true || lowStock === 'true' || lowStock === '1') {
    where.push('p.stock_quantity <= p.reorder_level');
  }
  if (isActive !== undefined && isActive !== null && isActive !== '') {
    where.push('p.is_active = ?');
    params.push(isActive === true || isActive === '1' || isActive === 'true' ? 1 : 0);
  }

  const allowedSort = ['name', 'sku', 'selling_price', 'cost_price', 'stock_quantity', 'created_at'];
  const orderBy = allowedSort.includes(sortField) ? `p.${sortField}` : 'p.created_at';
  const dir = sortOrder === 'ASC' ? 'ASC' : 'DESC';

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRows = await query(
    `SELECT COUNT(*) AS total FROM products p ${whereClause}`,
    params,
    connection
  );
  const rows = await query(
    `SELECT p.*, c.name AS category_name, s.name AS supplier_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     LEFT JOIN suppliers s ON s.id = p.supplier_id
     ${whereClause}
     ORDER BY ${orderBy} ${dir}
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    connection
  );

  return { rows, total: Number(countRows[0]?.total || 0) };
}

export async function findLowStock(connection = null) {
  return query(
    `SELECT p.*, c.name AS category_name, s.name AS supplier_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     LEFT JOIN suppliers s ON s.id = p.supplier_id
     WHERE p.is_active = 1 AND p.stock_quantity <= p.reorder_level
     ORDER BY p.stock_quantity ASC, p.name ASC`,
    [],
    connection
  );
}

export async function create(data, connection = null) {
  const result = await query(
    `INSERT INTO products (
      sku, barcode, name, category_id, supplier_id, unit,
      cost_price, selling_price, stock_quantity, reorder_level,
      description, image_url, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      data.sku,
      data.barcode || null,
      data.name,
      data.category_id || null,
      data.supplier_id || null,
      data.unit || 'pcs',
      data.cost_price,
      data.selling_price,
      data.stock_quantity ?? 0,
      data.reorder_level ?? 5,
      data.description || null,
      data.image_url || null,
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
    'category_id',
    'supplier_id',
    'unit',
    'cost_price',
    'selling_price',
    'reorder_level',
    'description',
    'image_url',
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

export async function updateStock(id, newStockQuantity, unitCost = undefined, connection = null) {
  if (unitCost !== undefined && unitCost !== null) {
    await query(
      'UPDATE products SET stock_quantity = ?, cost_price = ? WHERE id = ?',
      [newStockQuantity, unitCost, id],
      connection
    );
  } else {
    await query('UPDATE products SET stock_quantity = ? WHERE id = ?', [newStockQuantity, id], connection);
  }
  return findById(id, connection);
}

export async function remove(id, connection = null) {
  await query('UPDATE products SET is_active = 0 WHERE id = ?', [id], connection);
  return findById(id, connection);
}
