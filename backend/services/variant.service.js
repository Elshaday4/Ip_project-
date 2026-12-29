import * as variantModel from '../models/variant.model.js';
import * as productModel from '../models/product.model.js';
import { badRequest, conflict, notFound } from '../utils/AppError.js';
import { generateBarcode, generateVariantCode } from '../utils/receipt.js';
import { roundMoney, roundQty } from '../utils/money.js';
import { recordAudit } from './auditLog.service.js';

export async function listVariants(filters, pagination, sort) {
  return variantModel.findAll({
    ...filters,
    sortBy: sort?.sortBy || filters.sortBy || 'product_name',
    sortOrder: sort?.sortOrder || filters.sortOrder || 'ASC',
    ...pagination,
  });
}

export async function getVariantById(id) {
  const variant = await variantModel.findById(id);
  if (!variant) throw notFound('Package variant not found');
  return variant;
}

export async function getVariantByBarcode(barcode) {
  const variant = await variantModel.findByBarcode(barcode);
  if (!variant) throw notFound(`No package variant found for barcode "${barcode}"`);
  return variant;
}

export async function getLowStockVariants() {
  return variantModel.findLowStock();
}

export async function createVariant(payload, actor, meta = {}, connection = null) {
  const productId = Number(payload.product_id);
  if (!productId) throw badRequest('Parent product_id is required');
  const product = await productModel.findById(productId, connection);
  if (!product) throw notFound('Parent product not found');

  const packageSizeVal = Number(payload.package_size_value ?? 1);
  if (!Number.isFinite(packageSizeVal) || packageSizeVal <= 0) {
    throw badRequest('package_size_value must be greater than zero');
  }
  const unitsPerPackage = Number(payload.units_per_package ?? 1);
  if (!Number.isFinite(unitsPerPackage) || unitsPerPackage <= 0) {
    throw badRequest('units_per_package must be greater than zero');
  }

  let barcode = payload.barcode ? String(payload.barcode).trim() : generateBarcode();
  const existingBarcode = await variantModel.findByBarcode(barcode, connection);
  if (existingBarcode) {
    if (payload.barcode) {
      throw conflict(`Barcode "${barcode}" is already assigned to another variant`, 'DUPLICATE_BARCODE');
    }
    barcode = generateBarcode();
  }

  const purchasePrice = roundMoney(payload.purchase_price ?? product.cost_price ?? 0);
  const sellingPrice = roundMoney(payload.selling_price ?? product.selling_price ?? 0);
  if (purchasePrice < 0 || sellingPrice < 0) {
    throw badRequest('Prices cannot be negative');
  }

  const variant = await variantModel.create(
    {
      product_id: productId,
      variant_code: generateVariantCode(),
      barcode,
      package_type: payload.package_type || 'Unit',
      package_label: payload.package_label,
      package_size_value: packageSizeVal,
      package_size_unit: payload.package_size_unit || product.unit || 'units',
      units_per_package: unitsPerPackage,
      stock_quantity: roundQty(payload.stock_quantity || 0),
      purchase_price: purchasePrice,
      selling_price: sellingPrice,
      reorder_level: roundQty(payload.reorder_level ?? product.reorder_level ?? 5),
    },
    connection
  );

  if (actor) {
    await recordAudit(
      {
        userId: actor.id,
        action: 'VARIANT_CREATE',
        entityType: 'product_variant',
        entityId: variant.id,
        metadata: {
          product_id: productId,
          variant_code: variant.variant_code,
          package_label: variant.package_label,
          barcode: variant.barcode,
        },
        ...meta,
      },
      connection
    );
  }

  return variant;
}

export async function updateVariant(id, payload, actor, meta = {}) {
  const existing = await variantModel.findById(id);
  if (!existing) throw notFound('Package variant not found');

  if (payload.barcode !== undefined && payload.barcode !== existing.barcode) {
    const clean = payload.barcode ? String(payload.barcode).trim() : null;
    if (clean) {
      const dup = await variantModel.findByBarcode(clean);
      if (dup && Number(dup.id) !== Number(id)) {
        throw conflict(`Barcode "${clean}" is already assigned to another variant`, 'DUPLICATE_BARCODE');
      }
    }
    payload.barcode = clean;
  }

  const nextLabel =
    payload.package_label !== undefined
      ? String(payload.package_label).trim()
      : payload.package_type !== undefined ||
          payload.package_size_value !== undefined ||
          payload.package_size_unit !== undefined ||
          payload.units_per_package !== undefined
        ? variantModel.buildPackageLabel({
            package_type: payload.package_type ?? existing.package_type,
            package_size_value: payload.package_size_value ?? existing.package_size_value,
            package_size_unit: payload.package_size_unit ?? existing.package_size_unit,
            units_per_package: payload.units_per_package ?? existing.units_per_package,
          })
        : undefined;

  const updated = await variantModel.update(id, {
    ...(payload.barcode !== undefined ? { barcode: payload.barcode } : {}),
    ...(payload.package_type !== undefined ? { package_type: String(payload.package_type).trim() } : {}),
    ...(nextLabel !== undefined ? { package_label: nextLabel } : {}),
    ...(payload.package_size_value !== undefined ? { package_size_value: Number(payload.package_size_value) } : {}),
    ...(payload.package_size_unit !== undefined ? { package_size_unit: String(payload.package_size_unit).trim() } : {}),
    ...(payload.units_per_package !== undefined ? { units_per_package: Number(payload.units_per_package) } : {}),
    ...(payload.purchase_price !== undefined ? { purchase_price: roundMoney(payload.purchase_price) } : {}),
    ...(payload.selling_price !== undefined ? { selling_price: roundMoney(payload.selling_price) } : {}),
    ...(payload.reorder_level !== undefined ? { reorder_level: roundQty(payload.reorder_level) } : {}),
  });

  await recordAudit({
    userId: actor.id,
    action: 'VARIANT_UPDATE',
    entityType: 'product_variant',
    entityId: id,
    metadata: { package_label: updated.package_label, barcode: updated.barcode },
    ...meta,
  });

  return updated;
}

export async function deactivateVariant(id, actor, meta = {}) {
  const existing = await variantModel.findById(id);
  if (!existing) throw notFound('Package variant not found');
  const updated = await variantModel.update(id, { is_active: false });
  await recordAudit({
    userId: actor.id,
    action: 'VARIANT_DEACTIVATE',
    entityType: 'product_variant',
    entityId: id,
    metadata: { package_label: existing.package_label },
    ...meta,
  });
  return updated;
}

export async function activateVariant(id, actor, meta = {}) {
  const existing = await variantModel.findById(id);
  if (!existing) throw notFound('Package variant not found');
  const updated = await variantModel.update(id, { is_active: true });
  await recordAudit({
    userId: actor.id,
    action: 'VARIANT_ACTIVATE',
    entityType: 'product_variant',
    entityId: id,
    metadata: { package_label: existing.package_label },
    ...meta,
  });
  return updated;
}
