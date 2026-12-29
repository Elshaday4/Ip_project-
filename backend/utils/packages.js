/**
 * Shared unit & package conversion utilities (#3, #11, #17).
 * Converts package quantities (Carton, kg, Liter, Dozen, Half Dozen) into base stock units.
 */
export const DEFAULT_PRODUCT_CATEGORIES = Object.freeze([
  'Biscuit',
  'Soft Drinks',
  'Juices',
  'Chocolate',
  'Flour',
  'Rice',
  'Pasta',
  'Cosmetics',
  'Stationery',
  'Macaroni',
  ('Chewing Gum (Mastika)'),
  'Oil',
  'Water',
  'Detergents',
  'Grains',
]);

export const PACKAGE_OPTIONS = Object.freeze({
  Carton: [
    { label: '6 units', size: 6, baseUnit: 'unit' },
    { label: '12 units', size: 12, baseUnit: 'unit' },
    { label: '24 units', size: 24, baseUnit: 'unit' },
  ],
  'Kilogram (kg)': [
    { label: '5 kg', size: 5, baseUnit: 'kg' },
    { label: '10 kg', size: 10, baseUnit: 'kg' },
    { label: '25 kg', size: 25, baseUnit: 'kg' },
    { label: '50 kg', size: 50, baseUnit: 'kg' },
    { label: '100 kg', size: 100, baseUnit: 'kg' },
  ],
  Liter: [
    { label: '0.5 liter', size: 0.5, baseUnit: 'L' },
    { label: '1 liter', size: 1, baseUnit: 'L' },
    { label: '2 liters', size: 2, baseUnit: 'L' },
    { label: '3 liters', size: 3, baseUnit: 'L' },
    { label: '5 liters', size: 5, baseUnit: 'L' },
    { label: '10 liters', size: 10, baseUnit: 'L' },
    { label: '20 liters', size: 20, baseUnit: 'L' },
    { label: '25 liters', size: 25, baseUnit: 'L' },
  ],
  Water: [
    { label: 'Dozen (12 bottles)', size: 12, baseUnit: 'bottle' },
    { label: 'Half Dozen (6 bottles)', size: 6, baseUnit: 'bottle' },
  ],
});

/**
 * Converts package count * package size into base stock quantity.
 * Example: 2 cartons of 12 units -> 24 base units.
 * Example: 1 dozen water (0.5L) -> 12 bottles.
 */
export function toBaseQuantity(quantity, packageSize = 1) {
  const qty = Number(quantity || 0);
  const size = Number(packageSize || 1);
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  if (!Number.isFinite(size) || size <= 0) return qty;
  return Math.round((qty * size + Number.EPSILON) * 1000) / 1000;
}

/**
 * Low-stock 75% sold threshold rule (#17).
 * Avoids division by zero. Does not confuse low stock with physically empty stock.
 */
export function computeLowStockMetrics(product) {
  const stockQty = Number(product?.stock_quantity || 0);
  const startingRaw = Number(product?.starting_stock || 0);
  const soldRaw = Number(product?.sold_since_restock || 0);

  // Baseline falls back gracefully to current stock + sold when starting_stock isn't populated
  const baseline = startingRaw > 0 ? startingRaw : Math.max(0, stockQty + soldRaw);
  const effectiveSold = startingRaw > 0 ? soldRaw : Math.max(0, baseline - stockQty);

  const percentageSold = baseline > 0
    ? Math.min(100, Math.max(0, Math.round(((effectiveSold / baseline) * 100 + Number.EPSILON) * 100) / 100))
    : 0;

  const isOutOfStock = stockQty <= 0;
  const isLowStock = !isOutOfStock && baseline > 0 && percentageSold >= 75;

  return {
    starting_stock: baseline,
    sold_since_restock: effectiveSold,
    percentage_sold: percentageSold,
    is_out_of_stock: isOutOfStock,
    is_low_stock: isLowStock,
    stock_status: isOutOfStock ? 'OUT_OF_STOCK' : isLowStock ? 'LOW_STOCK' : 'NORMAL',
  };
}
