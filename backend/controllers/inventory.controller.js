import * as inventoryService from '../services/inventory.service.js';
import * as productService from '../services/product.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function movements(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    productId: req.query.product_id,
    supplierId: req.query.supplier_id,
    movementType: req.query.movement_type,
    startDate: req.query.startDate,
    endDate: req.query.endDate,
  };
  const { rows, total } = await inventoryService.listMovements(filters, pagination);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function lowStock(_req, res) {
  const products = await productService.getLowStockProducts();
  return sendSuccess(res, products);
}

export async function productIn(req, res) {
  const result = await inventoryService.recordProductIn(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, result, 'Product IN recorded successfully');
}

export async function productOut(req, res) {
  const result = await inventoryService.recordProductOut(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, result, 'Product OUT recorded successfully');
}
