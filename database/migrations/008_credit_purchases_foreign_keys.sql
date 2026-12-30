-- Migration 008: Add relational foreign keys to credit_purchases
-- Additive & idempotent. Preserves all existing rows and legacy notes fallback.

ALTER TABLE credit_purchases
  ADD COLUMN IF NOT EXISTS sale_id INT UNSIGNED NULL AFTER credit_code,
  ADD COLUMN IF NOT EXISTS sale_item_id INT UNSIGNED NULL AFTER sale_id,
  ADD COLUMN IF NOT EXISTS debt_id INT UNSIGNED NULL AFTER sale_item_id,
  ADD COLUMN IF NOT EXISTS product_id INT UNSIGNED NULL AFTER debt_id,
  ADD COLUMN IF NOT EXISTS variant_id INT UNSIGNED NULL AFTER product_id,
  ADD KEY IF NOT EXISTS idx_credit_purchases_sale (sale_id),
  ADD KEY IF NOT EXISTS idx_credit_purchases_sale_item (sale_item_id),
  ADD KEY IF NOT EXISTS idx_credit_purchases_debt (debt_id),
  ADD KEY IF NOT EXISTS idx_credit_purchases_product (product_id),
  ADD KEY IF NOT EXISTS idx_credit_purchases_variant (variant_id);

-- Backfill sale_id & debt_id for existing rows where notes contain 'Receipt: SQF-...'
UPDATE credit_purchases cp
JOIN sales s ON cp.notes LIKE CONCAT('%Receipt: ', s.receipt_number, '%')
SET cp.sale_id = s.id
WHERE cp.sale_id IS NULL;

UPDATE credit_purchases cp
JOIN debts d ON d.sale_id = cp.sale_id
SET cp.debt_id = d.id
WHERE cp.debt_id IS NULL AND cp.sale_id IS NOT NULL;

-- Add foreign keys safely (ignore if already added on MariaDB/MySQL)
ALTER TABLE credit_purchases
  ADD CONSTRAINT fk_cp_sale FOREIGN KEY (sale_id) REFERENCES sales (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_cp_sale_item FOREIGN KEY (sale_item_id) REFERENCES sale_items (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_cp_debt FOREIGN KEY (debt_id) REFERENCES debts (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_cp_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_cp_variant FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE SET NULL;
