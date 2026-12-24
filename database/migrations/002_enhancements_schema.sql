-- Migration 002: SuqFlow 9 Feature Enhancements
-- Adds:
--   1. borrow_ids (Owner-issued customer Borrow IDs for credit eligibility)
--   2. procurement_requests (Owner purchase requests -> Supplier Manager confirm/mismatch)
--   3. daily_closings (Cashier & Supplier Manager daily closing submissions)
--   4. delivery_requests (Cashier sale -> Supplier Manager delivery confirmation)
--   5. Additional columns on sales & debts (preserving all existing data)
--   6. Expanded notifications.type ENUM

-- 1. Owner-issued Borrow IDs
CREATE TABLE IF NOT EXISTS borrow_ids (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  borrow_id VARCHAR(40) NOT NULL,
  customer_id INT UNSIGNED NOT NULL,
  status ENUM('ACTIVE', 'INACTIVE', 'REVOKED') NOT NULL DEFAULT 'ACTIVE',
  issued_by INT UNSIGNED NOT NULL,
  notes VARCHAR(255) NULL,
  issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_borrow_ids_code (borrow_id),
  KEY idx_borrow_ids_customer (customer_id),
  KEY idx_borrow_ids_status (status),
  CONSTRAINT fk_borrow_ids_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE RESTRICT,
  CONSTRAINT fk_borrow_ids_issuer FOREIGN KEY (issued_by) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Owner Procurement / Purchase Requests
CREATE TABLE IF NOT EXISTS procurement_requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_code VARCHAR(40) NOT NULL,
  product_id INT UNSIGNED NULL,
  is_new_product TINYINT(1) NOT NULL DEFAULT 0,
  product_name VARCHAR(160) NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT 'General',
  unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
  selling_price DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  reorder_level DECIMAL(12, 3) NOT NULL DEFAULT 5.000,
  description TEXT NULL,
  supplier_id INT UNSIGNED NULL,
  quantity DECIMAL(12, 3) NOT NULL,
  purchase_cost DECIMAL(12, 2) NOT NULL,
  transport_expense DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  loading_expense DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  other_expense DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  total_acquisition_cost DECIMAL(12, 2) NOT NULL,
  purchase_date DATE NOT NULL,
  status ENUM('PENDING', 'MISMATCH', 'CONFIRMED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  mismatch_reason VARCHAR(255) NULL,
  mismatch_reported_at DATETIME NULL,
  mismatch_reported_by INT UNSIGNED NULL,
  confirmed_by INT UNSIGNED NULL,
  confirmed_at DATETIME NULL,
  inventory_movement_id INT UNSIGNED NULL,
  requested_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_procurement_code (request_code),
  KEY idx_procurement_status (status),
  KEY idx_procurement_product (product_id),
  KEY idx_procurement_supplier (supplier_id),
  KEY idx_procurement_date (purchase_date),
  CONSTRAINT fk_procurement_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE SET NULL,
  CONSTRAINT fk_procurement_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers (id) ON DELETE SET NULL,
  CONSTRAINT fk_procurement_requester FOREIGN KEY (requested_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_procurement_mismatch_by FOREIGN KEY (mismatch_reported_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_procurement_confirmed_by FOREIGN KEY (confirmed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Daily Closing Submissions (Cashier & Supplier Manager -> Owner)
CREATE TABLE IF NOT EXISTS daily_closings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  closing_code VARCHAR(40) NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  role ENUM('CASHIER', 'SUPPLIER_MANAGER') NOT NULL,
  closing_date DATE NOT NULL,
  summary_json LONGTEXT NOT NULL,
  report_filename VARCHAR(180) NOT NULL,
  status ENUM('SUBMITTED', 'REVIEWED') NOT NULL DEFAULT 'SUBMITTED',
  notes VARCHAR(255) NULL,
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_daily_closings_code (closing_code),
  UNIQUE KEY uq_daily_closings_user_date (user_id, closing_date),
  KEY idx_daily_closings_role (role),
  KEY idx_daily_closings_date (closing_date),
  CONSTRAINT fk_daily_closings_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Delivery Requests (Cashier Sale -> Supplier Manager Handover Confirmation)
CREATE TABLE IF NOT EXISTS delivery_requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  delivery_code VARCHAR(40) NOT NULL,
  sale_id INT UNSIGNED NOT NULL,
  receipt_number VARCHAR(40) NOT NULL,
  customer_name VARCHAR(150) NOT NULL DEFAULT 'Walk-in Customer',
  cashier_id INT UNSIGNED NOT NULL,
  status ENUM('PENDING', 'PREPARING', 'READY_FOR_CUSTOMER', 'DELIVERED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  confirmed_by INT UNSIGNED NULL,
  confirmed_at DATETIME NULL,
  notes VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_delivery_code (delivery_code),
  UNIQUE KEY uq_delivery_sale (sale_id),
  KEY idx_delivery_status (status),
  KEY idx_delivery_cashier (cashier_id),
  CONSTRAINT fk_delivery_sale FOREIGN KEY (sale_id) REFERENCES sales (id) ON DELETE CASCADE,
  CONSTRAINT fk_delivery_cashier FOREIGN KEY (cashier_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_delivery_confirmed_by FOREIGN KEY (confirmed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Additive columns on sales & debts (preserving existing data)
ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS customer_name VARCHAR(150) NULL AFTER cashier_id;

ALTER TABLE debts
  ADD COLUMN IF NOT EXISTS customer_borrow_id_id INT UNSIGNED NULL AFTER payment_allocation_id,
  ADD COLUMN IF NOT EXISTS issued_borrow_code VARCHAR(40) NULL AFTER customer_borrow_id_id;

-- 6. Expand notifications.type ENUM
ALTER TABLE notifications
  MODIFY COLUMN type ENUM(
    'LOW_STOCK',
    'SALE_COMPLETED',
    'SALE_CANCELLED',
    'PRODUCT_REQUEST',
    'PRODUCT_IN',
    'PRODUCT_OUT',
    'DEBT_REPAYMENT',
    'SYSTEM',
    'PROCUREMENT_REQUEST',
    'PROCUREMENT_MISMATCH',
    'PROCUREMENT_CONFIRMED',
    'DELIVERY_REQUEST',
    'DELIVERY_CONFIRMED',
    'DAILY_CLOSING'
  ) NOT NULL DEFAULT 'SYSTEM';
