import { query } from '../config/db.js';
import { computeLowStockMetrics } from '../utils/packages.js';
import { roundMoney, roundQty } from '../utils/money.js';

function enrichVariant(row) {
  if (!row) return null;
  const stockQty = roundQty(row.stock_quantity);
  const purchasePrice = roundMoney(row.purchase_price);
  const sellingPrice = roundMoney(row.selling_price);
  const metrics = computeLowStockMetrics({
    stock_quantity: stockQty,
    starting_stock: row.starting_stock,
    sold_since_restock: row.sold_since_restock,
  });
  const sizeVal = Number(row.package_size_value || 1);
  const sizeUnit = String(row.package_size_unit || '').trim();
  const isLiter = /^(l|liter|litre|liters|litres)$/i.test(sizeUnit);
  let displayLabel = String(row.package_label || '').trim();
  if (isLiter && sizeVal > 0 && !new RegExp(`\\b${sizeVal}\\s*(l|liter|litre)\\b`, 'i').test(displayLabel)) {
    displayLabel = displayLabel ? `${displayLabel} — ${sizeVal} L` : `${row.package_type || 'Package'} — ${sizeVal} L`;
  }
  return {
    ...row,
    package_label: displayLabel,
    stock_quantity: stockQty,
    purchase_price: purchasePrice,
    selling_price: sellingPrice,
    stock_value: roundMoney(stockQty * purchasePrice),
    retail_value: roundMoney(stockQty * sellingPrice),
    package_size_value: sizeVal,
    units_per_package: Number(row.units_per_package || 1),
    is_active: Boolean(row.is_active),
    ...metrics,
  };
}

export function buildPackageLabel({ package_type, package_size_value, package_size_unit, units_per_package, package_label }) {
  if (package_label && String(package_label).trim()) return String(package_label).trim();
  const type = String(package_type || 'Unit').trim();
  const sizeVal = Number(package_size_value || 1);
  const sizeUnit = String(package_size_unit || 'units').trim();
  const upp = Number(units_per_package || 1);
  if (upp > 1 && sizeUnit.toLowerCase() !== 'units') {
    return `${type} — ${sizeVal} ${sizeUnit} (${upp} pcs)`;
  }
  return `${type} — ${sizeVal} ${sizeUnit}`;
}

export async function findById(id, connection = null) {
  const rows = await query(
    `SELECT pv.*, p.name AS product_name, p.sku AS product_sku, p.category AS category, p.is_active AS product_is_active
     FROM product_variants pv
     JOIN products p ON p.id = pv.product_id
     WHERE pv.id = ?`,
    [id],
    connection
  );
  return enrichVariant(rows[0] || null);
}

export async function findByIdForUpdate(id, connection) {
  const rows = await query(
    `SELECT pv.*, p.name AS product_name, p.sku AS product_sku, p.category AS category, p.is_active AS product_is_active
     FROM product_variants pv
     JOIN products p ON p.id = pv.product_id
     WHERE pv.id = ? FOR UPDATE`,
    [id],
    connection
  );
  return enrichVariant(rows[0] || null);
}

export async function findByBarcode(barcode, connection = null) {
  const clean = String(barcode || '').trim();
  if (!clean) return null;
  const rows = await query(
    `SELECT pv.*, p.name AS product_name, p.sku AS product_sku, p.category AS category, p.is_active AS product_is_active
     FROM product_variants pv
     JOIN products p ON p.id = pv.product_id
     WHERE pv.barcode = ?
     LIMIT 1`,
    [clean],
    connection
  );
  return enrichVariant(rows[0] || null);
}

export async function findByProductId(productId, { includeInactive = false } = {}, connection = null) {
  const where = ['pv.product_id = ?'];
  const params = [Number(productId)];
  if (!includeInactive) where.push('pv.is_active = 1');
  const rows = await query(
    `SELECT pv.*, p.name AS product_name, p.sku AS product_sku, p.category AS category
     FROM product_variants pv
     JOIN products p ON p.id = pv.product_id
     WHERE ${where.join(' AND ')}
     ORDER BY pv.package_label ASC, pv.id ASC`,
    params,
    connection
  );
  return rows.map(enrichVariant);
}

