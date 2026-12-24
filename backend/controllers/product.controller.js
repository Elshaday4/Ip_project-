import * as productService from '../services/product.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination, parseSort } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

// Categories
export async function listCategories(req, res) {
  const pagination = parsePagination(req.query, { page: 1, limit: 100, maxLimit: 200 });
  const { rows, total } = await productService.listCategories({ search: req.query.search }, pagination);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getCategoryById(req, res) {
  const category = await productService.getCategoryById(Number(req.params.id));
  return sendSuccess(res, category);
}

export async function createCategory(req, res) {
  const category = await productService.createCategory(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, category, 'Category created successfully');
}

export async function updateCategory(req, res) {
  const category = await productService.updateCategory(Number(req.params.id), req.body, req.user, getRequestMeta(req));
  return sendSuccess(res, category, 'Category updated successfully');
}

export async function deleteCategory(req, res) {
  const result = await productService.deleteCategory(Number(req.params.id), req.user, getRequestMeta(req));
  return sendSuccess(res, result, 'Category deleted successfully');
}

// Products
export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const sort = parseSort(
    req.query,
    ['name', 'sku', 'selling_price', 'cost_price', 'stock_quantity', 'created_at'],
    'created_at',
    'DESC'
  );
  const filters = {
    search: req.query.search,
    categoryId: req.query.category_id,
    supplierId: req.query.supplier_id,
    lowStock: req.query.low_stock,
    isActive: req.query.is_active,
  };
  const { rows, total } = await productService.listProducts(filters, pagination, sort);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function lowStock(_req, res) {
  const items = await productService.getLowStockProducts();
  return sendSuccess(res, items);
}

export async function getById(req, res) {
  const product = await productService.getProductById(Number(req.params.id));
  return sendSuccess(res, product);
}

export async function create(req, res) {
  const product = await productService.createProduct(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, product, 'Product created successfully');
}

export async function update(req, res) {
  const product = await productService.updateProduct(Number(req.params.id), req.body, req.user, getRequestMeta(req));
  return sendSuccess(res, product, 'Product updated successfully');
}

export async function remove(req, res) {
  const product = await productService.deactivateProduct(Number(req.params.id), req.user, getRequestMeta(req));
  return sendSuccess(res, product, 'Product deactivated successfully');
}
