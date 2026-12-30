-- SuqFlow (ሱቅፍሎው) — Normalized MySQL Database Schema
-- NOTE: This file is the legacy initial (Migration 001) snapshot only.
-- For a complete, up-to-date database setup, run: npm --workspace=backend run migrate
-- which executes all additive migrations in database/migrations/ (001 through 009).
-- Small Business Inventory and Sales Management System for Ethiopian Local Shops

CREATE DATABASE IF NOT EXISTS suqflow
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE suqflow;

-- ============================================================
-- 1. Schema Migrations
-- ============================================================
CREATE TABLE IF NOT EXISTS schema_migrations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  migration_name VARCHAR(255) NOT NULL,
  executed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_schema_migrations_name (migration_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 2. Users (OWNER, CASHIER, SUPPLIER_MANAGER)
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name VARCHAR(120) NOT NULL,
  username VARCHAR(60) NOT NULL,
  email VARCHAR(160) NULL,
  phone VARCHAR(30) NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('OWNER', 'CASHIER', 'SUPPLIER_MANAGER') NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  token_version INT UNSIGNED NOT NULL DEFAULT 0,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role),
  KEY idx_users_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 3. Suppliers
-- ============================================================
CREATE TABLE IF NOT EXISTS suppliers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(150) NOT NULL,
  contact_person VARCHAR(120) NULL,
  phone VARCHAR(30) NULL,
  email VARCHAR(160) NULL,
  address VARCHAR(255) NULL,
  notes TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_suppliers_name (name),
  KEY idx_suppliers_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 4. Products
