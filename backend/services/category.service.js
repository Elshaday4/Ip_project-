import { query } from '../config/db.js';
import { badRequest, conflict } from '../utils/AppError.js';
import { DEFAULT_PRODUCT_CATEGORIES } from '../utils/packages.js';

export async function listCategories(search = '') {
  const term = String(search || '').trim();
  const rows = term
    ? await query(
        'SELECT * FROM product_categories WHERE name LIKE ? ORDER BY name ASC',
        [`%${term}%`]
      )
    : await query('SELECT * FROM product_categories ORDER BY name ASC');

  // Ensure default categories are always returned even on empty/fresh mock DB
  if (rows.length === 0 && !term) {
    return DEFAULT_PRODUCT_CATEGORIES.map((name, idx) => ({ id: idx + 1, name, is_custom: 0 }));
  }
  return rows;
}

export async function createCategory(rawName, actor) {
  const name = String(rawName || '').trim();
  if (!name) throw badRequest('Category name is required');
  if (name.length > 100) throw badRequest('Category name must be 100 characters or less');

  const existing = await query(
    'SELECT * FROM product_categories WHERE LOWER(name) = LOWER(?) LIMIT 1',
    [name]
  );
  if (existing.length > 0) {
    throw conflict(`Category "${existing[0].name}" already exists`, 'DUPLICATE_CATEGORY');
  }

  const res = await query(
    'INSERT INTO product_categories (name, is_custom, created_by) VALUES (?, 1, ?)',
    [name, actor?.id || null]
  );
  const created = await query('SELECT * FROM product_categories WHERE id = ?', [res.insertId]);
  return created[0] || { id: res.insertId, name, is_custom: 1 };
}
