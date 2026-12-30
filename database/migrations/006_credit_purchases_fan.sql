-- Migration 006: Credit Purchases with National ID FAN
-- Additive & idempotent. Preserves all existing tables and data.

CREATE TABLE IF NOT EXISTS credit_purchases (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  credit_code VARCHAR(40) NOT NULL,
  buyer_name VARCHAR(150) NOT NULL,
  buyer_fan VARCHAR(60) NOT NULL,
  product_name VARCHAR(160) NOT NULL,
  quantity DECIMAL(12, 3) NOT NULL,
  unit_price DECIMAL(12, 2) NOT NULL,
  total_amount DECIMAL(12, 2) NOT NULL,
  amount_paid DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  amount_owed DECIMAL(12, 2) NOT NULL,
  status ENUM('OPEN', 'PARTIAL', 'PAID') NOT NULL DEFAULT 'OPEN',
  notes VARCHAR(255) NULL,
  recorded_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_credit_purchases_code (credit_code),
  KEY idx_credit_purchases_fan (buyer_fan),
  KEY idx_credit_purchases_buyer (buyer_name),
  KEY idx_credit_purchases_status (status),
  KEY idx_credit_purchases_created (created_at),
  CONSTRAINT fk_credit_purchases_user FOREIGN KEY (recorded_by) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
