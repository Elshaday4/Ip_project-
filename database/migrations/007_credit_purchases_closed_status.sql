-- Migration 007: Allow CLOSED status on credit_purchases when linked sales are cancelled
-- Additive & idempotent. Preserves all existing data.

ALTER TABLE credit_purchases
  MODIFY COLUMN status ENUM('OPEN', 'PARTIAL', 'PAID', 'CLOSED') NOT NULL DEFAULT 'OPEN';
