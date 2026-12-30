import crypto from 'node:crypto';
import * as creditPurchaseModel from '../models/creditPurchase.model.js';
import { badRequest } from '../utils/AppError.js';
import { roundMoney, roundQty } from '../utils/money.js';
import { ROLES } from '../config/constants.js';
import { createNotification } from './notification.service.js';

function generateCreditCode() {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const s = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `CRP-${d}-${s}`;
}

export async function listCreditPurchases(filters, pagination) {
  return creditPurchaseModel.findAll({ ...filters, ...pagination });
}

export async function lookupCreditByFan(rawFan) {
  const cleanFan = String(rawFan || '').replace(/[\s-]/g, '');
  if (!/^\d{16}$/.test(cleanFan)) {
    throw badRequest('FAN (National ID) must be exactly 16 digits', null, 'INVALID_FAN');
  }

  const { cpRows, custRows } = await creditPurchaseModel.findByFan(cleanFan);
  if (!cpRows.length && !custRows.length) {
    return { found: false, buyer_fan: cleanFan, total_purchases: 0, total_owed: 0 };
  }

  const latest = cpRows[0] || {};
  const cust = custRows[0] || {};
  const notesStr = String(latest.notes || '');
  const phoneMatch = notesStr.match(/Phone:\s*([^|]+)/i);
  const addrMatch = notesStr.match(/Address:\s*([^|]+)/i);
  const totalOwed = roundMoney(
    cpRows
      .filter((r) => r.status !== 'PAID' && r.status !== 'CLOSED')
      .reduce((sum, r) => sum + Number(r.amount_owed || 0), 0)
  );

  return {
    found: true,
    buyer_fan: cleanFan,
    buyer_name: latest.buyer_name || cust.full_name || '',
    buyer_phone: (phoneMatch ? phoneMatch[1].trim() : '') || cust.phone || '',
    buyer_address: (addrMatch ? addrMatch[1].trim() : '') || cust.address || '',
    total_purchases: cpRows.length,
    total_owed: totalOwed,
  };
}

export async function createCreditPurchase(payload, actor) {
  const buyerName = String(payload.buyer_name).trim();
  const buyerFan = String(payload.buyer_fan).trim();
  const productName = String(payload.product_name).trim();
  const qty = roundQty(payload.quantity);
  const unitPrice = roundMoney(payload.unit_price);
  const totalAmount = roundMoney(qty * unitPrice);
  const creditCode = generateCreditCode();

  const insertId = await creditPurchaseModel.create({
    credit_code: creditCode,
    buyer_name: buyerName,
    buyer_fan: buyerFan,
    product_name: productName,
    quantity: qty,
    unit_price: unitPrice,
    total_amount: totalAmount,
    amount_owed: totalAmount,
    notes: payload.notes ? String(payload.notes).trim() : null,
    recorded_by: actor.id,
  });

  const record = await creditPurchaseModel.findById(insertId);

  await createNotification({
    target_role: ROLES.OWNER,
    type: 'SYSTEM',
    title: `New Credit Purchase: ${buyerName}`,
    message: `${actor.full_name} recorded ${qty} × ${productName} (${totalAmount.toFixed(2)} ETB owed) for ${buyerName} (FAN: ${buyerFan}).`,
    reference_type: 'credit_purchase',
    reference_id: insertId,
  });

  return record;
}
