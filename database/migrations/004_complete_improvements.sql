-- Migration 004: SuqFlow Complete 17 Functional Improvements
-- Additive & idempotent. Preserves all existing tables and data.

-- 1. Secure Password Reset Tokens (SHA-256 hashed, expiring, single-use)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  email VARCHAR(160) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reset_token_hash (token_hash),
  KEY idx_reset_user (user_id),
  KEY idx_reset_expires (expires_at),
  CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Reusable & Custom Product Categories
CREATE TABLE IF NOT EXISTS product_categories (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  is_custom TINYINT(1) NOT NULL DEFAULT 0,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_categories_name (name),
  CONSTRAINT fk_product_categories_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO product_categories (name, is_custom) VALUES
  ('Biscuit', 0),
  ('Soft Drinks', 0),
  ('Juices', 0),
  ('Chocolate', 0),
  ('Flour', 0),
  ('Rice', 0),
  ('Pasta', 0),
  ('Cosmetics', 0),
  ('Stationery', 0),
  ('Macaroni', 0),
  ('Chewing Gum (Mastika)', 0),
  ('Oil', 0),
  ('Water', 0),
  ('Detergents', 0),
  ('Grains', 0);

-- 3. Products replenishment baseline for 75% Low-Stock threshold
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS starting_stock DECIMAL(12, 3) NOT NULL DEFAULT 0.000 AFTER stock_quantity,
  ADD COLUMN IF NOT EXISTS sold_since_restock DECIMAL(12, 3) NOT NULL DEFAULT 0.000 AFTER starting_stock;

UPDATE products
SET starting_stock = stock_quantity
WHERE starting_stock = 0 AND stock_quantity > 0;

-- 4. Procurement package conversions & per-product receiving issues
ALTER TABLE procurement_requests
  ADD COLUMN IF NOT EXISTS package_type VARCHAR(40) NULL AFTER unit,
  ADD COLUMN IF NOT EXISTS package_size DECIMAL(12, 3) NOT NULL DEFAULT 1.000 AFTER package_type,
  ADD COLUMN IF NOT EXISTS base_quantity DECIMAL(12, 3) NULL AFTER package_size,
  ADD COLUMN IF NOT EXISTS delivered_quantity DECIMAL(12, 3) NOT NULL DEFAULT 0.000 AFTER base_quantity,
  ADD COLUMN IF NOT EXISTS remaining_quantity DECIMAL(12, 3) NOT NULL DEFAULT 0.000 AFTER delivered_quantity,
  ADD COLUMN IF NOT EXISTS receiving_status ENUM('PENDING', 'DELIVERED', 'PARTIALLY_DELIVERED', 'NOT_DELIVERED', 'WRONG_ITEM') NOT NULL DEFAULT 'PENDING' AFTER status,
  ADD COLUMN IF NOT EXISTS receiving_notes VARCHAR(255) NULL AFTER receiving_status;

ALTER TABLE procurement_requests
  MODIFY COLUMN status ENUM('PENDING', 'MISMATCH', 'CONFIRMED', 'PARTIALLY_DELIVERED', 'NOT_DELIVERED', 'WRONG_ITEM', 'CANCELLED') NOT NULL DEFAULT 'PENDING';

UPDATE procurement_requests
SET base_quantity = COALESCE(base_quantity, quantity),
    remaining_quantity = CASE WHEN status IN ('CONFIRMED', 'CANCELLED') THEN 0 ELSE COALESCE(NULLIF(remaining_quantity, 0), quantity) END
WHERE base_quantity IS NULL OR (remaining_quantity = 0 AND status = 'PENDING');

-- 5. Tax Reserve 12-month tracking
ALTER TABLE tax_settings
  ADD COLUMN IF NOT EXISTS months_added INT UNSIGNED NOT NULL DEFAULT 0 AFTER accumulated_reserve,
  ADD COLUMN IF NOT EXISTS months_history_json LONGTEXT NULL AFTER months_added;

-- 6. Expenses category enum expanded with SALARY (preserving all historical rows)
ALTER TABLE expenses
  MODIFY COLUMN category ENUM('TRANSPORT', 'LOADING', 'RENT', 'UTILITIES', 'SALARY', 'OTHER') NOT NULL DEFAULT 'OTHER';
