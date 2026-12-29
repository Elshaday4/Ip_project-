import { query } from '../config/db.js';
import * as borrowIdModel from '../models/borrowId.model.js';
import * as customerModel from '../models/customer.model.js';
import { badRequest, conflict, notFound } from '../utils/AppError.js';
import { roundMoney } from '../utils/money.js';
import { generateBorrowId } from '../utils/receipt.js';
import { AUDIT_ACTIONS, ROLES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { createNotification } from './notification.service.js';

export async function listBorrowIds(filters, pagination) {
  return borrowIdModel.findAll({ ...filters, ...pagination });
}

export async function getBorrowIdById(id) {
  const record = await borrowIdModel.findById(id);
  if (!record) throw notFound('Borrow ID not found');
  return record;
}

export async function issueBorrowId(payload, actor, meta = {}) {
  const customer = await customerModel.findById(payload.customer_id);
  if (!customer || !customer.is_active) {
    throw badRequest('Selected customer does not exist or is inactive');
  }

  // Prevent duplicate active Borrow IDs for the same customer
  const existingList = await borrowIdModel.findAll({ customerId: customer.id, status: 'ACTIVE', limit: 1, offset: 0 });
  if (existingList.rows.length > 0 && !payload.allow_duplicate) {
    throw conflict(
      `Customer ${customer.full_name} already has an active Borrow ID (${existingList.rows[0].borrow_id})`,
      'ACTIVE_BORROW_ID_EXISTS'
    );
  }

  let code = generateBorrowId();
  for (let i = 0; i < 5; i++) {
    const existing = await borrowIdModel.findByCode(code);
    if (!existing) break;
    code = generateBorrowId();
  }

  const record = await borrowIdModel.create({
    borrow_id: code,
    customer_id: customer.id,
    credit_limit: payload.credit_limit !== undefined ? roundMoney(payload.credit_limit) : 5000,
    issued_by: actor.id,
    notes: payload.notes ? String(payload.notes).trim() : null,
    eligibility_reason: payload.eligibility_reason ? String(payload.eligibility_reason).trim() : 'Issued by Owner',
  });

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.BORROW_ID_ISSUE,
    entityType: 'borrow_id',
    entityId: record.id,
    metadata: { borrow_id: record.borrow_id, customer_id: customer.id, customer_name: customer.full_name, credit_limit: record.credit_limit },
    ...meta,
  });

  return record;
}

export async function updateBorrowIdStatus(id, payload, actor, meta = {}) {
  const existing = await borrowIdModel.findById(id);
  if (!existing) throw notFound('Borrow ID not found');

  if (existing.status === 'REVOKED' && payload.status !== 'REVOKED') {
    throw badRequest(
      'A revoked Credit ID is permanently disabled and cannot be reactivated. Issue a new Credit ID if needed.',
      null,
      'BORROW_ID_REVOKED'
    );
  }

  const updated = await borrowIdModel.updateStatus(
    id,
    payload.status,
    payload.notes !== undefined ? (payload.notes ? String(payload.notes).trim() : null) : undefined,
    payload.credit_limit !== undefined ? roundMoney(payload.credit_limit) : undefined
  );

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.BORROW_ID_STATUS_CHANGE,
    entityType: 'borrow_id',
    entityId: id,
    metadata: { borrow_id: existing.borrow_id, from: existing.status, to: payload.status, credit_limit: updated.credit_limit },
    ...meta,
  });

  return updated;
}

/**
 * Predicts customer credit/borrow eligibility from real completed sales history
 * (never uses cancelled sales and never generates fake/random scores).
 */
