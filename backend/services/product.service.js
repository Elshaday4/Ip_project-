import * as categoryModel from '../models/category.model.js';
import * as productModel from '../models/product.model.js';
import * as supplierModel from '../models/supplier.model.js';
import * as inventoryModel from '../models/inventory.model.js';
import { withTransaction } from '../config/db.js';
import { badRequest, conflict, notFound } from '../utils/AppError.js';
import { roundMoney, roundQty } from '../utils/money.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { checkAndNotifyStockLevel } from './notification.service.js';

// ---- Categories ----
export async function listCategories(filters, pagination) {
  return categoryModel.findAll({ ...filters, ...pagination });
}

export async function getCategoryById(id) {
  const category = await categoryModel.findById(id);
  if (!category) throw notFound('Category not found');
  return category;
}

export async function createCategory(payload, actor, meta = {}) {
  const existing = await categoryModel.findByName(payload.name.trim());
  if (existing) throw conflict('Category name already exists');

  const category = await categoryModel.create({
    name: payload.name.trim(),
    description: payload.description ? payload.description.trim() : null,
  });

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.CATEGORY_CREATE,
    entityType: 'category',
    entityId: category.id,
    details: { name: category.name },
    ...meta,
  });

  return category;
}

export async function updateCategory(id, payload, actor, meta = {}) {
  const existing = await categoryModel.findById(id);
  if (!existing) throw notFound('Category not found');

  if (payload.name && payload.name.trim() !== existing.name) {
    const duplicate = await categoryModel.findByName(payload.name.trim());
    if (duplicate && duplicate.id !== existing.id) {
      throw conflict('Category name already exists');
    }
  }

  const updated = await categoryModel.update(id, {
    name: payload.name !== undefined ? payload.name.trim() : undefined,
    description: payload.description !== undefined ? (payload.description ? payload.description.trim() : null) : undefined,
  });

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.CATEGORY_UPDATE,
    entityType: 'category',
    entityId: id,
    details: { name: updated.name },
    ...meta,
  });

  return updated;
}

export async function deleteCategory(id, actor, meta = {}) {
  const existing = await categoryModel.findById(id);
  if (!existing) throw notFound('Category not found');

  await categoryModel.remove(id);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.CATEGORY_DELETE,
    entityType: 'category',
    entityId: id,
    details: { name: existing.name },
    ...meta,
  });

  return { deleted: true };
}

// ---- Products ----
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
  return productModel.findLowStock();
}

export async function createProduct(payload, actor, meta = {}) {
  const sku = payload.sku.trim();
  const existingSku = await productModel.findBySku(sku);
  if (existingSku) throw conflict('A product with this SKU already exists');

  if (payload.barcode) {
    const existingBarcode = await productModel.findByBarcode(payload.barcode.trim());
    if (existingBarcode) throw conflict('A product with this barcode already exists');
  }

  if (payload.category_id) {
    const cat = await categoryModel.findById(payload.category_id);
    if (!cat) throw badRequest('Category does not exist');
  }

  if (payload.supplier_id) {
    const sup = await supplierModel.findById(payload.supplier_id);
    if (!sup) throw badRequest('Supplier does not exist');
  }

  const initialStock = roundQty(payload.stock_quantity ?? 0);

  return withTransaction(async (connection) => {
    const product = await productModel.create(
      {
        sku,
        barcode: payload.barcode ? payload.barcode.trim() : null,
        name: payload.name.trim(),
        category_id: payload.category_id || null,
        supplier_id: payload.supplier_id || null,
        unit: payload.unit ? payload.unit.trim() : 'pcs',
        cost_price: roundMoney(payload.cost_price),
        selling_price: roundMoney(payload.selling_price),
        stock_quantity: initialStock,
        reorder_level: roundQty(payload.reorder_level ?? 5),
        description: payload.description || null,
        image_url: payload.image_url || null,
      },
      connection
    );

    if (initialStock > 0) {
      await inventoryModel.createMovement(
        {
          product_id: product.id,
          supplier_id: product.supplier_id,
          movement_type: 'restock',
          quantity_change: initialStock,
          quantity_before: 0,
          quantity_after: initialStock,
          unit_cost: product.cost_price,
          reference_type: 'initial_stock',
          reference_id: product.id,
          reason: 'Initial stock on product creation',
          performed_by: actor.id,
        },
        connection
      );
    }

    await checkAndNotifyStockLevel(product, connection);

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.PRODUCT_CREATE,
        entityType: 'product',
        entityId: product.id,
        details: { sku: product.sku, name: product.name, stock_quantity: product.stock_quantity },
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

  if (payload.category_id) {
    const cat = await categoryModel.findById(payload.category_id);
    if (!cat) throw badRequest('Category does not exist');
  }

  if (payload.supplier_id) {
    const sup = await supplierModel.findById(payload.supplier_id);
    if (!sup) throw badRequest('Supplier does not exist');
  }

  const updates = {};
  if (payload.sku !== undefined) updates.sku = payload.sku.trim();
  if (payload.barcode !== undefined) updates.barcode = payload.barcode ? payload.barcode.trim() : null;
  if (payload.name !== undefined) updates.name = payload.name.trim();
  if (payload.category_id !== undefined) updates.category_id = payload.category_id;
  if (payload.supplier_id !== undefined) updates.supplier_id = payload.supplier_id;
  if (payload.unit !== undefined) updates.unit = payload.unit.trim();
  if (payload.cost_price !== undefined) updates.cost_price = roundMoney(payload.cost_price);
  if (payload.selling_price !== undefined) updates.selling_price = roundMoney(payload.selling_price);
  if (payload.reorder_level !== undefined) updates.reorder_level = roundQty(payload.reorder_level);
  if (payload.description !== undefined) updates.description = payload.description;
  if (payload.image_url !== undefined) updates.image_url = payload.image_url;
  if (payload.is_active !== undefined) updates.is_active = Boolean(payload.is_active);

  const updated = await productModel.update(id, updates);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.PRODUCT_UPDATE,
    entityType: 'product',
    entityId: id,
    details: { fields: Object.keys(updates) },
    ...meta,
  });

  return updated;
}

export async function deactivateProduct(id, actor, meta = {}) {
  const existing = await productModel.findById(id);
  if (!existing) throw notFound('Product not found');

  const deactivated = await productModel.remove(id);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.PRODUCT_DELETE,
    entityType: 'product',
    entityId: id,
    details: { sku: existing.sku, name: existing.name },
    ...meta,
  });

  return deactivated;
}
