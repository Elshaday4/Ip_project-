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

export function generateVariantCode(date = new Date()) {
  return `VAR-${dateStamp(date)}-${hexSuffix(3)}`;
}

/**
 * Generates a unique EAN-13-like numeric barcode with internal prefix '200'.
 * Uses cryptographically random digits so every package variant has a distinct barcode.
 */
export function generateBarcode() {
  const num = String(crypto.randomInt(100000000, 999999999));
  const base12 = `200${num}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(base12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return `${base12}${check}`;
}