export async function findAll(
  { search, productId, category, packageSize, isActive, lowStock, status, sortBy = 'product_name', sortOrder = 'ASC', limit = 50, offset = 0 } = {},
  connection = null
) {
  const where = [];
  const params = [];

  if (productId) {
    where.push('pv.product_id = ?');
    params.push(Number(productId));
  }
  if (category) {
    where.push('p.category = ?');
    params.push(String(category).trim());
  }
  if (packageSize) {
    const likePkg = `%${String(packageSize).trim()}%`;
    where.push('(pv.package_label LIKE ? OR pv.package_type LIKE ? OR pv.package_size_unit LIKE ?)');
    params.push(likePkg, likePkg, likePkg);
  }
  if (isActive !== undefined && isActive !== '') {
    where.push('pv.is_active = ?');
    params.push(String(isActive) === 'true' || isActive === true || String(isActive) === '1' ? 1 : 0);
  }
  if (search) {
    const like = `%${String(search).trim()}%`;
    where.push('(p.name LIKE ? OR p.sku LIKE ? OR pv.package_label LIKE ? OR pv.variant_code LIKE ? OR pv.barcode LIKE ?)');
    params.push(like, like, like, like, like);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await query(
    `SELECT pv.*, p.name AS product_name, p.sku AS product_sku, p.category AS category, p.is_active AS product_is_active
     FROM product_variants pv
     JOIN products p ON p.id = pv.product_id
     ${whereClause}`,
    params,
    connection
  );

  let enriched = rows.map(enrichVariant);
  if (lowStock === 'true' || lowStock === true) {
    enriched = enriched.filter((v) => v.is_low_stock || v.is_out_of_stock);
  }
  const st = String(status || '').trim().toUpperCase();
  if (st === 'LOW') enriched = enriched.filter((v) => v.is_active && v.is_low_stock);
  else if (st === 'OUT') enriched = enriched.filter((v) => v.is_active && v.is_out_of_stock);
  else if (st === 'NORMAL') enriched = enriched.filter((v) => v.is_active && !v.is_low_stock && !v.is_out_of_stock);
  else if (st === 'INACTIVE') enriched = enriched.filter((v) => !v.is_active);
  else if (st === 'ACTIVE_IN_STOCK') enriched = enriched.filter((v) => v.is_active && Number(v.stock_quantity) > 0);

  const dir = String(sortOrder || 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
  enriched.sort((a, b) => {
    switch (sortBy) {
      case 'quantity':
      case 'stock_quantity':
        return (a.stock_quantity - b.stock_quantity) * dir;
      case 'stock_value':
        return (a.stock_value - b.stock_value) * dir;
      case 'purchase_price':
        return (a.purchase_price - b.purchase_price) * dir;
      case 'selling_price':
        return (a.selling_price - b.selling_price) * dir;
      case 'package_label':
        return a.package_label.localeCompare(b.package_label) * dir;
      default: {
        const cmp = String(a.product_name || '').localeCompare(String(b.product_name || ''));
        return cmp !== 0 ? cmp * dir : a.package_label.localeCompare(b.package_label);
      }
    }
  });

  const total = enriched.length;
  return { rows: enriched.slice(offset, offset + limit), total };
}

export async function create(data, connection = null) {
  const pkgLabel = buildPackageLabel(data);
  const stockQty = roundQty(data.stock_quantity || 0);
  const startStock = data.starting_stock !== undefined ? roundQty(data.starting_stock) : stockQty;

  const result = await query(
    `INSERT INTO product_variants (
      product_id, variant_code, barcode, package_type, package_label,
      package_size_value, package_size_unit, units_per_package,
      stock_quantity, starting_stock, sold_since_restock,
      purchase_price, selling_price, reorder_level, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 1)`,
    [
      Number(data.product_id),
      data.variant_code,
      data.barcode || null,
      String(data.package_type || 'Unit').trim(),
      pkgLabel,
      Number(data.package_size_value || 1),
      String(data.package_size_unit || 'units').trim(),
      Number(data.units_per_package || 1),
      stockQty,
      startStock,
      roundMoney(data.purchase_price || 0),
      roundMoney(data.selling_price || 0),
      roundQty(data.reorder_level ?? 5),
    ],
    connection
  );
  return findById(result.insertId, connection);
}

export async function update(id, data, connection = null) {
  const fields = [];
  const params = [];
  const allowed = [
    'barcode',
    'package_type',
    'package_label',
    'package_size_value',
    'package_size_unit',
    'units_per_package',
    'purchase_price',
    'selling_price',
    'reorder_level',
    'is_active',
  ];
  for (const key of allowed) {
    if (data[key] !== undefined) {
      fields.push(`${key} = ?`);
      params.push(key === 'is_active' ? (data[key] ? 1 : 0) : data[key]);
    }
  }
  if (!fields.length) return findById(id, connection);
  params.push(id);
  await query(`UPDATE product_variants SET ${fields.join(', ')} WHERE id = ?`, params, connection);
  return findById(id, connection);
}

export async function updateStock(id, newStockQuantity, { purchasePrice, resetRestockBaseline = false, addSoldQty = 0, subSoldQty = 0 } = {}, connection = null) {
  const nextQty = roundQty(newStockQuantity);
  const fields = ['stock_quantity = ?'];
  const params = [nextQty];

  if (purchasePrice !== undefined && purchasePrice !== null) {
    fields.push('purchase_price = ?');
    params.push(roundMoney(purchasePrice));
  }
  if (resetRestockBaseline) {
    fields.push('starting_stock = ?', 'sold_since_restock = 0');
    params.push(nextQty);
  } else if (addSoldQty > 0) {
    fields.push('sold_since_restock = COALESCE(sold_since_restock, 0) + ?');
    params.push(roundQty(addSoldQty));
  } else if (subSoldQty > 0) {
    fields.push('sold_since_restock = GREATEST(0, COALESCE(sold_since_restock, 0) - ?)');
    params.push(roundQty(subSoldQty));
  }

  params.push(id);
  await query(`UPDATE product_variants SET ${fields.join(', ')} WHERE id = ?`, params, connection);
  return findById(id, connection);
}

export async function findLowStock(connection = null) {
  const { rows } = await findAll({ isActive: 'true', limit: 500, offset: 0 }, connection);
  return rows.filter((v) => v.is_low_stock || v.is_out_of_stock);
}

export async function getVariantValuation(connection = null) {
  const { rows } = await findAll({ isActive: 'true', limit: 2000, offset: 0 }, connection);
  const costValue = roundMoney(rows.reduce((sum, v) => sum + Number(v.stock_value || 0), 0));
  const retailValue = roundMoney(rows.reduce((sum, v) => sum + Number(v.retail_value || 0), 0));
  return {
    total_variants: rows.length,
    total_products: new Set(rows.map((v) => v.product_id)).size,
    cost_value: costValue,
    retail_value: retailValue,
    potential_profit: roundMoney(retailValue - costValue),
    low_stock_count: rows.filter((v) => v.is_low_stock).length,
    out_of_stock_count: rows.filter((v) => v.is_out_of_stock).length,
    note: 'Total stock value sums monetary value per variant — incompatible package quantities are never combined.',
  };
}
