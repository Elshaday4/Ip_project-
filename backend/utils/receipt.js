import crypto from 'node:crypto';

function dateStamp(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function hexSuffix(bytes = 3) {
  return crypto.randomBytes(bytes).toString('hex').toUpperCase();
}

export function generateReceiptNumber(date = new Date()) {
  return `SQF-${dateStamp(date)}-${hexSuffix(3)}`;
}

export function generateProductId(date = new Date()) {
  return `PRD-${dateStamp(date)}-${hexSuffix(3)}`;
}

export function generateBorrowId(date = new Date()) {
  return `BRW-${dateStamp(date)}-${hexSuffix(3)}`;
}

export function generateDebtCode(date = new Date()) {
  return `DBT-${dateStamp(date)}-${hexSuffix(3)}`;
}

export function generateProcurementCode(date = new Date()) {
  return `PRC-${dateStamp(date)}-${hexSuffix(3)}`;
}

export function generateDeliveryCode(date = new Date()) {
  return `DLV-${dateStamp(date)}-${hexSuffix(3)}`;
}

export function generateClosingCode(date = new Date()) {
  return `CLS-${dateStamp(date)}-${hexSuffix(3)}`;
}