-- ============================================================
CREATE TABLE IF NOT EXISTS products (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  sku VARCHAR(64) NOT NULL,
  barcode VARCHAR(64) NULL,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT 'General',
  unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
  cost_price DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  selling_price DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  stock_quantity DECIMAL(12, 3) NOT NULL DEFAULT 0.000,
  reorder_level DECIMAL(12, 3) NOT NULL DEFAULT 5.000,
  description TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_products_sku (sku),
  UNIQUE KEY uq_products_barcode (barcode),
  KEY idx_products_name (name),
  KEY idx_products_category (category),
  KEY idx_products_stock (stock_quantity, reorder_level),
  KEY idx_products_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 5. Customers
-- ============================================================
CREATE TABLE IF NOT EXISTS customers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(30) NULL,
  email VARCHAR(160) NULL,
  address VARCHAR(255) NULL,
  notes TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_customers_phone (phone),
  KEY idx_customers_name (full_name),
  KEY idx_customers_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 6. Sales
-- ============================================================
CREATE TABLE IF NOT EXISTS sales (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  receipt_number VARCHAR(40) NOT NULL,
  cashier_id INT UNSIGNED NOT NULL,
  subtotal DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  total_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  payment_mode ENUM('CASH', 'BANK', 'BORROW', 'MULTIPLE') NOT NULL,
  status ENUM('COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'COMPLETED',
  notes TEXT NULL,
  cancelled_by INT UNSIGNED NULL,
  cancelled_at DATETIME NULL,
  cancellation_reason VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sales_receipt (receipt_number),
  KEY idx_sales_cashier (cashier_id),
  KEY idx_sales_payment_mode (payment_mode),
  KEY idx_sales_status (status),
  KEY idx_sales_created (created_at),
  CONSTRAINT fk_sales_cashier FOREIGN KEY (cashier_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_sales_cancelled_by FOREIGN KEY (cancelled_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 7. Sale Items (Multi-Product Sales)
-- ============================================================
CREATE TABLE IF NOT EXISTS sale_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  sale_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  product_name VARCHAR(160) NOT NULL,
  unit_price DECIMAL(12, 2) NOT NULL,
  unit_cost DECIMAL(12, 2) NOT NULL,
  quantity DECIMAL(12, 3) NOT NULL,
  subtotal DECIMAL(12, 2) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_sale_items_sale (sale_id),
  KEY idx_sale_items_product (product_id),
  CONSTRAINT fk_sale_items_sale FOREIGN KEY (sale_id) REFERENCES sales (id) ON DELETE CASCADE,
  CONSTRAINT fk_sale_items_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 8. Payments
-- ============================================================
CREATE TABLE IF NOT EXISTS payments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  sale_id INT UNSIGNED NOT NULL,
  payment_mode ENUM('CASH', 'BANK', 'BORROW', 'MULTIPLE') NOT NULL,
  total_amount DECIMAL(12, 2) NOT NULL,
  status ENUM('COMPLETED', 'REVERSED') NOT NULL DEFAULT 'COMPLETED',
  received_by INT UNSIGNED NOT NULL,
  reversed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payments_sale (sale_id),
  KEY idx_payments_status (status),
  KEY idx_payments_mode (payment_mode),
  CONSTRAINT fk_payments_sale FOREIGN KEY (sale_id) REFERENCES sales (id) ON DELETE CASCADE,
  CONSTRAINT fk_payments_user FOREIGN KEY (received_by) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 9. Payment Allocations (Dynamic Split Payments & Multi-Customer Borrow)
-- ============================================================
CREATE TABLE IF NOT EXISTS payment_allocations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  payment_id INT UNSIGNED NOT NULL,
  sale_id INT UNSIGNED NOT NULL,
  method ENUM('CASH', 'BANK', 'BORROW') NOT NULL,
  amount DECIMAL(12, 2) NOT NULL,
  customer_id INT UNSIGNED NULL,
  reference_code VARCHAR(100) NULL,
  status ENUM('COMPLETED', 'REVERSED') NOT NULL DEFAULT 'COMPLETED',
  notes VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_allocations_payment (payment_id),
  KEY idx_allocations_sale (sale_id),
  KEY idx_allocations_method (method),
  KEY idx_allocations_customer (customer_id),
  KEY idx_allocations_status (status),
  CONSTRAINT fk_allocations_payment FOREIGN KEY (payment_id) REFERENCES payments (id) ON DELETE CASCADE,
  CONSTRAINT fk_allocations_sale FOREIGN KEY (sale_id) REFERENCES sales (id) ON DELETE CASCADE,
  CONSTRAINT fk_allocations_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 10. Debts (Unique Borrow ID per Borrow Allocation / Manual Borrow)
-- ============================================================
CREATE TABLE IF NOT EXISTS debts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  borrow_id VARCHAR(40) NOT NULL,
  customer_id INT UNSIGNED NOT NULL,
  sale_id INT UNSIGNED NULL,
  payment_allocation_id INT UNSIGNED NULL,
  principal_amount DECIMAL(12, 2) NOT NULL,
  amount_paid DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  outstanding_balance DECIMAL(12, 2) NOT NULL,
  status ENUM('OPEN', 'PARTIAL', 'PAID', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
  due_date DATE NULL,
  notes VARCHAR(255) NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_debts_borrow_id (borrow_id),
  KEY idx_debts_customer (customer_id),
  KEY idx_debts_sale (sale_id),
  KEY idx_debts_allocation (payment_allocation_id),
  KEY idx_debts_status (status),
  KEY idx_debts_due_date (due_date),
  CONSTRAINT fk_debts_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE RESTRICT,
  CONSTRAINT fk_debts_sale FOREIGN KEY (sale_id) REFERENCES sales (id) ON DELETE SET NULL,
  CONSTRAINT fk_debts_allocation FOREIGN KEY (payment_allocation_id) REFERENCES payment_allocations (id) ON DELETE SET NULL,
  CONSTRAINT fk_debts_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 11. Debt Repayments
-- ============================================================
CREATE TABLE IF NOT EXISTS debt_repayments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  debt_id INT UNSIGNED NOT NULL,
  customer_id INT UNSIGNED NOT NULL,
  amount DECIMAL(12, 2) NOT NULL,
  method ENUM('CASH', 'BANK') NOT NULL,
  reference_code VARCHAR(100) NULL,
  notes VARCHAR(255) NULL,
  received_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_debt_repayments_debt (debt_id),
  KEY idx_debt_repayments_customer (customer_id),
  KEY idx_debt_repayments_method (method),
  KEY idx_debt_repayments_created (created_at),
  CONSTRAINT fk_debt_repayments_debt FOREIGN KEY (debt_id) REFERENCES debts (id) ON DELETE CASCADE,
  CONSTRAINT fk_debt_repayments_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE RESTRICT,
  CONSTRAINT fk_debt_repayments_user FOREIGN KEY (received_by) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 12. Inventory Movements (Product IN, Product OUT, Sale, Sale Cancellation)
-- ============================================================
CREATE TABLE IF NOT EXISTS inventory_movements (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id INT UNSIGNED NOT NULL,
  movement_type ENUM('PRODUCT_IN', 'PRODUCT_OUT', 'SALE', 'SALE_CANCELLATION') NOT NULL,
  quantity DECIMAL(12, 3) NOT NULL,
  quantity_before DECIMAL(12, 3) NOT NULL,
  quantity_after DECIMAL(12, 3) NOT NULL,
  unit_cost DECIMAL(12, 2) NULL,
  transport_expense DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  loading_expense DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  other_expense DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  total_acquisition_cost DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  supplier_id INT UNSIGNED NULL,
  reason VARCHAR(255) NULL,
  damage_or_expiry_details VARCHAR(255) NULL,
  movement_date DATE NOT NULL,
  reference_type VARCHAR(40) NULL,
  reference_id INT UNSIGNED NULL,
  performed_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_inventory_product (product_id),
  KEY idx_inventory_supplier (supplier_id),
  KEY idx_inventory_type (movement_type),
  KEY idx_inventory_date (movement_date),
  KEY idx_inventory_ref (reference_type, reference_id),
  CONSTRAINT fk_inventory_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE RESTRICT,
  CONSTRAINT fk_inventory_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers (id) ON DELETE SET NULL,
  CONSTRAINT fk_inventory_user FOREIGN KEY (performed_by) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 13. Expenses
-- ============================================================
CREATE TABLE IF NOT EXISTS expenses (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category ENUM('TRANSPORT', 'LOADING', 'RENT', 'UTILITIES', 'OTHER') NOT NULL DEFAULT 'OTHER',
  title VARCHAR(160) NOT NULL,
  amount DECIMAL(12, 2) NOT NULL,
  payment_method ENUM('CASH', 'BANK') NOT NULL DEFAULT 'CASH',
  expense_date DATE NOT NULL,
  reference_code VARCHAR(100) NULL,
  reference_type VARCHAR(40) NULL,
  reference_id INT UNSIGNED NULL,
  notes TEXT NULL,
  recorded_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_expenses_category (category),
  KEY idx_expenses_date (expense_date),
  KEY idx_expenses_recorded_by (recorded_by),
  CONSTRAINT fk_expenses_user FOREIGN KEY (recorded_by) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 14. Notifications
-- ============================================================
CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  target_role ENUM('OWNER', 'CASHIER', 'SUPPLIER_MANAGER', 'ALL') NULL,
  type ENUM('LOW_STOCK', 'SALE_COMPLETED', 'SALE_CANCELLED', 'PRODUCT_REQUEST', 'PRODUCT_IN', 'PRODUCT_OUT', 'DEBT_REPAYMENT', 'SYSTEM') NOT NULL DEFAULT 'SYSTEM',
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  reference_type VARCHAR(40) NULL,
  reference_id INT UNSIGNED NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notifications_user (user_id, is_read),
  KEY idx_notifications_role (target_role, is_read),
  KEY idx_notifications_type (type),
  KEY idx_notifications_created (created_at),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 15. Audit Logs (Immutable for Ordinary Users)
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_logs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id INT UNSIGNED NULL,
  metadata JSON NULL,
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_user (user_id),
  KEY idx_audit_entity (entity_type, entity_id),
  KEY idx_audit_action (action),
  KEY idx_audit_created (created_at),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- 16. Product Requests (Unavailable Products Requested by Cashiers)
-- ============================================================
CREATE TABLE IF NOT EXISTS product_requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_name VARCHAR(160) NOT NULL,
  category VARCHAR(100) NULL,
  requested_quantity DECIMAL(12, 3) NOT NULL DEFAULT 1.000,
  unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
  notes TEXT NULL,
  status ENUM('PENDING', 'APPROVED', 'REJECTED', 'FULFILLED') NOT NULL DEFAULT 'PENDING',
  requested_by INT UNSIGNED NOT NULL,
  handled_by INT UNSIGNED NULL,
  handler_notes VARCHAR(255) NULL,
  handled_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_product_requests_status (status),
  KEY idx_product_requests_requester (requested_by),
  CONSTRAINT fk_product_requests_requester FOREIGN KEY (requested_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_product_requests_handler FOREIGN KEY (handled_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
