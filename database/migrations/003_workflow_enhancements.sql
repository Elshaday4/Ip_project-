-- Migration 003: SuqFlow 17-Point Workflow Enhancements
-- Additive and non-destructive — preserves all existing data and historical records.

-- 1. Annual Tax Savings Reserve settings (kept completely separate from profit/expenses)
CREATE TABLE IF NOT EXISTS tax_settings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  annual_tax DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  monthly_reserve DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  accumulated_reserve DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_tax_settings_user FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Procurement enhancements: Company Name, Batch Code (multi-item requests), Cost Per Unit, Buy Cost Total
ALTER TABLE procurement_requests
  ADD COLUMN IF NOT EXISTS company_name VARCHAR(160) NULL AFTER supplier_id,
  ADD COLUMN IF NOT EXISTS batch_code VARCHAR(40) NULL AFTER request_code,
  ADD COLUMN IF NOT EXISTS buy_cost_total DECIMAL(12, 2) NULL AFTER purchase_cost,
  ADD COLUMN IF NOT EXISTS cost_per_unit DECIMAL(12, 2) NOT NULL DEFAULT 0.00 AFTER total_acquisition_cost;

-- Backfill company_name from linked suppliers where missing
UPDATE procurement_requests pr
LEFT JOIN suppliers s ON s.id = pr.supplier_id
SET pr.company_name = COALESCE(pr.company_name, s.name)
WHERE pr.company_name IS NULL AND s.name IS NOT NULL;

-- Backfill cost_per_unit where zero
UPDATE procurement_requests
SET cost_per_unit = CASE WHEN quantity > 0 THEN ROUND(total_acquisition_cost / quantity, 2) ELSE purchase_cost END
WHERE cost_per_unit = 0;

-- 3. Borrow ID credit limit & prediction eligibility reason
ALTER TABLE borrow_ids
  ADD COLUMN IF NOT EXISTS credit_limit DECIMAL(12, 2) NOT NULL DEFAULT 5000.00 AFTER status,
  ADD COLUMN IF NOT EXISTS eligibility_reason VARCHAR(255) NULL AFTER notes;

-- 4. Expand notifications.type ENUM for Borrow eligibility alerts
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
    'DAILY_CLOSING',
    'BORROW_ELIGIBLE'
  ) NOT NULL DEFAULT 'SYSTEM';
