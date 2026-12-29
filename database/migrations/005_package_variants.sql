-- Migration 005: Package-Size-Based Inventory Variants
-- Additive & idempotent. Preserves all existing products, sales, procurements, movements, and history.

-- 1. Product Package Variants Table
CREATE TABLE IF NOT EXISTS product_variants (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id INT UNSIGNED NOT NULL,
  variant_code VARCHAR(64) NOT NULL,
  barcode VARCHAR(64) NULL,
  package_type VARCHAR(60) NOT NULL DEFAULT 'Unit',
  package_label VARCHAR(120) NOT NULL,
  package_size_value DECIMAL(12, 3) NOT NULL DEFAULT 1.000,
  package_size_unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
  units_per_package DECIMAL(12, 3) NOT NULL DEFAULT 1.000,
  stock_quantity DECIMAL(12, 3) NOT NULL DEFAULT 0.000,
  starting_stock DECIMAL(12, 3) NOT NULL DEFAULT 0.000,
  sold_since_restock DECIMAL(12, 3) NOT NULL DEFAULT 0.000,
  purchase_price DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  selling_price DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  reorder_level DECIMAL(12, 3) NOT NULL DEFAULT 5.000,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_variants_code (variant_code),
  UNIQUE KEY uq_product_variants_barcode (barcode),
  KEY idx_variants_product (product_id),
  KEY idx_variants_package_unit (package_size_unit),
  KEY idx_variants_active (is_active),
  KEY idx_variants_stock (stock_quantity, starting_stock),
  CONSTRAINT fk_product_variants_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Add nullable variant_id & variant_label snapshot to sale_items
ALTER TABLE sale_items
  ADD COLUMN IF NOT EXISTS variant_id INT UNSIGNED NULL AFTER product_id,
  ADD COLUMN IF NOT EXISTS variant_label VARCHAR(120) NULL AFTER product_name,
  ADD KEY IF NOT EXISTS idx_sale_items_variant (variant_id);

-- 3. Add nullable variant_id & variant_label snapshot to inventory_movements
ALTER TABLE inventory_movements
  ADD COLUMN IF NOT EXISTS variant_id INT UNSIGNED NULL AFTER product_id,
  ADD COLUMN IF NOT EXISTS variant_label VARCHAR(120) NULL AFTER variant_id,
  ADD KEY IF NOT EXISTS idx_inventory_variant (variant_id);

-- 4. Add variant fields to procurement_requests
ALTER TABLE procurement_requests
  ADD COLUMN IF NOT EXISTS variant_id INT UNSIGNED NULL AFTER product_id,
  ADD COLUMN IF NOT EXISTS package_label VARCHAR(120) NULL AFTER package_type,
  ADD COLUMN IF NOT EXISTS package_size_value DECIMAL(12, 3) NULL AFTER package_label,
  ADD COLUMN IF NOT EXISTS package_size_unit VARCHAR(30) NULL AFTER package_size_value,
  ADD COLUMN IF NOT EXISTS units_per_package DECIMAL(12, 3) NOT NULL DEFAULT 1.000 AFTER package_size_unit,
  ADD COLUMN IF NOT EXISTS variant_barcode VARCHAR(64) NULL AFTER units_per_package,
  ADD KEY IF NOT EXISTS idx_procurement_variant (variant_id);

-- 5. Add nullable variant_id & variant_label to product_requests
ALTER TABLE product_requests
  ADD COLUMN IF NOT EXISTS variant_id INT UNSIGNED NULL AFTER product_name,
  ADD COLUMN IF NOT EXISTS variant_label VARCHAR(120) NULL AFTER variant_id;

-- 6. Safe backfill: create a default package variant for every existing product that has no variant yet
INSERT INTO product_variants (
  product_id, variant_code, barcode, package_type, package_label,
  package_size_value, package_size_unit, units_per_package,
  stock_quantity, starting_stock, sold_since_restock,
  purchase_price, selling_price, reorder_level, is_active
)
SELECT
  p.id,
  CONCAT('VAR-INIT-', p.id),
  COALESCE(NULLIF(p.barcode, ''), CONCAT('200', LPAD(p.id, 9, '0'))),
  COALESCE(NULLIF(p.unit, ''), 'Unit'),
  CONCAT('Standard — ', COALESCE(NULLIF(p.unit, ''), '1 unit')),
  1.000,
  COALESCE(NULLIF(p.unit, ''), 'pcs'),
  1.000,
  p.stock_quantity,
  COALESCE(NULLIF(p.starting_stock, 0), p.stock_quantity),
  COALESCE(p.sold_since_restock, 0),
  p.cost_price,
  p.selling_price,
  p.reorder_level,
  p.is_active
FROM products p
WHERE NOT EXISTS (
  SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id
);