export async function getEligibleCandidates(config = {}) {
  const minPurchases = Math.max(1, Number(config.min_purchases ?? 3));
  const minTotalSpent = Math.max(0, Number(config.min_total_spent ?? 500));
  const maxDaysSinceLast = Math.max(1, Number(config.max_days_since_last ?? 60));

  const customersRes = await customerModel.findAll({ isActive: 'true', limit: 200, offset: 0 });
  const customers = customersRes.rows || [];

  const activeBorrowRes = await borrowIdModel.findAll({ status: 'ACTIVE', limit: 200, offset: 0 });
  const activeByCustomer = new Map(activeBorrowRes.rows.map((b) => [Number(b.customer_id), b]));

  const completedSales = await query(
    `SELECT s.id, s.customer_name, s.total_amount, s.created_at,
            (SELECT pa.customer_id FROM payment_allocations pa WHERE pa.sale_id = s.id AND pa.customer_id IS NOT NULL LIMIT 1) AS linked_customer_id
     FROM sales s
     WHERE s.status = 'COMPLETED'`
  );

  const debts = await query(
    `SELECT customer_id, status, principal_amount, amount_paid, outstanding_balance
     FROM debts`
  );

  const now = Date.now();
  const candidates = [];

  for (const c of customers) {
    const custSales = completedSales.filter(
      (s) =>
        Number(s.linked_customer_id) === Number(c.id) ||
        (s.customer_name && s.customer_name.trim().toLowerCase() === c.full_name.trim().toLowerCase())
    );
    const count = custSales.length;
    const totalSpent = roundMoney(custSales.reduce((acc, s) => acc + Number(s.total_amount || 0), 0));
    const latestMs = custSales.reduce((max, s) => Math.max(max, new Date(s.created_at).getTime() || 0), 0);
    const daysSinceLast = latestMs ? Math.floor((now - latestMs) / (1000 * 60 * 60 * 24)) : null;

    const custDebts = debts.filter((d) => Number(d.customer_id) === Number(c.id) && d.status !== 'CANCELLED');
    const paidCount = custDebts.filter((d) => d.status === 'PAID').length;
    const openBalance = roundMoney(
      custDebts.filter((d) => d.status === 'OPEN' || d.status === 'PARTIAL').reduce((a, d) => a + Number(d.outstanding_balance || 0), 0)
    );

    // Deterministic eligibility score (0–100) from real DB history
    const freqScore = Math.min(40, count * 10);
    const spendScore = Math.min(35, Math.round((totalSpent / Math.max(1, minTotalSpent)) * 20));
    const recencyScore = daysSinceLast === null ? 0 : daysSinceLast <= 7 ? 15 : daysSinceLast <= 30 ? 10 : daysSinceLast <= maxDaysSinceLast ? 5 : 0;
    const repayBonus = paidCount > 0 ? Math.min(10, paidCount * 5) : 0;
    const score = Math.min(100, freqScore + spendScore + recencyScore + repayBonus);

    const qualifies = count >= minPurchases && totalSpent >= minTotalSpent && (daysSinceLast !== null && daysSinceLast <= maxDaysSinceLast);
    const existingBorrow = activeByCustomer.get(Number(c.id)) || null;
    const suggestedLimit = roundMoney(Math.max(1000, Math.min(50000, Math.round((totalSpent * 0.5) / 500) * 500)));

    const reasonParts = [];
    if (count > 0) reasonParts.push(`${count} completed purchase(s)`);
    reasonParts.push(`total spent ${totalSpent.toFixed(2)} ETB`);
    if (daysSinceLast !== null) reasonParts.push(`last purchase ${daysSinceLast} day(s) ago`);
    if (paidCount > 0) reasonParts.push(`${paidCount} repaid debt(s)`);

    candidates.push({
      customer_id: c.id,
      customer_name: c.full_name,
      customer_phone: c.phone,
      completed_purchases: count,
      total_spent: totalSpent,
      days_since_last_purchase: daysSinceLast,
      repaid_debts: paidCount,
      outstanding_debt: openBalance,
      eligibility_score: score,
      qualifies,
      already_has_active_id: Boolean(existingBorrow),
      active_borrow_id: existingBorrow ? existingBorrow.borrow_id : null,
      suggested_credit_limit: suggestedLimit,
      reason: reasonParts.join(', '),
    });
  }

  candidates.sort((a, b) => b.eligibility_score - a.eligibility_score || b.total_spent - a.total_spent);
  return {
    criteria: { min_purchases: minPurchases, min_total_spent: minTotalSpent, max_days_since_last: maxDaysSinceLast },
    candidates,
  };
}

/**
 * Evaluates real purchase history, auto-issues Borrow IDs for newly eligible customers,
 * and notifies the Owner.
 */
export async function autoEvaluateAndIssueBorrowIds(config, actor, meta = {}) {
  const { criteria, candidates } = await getEligibleCandidates(config);
  const newlyIssued = [];

  for (const cand of candidates) {
    if (!cand.qualifies || cand.already_has_active_id) continue;
    const creditLimit = config.credit_limit ? roundMoney(config.credit_limit) : cand.suggested_credit_limit;
    const record = await issueBorrowId(
      {
        customer_id: cand.customer_id,
        credit_limit: creditLimit,
        eligibility_reason: `Auto-qualified (${cand.eligibility_score}/100): ${cand.reason}`,
        notes: 'Generated from purchase history prediction',
      },
      actor,
      meta
    );

    await createNotification({
      target_role: ROLES.OWNER,
      type: 'BORROW_ELIGIBLE',
      title: `Customer Eligible for Credit: ${cand.customer_name}`,
      message: `${cand.customer_name} qualified (${cand.reason}) and received Credit ID ${record.borrow_id} with limit ${creditLimit.toFixed(2)} ETB.`,
      reference_type: 'borrow_id',
      reference_id: record.id,
    });

    newlyIssued.push({ ...record, reason: cand.reason, eligibility_score: cand.eligibility_score });
  }

  return { criteria, issued_count: newlyIssued.length, issued: newlyIssued };
}

/**
 * Validates an Owner-issued Borrow ID for credit sales.
 * Rejects missing, unknown, inactive, revoked, or inactive-customer Borrow IDs.
 */
export async function validateBorrowIdCode(rawCode, connection = null) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    throw badRequest('Borrow ID is required for credit sales', null, 'BORROW_ID_REQUIRED');
  }

  const record = await borrowIdModel.findByCode(code, connection);
  if (!record) {
    throw badRequest(`Invalid Borrow ID: ${code} was not issued by the Owner`, null, 'INVALID_BORROW_ID');
  }
  if (record.status !== 'ACTIVE') {
    throw badRequest(
      `Borrow ID ${code} is ${record.status} and cannot be used for credit sales`,
      null,
      'BORROW_ID_NOT_ACTIVE'
    );
  }
  if (!record.customer_is_active) {
    throw badRequest(
      `Customer associated with Borrow ID ${code} is inactive`,
      null,
      'CUSTOMER_INACTIVE'
    );
  }

  return record;
}
