import * as productModel from '../models/product.model.js';
import * as variantModel from '../models/variant.model.js';
import * as inventoryModel from '../models/inventory.model.js';
import { withTransaction } from '../config/db.js';
import { conflict, notFound } from '../utils/AppError.js';
import { roundMoney, roundQty } from '../utils/money.js';
import { generateProductId } from '../utils/receipt.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { checkAndNotifyLowStock } from './notification.service.js';

export async function listProducts(filters, pagination, sort) {
  return productModel.findAll({
    ...filters,
    ...pagination,
    sortField: sort.field,
    sortOrder: sort.order,
  });
}

export async function getProductById(id) {
  const product = await productModel.findById(id);
  if (!product) throw notFound('Product not found');
  return product;
}

export async function getLowStockProducts() {
  const variantLow = await variantModel.findLowStock().catch(() => []);
  if (variantLow.length > 0) return variantLow;
  return productModel.findLowStock();
}

export async function checkAvailability(id, requiredQty) {
  const product = await productModel.findById(id);
  if (!product) throw notFound('Product not found');
  const available = roundQty(product.stock_quantity);
  const requested = roundQty(requiredQty || 1);
  return {
    product_id: product.id,
    name: product.name,
    is_active: Boolean(product.is_active),
    stock_quantity: available,
    reorder_level: roundQty(product.reorder_level),
    is_low_stock: available <= roundQty(product.reorder_level),
    requested_quantity: requested,
    available: Boolean(product.is_active) && available >= requested,
  };
}

export async function createProduct(payload, actor, meta = {}) {
  // Always auto-generate a unique, permanent Product ID on the server (Feature #1)
  let sku = generateProductId();
  for (let i = 0; i < 5; i++) {
    const existingSku = await productModel.findBySku(sku);
    if (!existingSku) break;
    sku = generateProductId();
  }

  if (payload.barcode) {
    const existingBarcode = await productModel.findByBarcode(payload.barcode.trim());
    if (existingBarcode) throw conflict('A product with this barcode already exists');
  }

  const initialStock = roundQty(payload.stock_quantity ?? 0);
  const costPrice = roundMoney(payload.cost_price);

  return withTransaction(async (connection) => {
    const product = await productModel.create(
      {
        sku,
        barcode: payload.barcode ? payload.barcode.trim() : null,
        name: payload.name.trim(),
        category: payload.category ? payload.category.trim() : 'General',
        unit: payload.unit ? payload.unit.trim() : 'pcs',
        cost_price: costPrice,
        selling_price: roundMoney(payload.selling_price),
        stock_quantity: initialStock,
        reorder_level: roundQty(payload.reorder_level ?? 5),
        description: payload.description || null,
      },
      connection
    );

    if (initialStock > 0) {
      await inventoryModel.createMovement(
        {
          product_id: product.id,
          movement_type: 'PRODUCT_IN',
          quantity: initialStock,
          quantity_before: 0,
          quantity_after: initialStock,
          unit_cost: costPrice,
          total_acquisition_cost: roundMoney(initialStock * costPrice),
          reason: 'Initial stock on product creation',
          reference_type: 'INITIAL_STOCK',
          reference_id: product.id,
          performed_by: actor.id,
        },
        connection
      );
    }

    await checkAndNotifyLowStock(product, connection);

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.PRODUCT_CREATE,
        entityType: 'product',
        entityId: product.id,
        metadata: { sku: product.sku, name: product.name, stock_quantity: product.stock_quantity },
        ...meta,
      },
      connection
    );

    return product;
  });
}

export async function updateProduct(id, payload, actor, meta = {}) {
  const existing = await productModel.findById(id);
  if (!existing) throw notFound('Product not found');

  if (payload.sku && payload.sku.trim() !== existing.sku) {
    const dup = await productModel.findBySku(payload.sku.trim());
    if (dup && dup.id !== existing.id) throw conflict('A product with this SKU already exists');
  }

  if (payload.barcode && payload.barcode.trim() !== existing.barcode) {
    const dup = await productModel.findByBarcode(payload.barcode.trim());
    if (dup && dup.id !== existing.id) throw conflict('A product with this barcode already exists');
  }

  const updates = {};
  if (payload.sku !== undefined) updates.sku = payload.sku.trim();
  if (payload.barcode !== undefined) updates.barcode = payload.barcode ? payload.barcode.trim() : null;
  if (payload.name !== undefined) updates.name = payload.name.trim();
  if (payload.category !== undefined) updates.category = payload.category.trim();
  if (payload.unit !== undefined) updates.unit = payload.unit.trim();
  if (payload.cost_price !== undefined) updates.cost_price = roundMoney(payload.cost_price);
  if (payload.selling_price !== undefined) updates.selling_price = roundMoney(payload.selling_price);
  if (payload.reorder_level !== undefined) updates.reorder_level = roundQty(payload.reorder_level);
  if (payload.description !== undefined) updates.description = payload.description;
  if (payload.is_active !== undefined) updates.is_active = Boolean(payload.is_active);

  const updated = await productModel.update(id, updates);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.PRODUCT_UPDATE,
    entityType: 'product',
    entityId: id,
    metadata: { fields: Object.keys(updates) },
    ...meta,
  });

  return updated;
}

export async function deactivateProduct(id, actor, meta = {}) {
  const existing = await productModel.findById(id);
  if (!existing) throw notFound('Product not found');

  const deactivated = await productModel.deactivate(id);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.PRODUCT_DEACTIVATE,
    entityType: 'product',
    entityId: id,
    metadata: { sku: existing.sku, name: existing.name },
    ...meta,
  });

  return deactivated;
}

export async function reactivateProduct(id, actor, meta = {}) {
  const existing = await productModel.findById(id);
  if (!existing) throw notFound('Product not found');
  if (existing.is_active) return existing;

  const reactivated = await productModel.update(id, { is_active: true });

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.PRODUCT_REACTIVATE,
    entityType: 'product',
    entityId: id,
    metadata: { sku: existing.sku, name: existing.name },
    ...meta,
  });

  return reactivated;
}
