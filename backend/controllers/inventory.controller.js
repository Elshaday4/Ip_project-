import * as inventoryService from '../services/inventory.service.js';
import * as variantService from '../services/variant.service.js';
import { createNotification } from '../services/notification.service.js';
import { ROLES } from '../config/constants.js';
import { badRequest } from '../utils/AppError.js';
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
  const variants = await variantService.getLowStockVariants();
  return sendSuccess(res, variants);
}

export async function notifyLowStock(req, res) {
  const variantId = req.body?.variant_id ? Number(req.body.variant_id) : null;
  const note = req.body?.note ? String(req.body.note).trim() : '';
  const senderName = req.user?.full_name || 'Stock Manager';

  if (variantId) {
    const v = await variantService.getVariantById(variantId);
    const out = Number(v.stock_quantity) <= 0;
    const statusText = out ? 'OUT OF STOCK' : 'LOW STOCK';
    const pct = Number(v.percentage_sold || 0).toFixed(0);
    const label = v.package_label ? ` (${v.package_label})` : '';
    const msg =
      `${senderName} reported ${statusText}: ${v.product_name}${label} has ${v.stock_quantity} left ` +
      `(${pct}% sold from ${v.starting_stock ?? v.stock_quantity}).` +
      (note ? ` Note: ${note}` : '');
    const notif = await createNotification({
      target_role: ROLES.OWNER,
      type: 'LOW_STOCK',
      title: `${out ? 'Out of Stock' : 'Low Stock'} Request: ${v.product_name}${label}`,
      message: msg,
      reference_type: 'variant',
      reference_id: v.id,
    });
    return sendCreated(res, { notification: notif, sent_count: 1 }, 'Low-stock request sent to Owner');
  }

  const lowItems = await variantService.getLowStockVariants();
  if (!lowItems.length) {
    throw badRequest('There are currently no low-stock items to notify the Owner about.', null, 'NO_LOW_STOCK');
  }
  const summaryLines = lowItems
    .slice(0, 8)
    .map((v) => `${v.product_name} (${v.package_label || 'Standard'}): ${v.stock_quantity} left (${Number(v.percentage_sold || 0).toFixed(0)}% sold)`)
    .join('; ');
  const extra = lowItems.length > 8 ? ` (+${lowItems.length - 8} more)` : '';
  const msg =
    `${senderName} sent a low-stock alert for ${lowItems.length} item${lowItems.length === 1 ? '' : 's'}: ${summaryLines}${extra}.` +
    (note ? ` Note: ${note}` : '');
  const notif = await createNotification({
    target_role: ROLES.OWNER,
    type: 'LOW_STOCK',
    title: `Low Stock Alert (${lowItems.length} item${lowItems.length === 1 ? '' : 's'})`,
    message: msg,
    reference_type: 'inventory',
    reference_id: null,
  });
  return sendCreated(res, { notification: notif, sent_count: lowItems.length }, 'Low-stock alert sent to Owner');
}

export async function productIn(req, res) {
  const result = await inventoryService.recordProductIn(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, result, 'Product IN recorded successfully');
}

export async function productOut(req, res) {
  const result = await inventoryService.recordProductOut(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, result, 'Product OUT recorded successfully');
}
