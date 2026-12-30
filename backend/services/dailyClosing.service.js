import { query } from '../config/db.js';
import * as dailyClosingModel from '../models/dailyClosing.model.js';
import { conflict, forbidden, notFound } from '../utils/AppError.js';
import { roundMoney } from '../utils/money.js';
import { generateClosingCode } from '../utils/receipt.js';
import { AUDIT_ACTIONS, ROLES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { createNotification } from './notification.service.js';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export async function buildCashierClosingSummary(user, closingDate = todayIso()) {
  const sales = await query(
    `SELECT s.id, s.receipt_number, s.customer_name, s.total_amount, s.payment_mode, s.status, s.created_at,
            COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.sale_id = s.id AND pa.method = 'CASH' AND pa.status = 'COMPLETED'), 0) AS cash_amount,
            COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.sale_id = s.id AND pa.method = 'BANK' AND pa.status = 'COMPLETED'), 0) AS bank_amount,
            COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.sale_id = s.id AND pa.method = 'BORROW' AND pa.status = 'COMPLETED'), 0) AS borrow_amount
     FROM sales s
     WHERE s.cashier_id = ? AND DATE(s.created_at) = ?
     ORDER BY s.created_at ASC, s.id ASC`,
    [user.id, closingDate]
  );

  const itemsSold = await query(
    `SELECT si.sale_id, s.receipt_number, si.product_id, p.sku AS product_sku, si.product_name, si.quantity, si.unit_price, si.subtotal
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     LEFT JOIN products p ON p.id = si.product_id
     WHERE s.cashier_id = ? AND DATE(s.created_at) = ? AND s.status = 'COMPLETED'
     ORDER BY s.id ASC, si.id ASC`,
    [user.id, closingDate]
  );

  const repayments = await query(
    `SELECT dr.id, d.borrow_id AS debt_code, d.issued_borrow_code, c.full_name AS customer_name, dr.amount, dr.method, dr.created_at
     FROM debt_repayments dr
     JOIN debts d ON d.id = dr.debt_id
     JOIN customers c ON c.id = dr.customer_id
     WHERE dr.received_by = ? AND DATE(dr.created_at) = ?
     ORDER BY dr.created_at ASC`,
    [user.id, closingDate]
  );

  const completed = sales.filter((s) => s.status === 'COMPLETED');
  const cancelled = sales.filter((s) => s.status === 'CANCELLED');

  const debtRepaymentsTotal = roundMoney(repayments.reduce((a, r) => a + Number(r.amount || 0), 0));
  const borrowSalesGross = roundMoney(completed.reduce((a, s) => a + Number(s.borrow_amount || 0), 0));

  const totals = {
    total_sales: roundMoney(completed.reduce((a, s) => a + Number(s.total_amount || 0), 0)),
    cash_sales: roundMoney(completed.reduce((a, s) => a + Number(s.cash_amount || 0), 0)),
    bank_sales: roundMoney(completed.reduce((a, s) => a + Number(s.bank_amount || 0), 0)),
    borrow_sales_gross: borrowSalesGross,
    borrow_sales: Math.max(0, roundMoney(borrowSalesGross - debtRepaymentsTotal)),
    multiple_payment_count: completed.filter((s) => s.payment_mode === 'MULTIPLE').length,
    completed_count: completed.length,
    cancelled_count: cancelled.length,
    debt_repayments_total: debtRepaymentsTotal,
    debt_repayments_count: repayments.length,
  };

  return {
    role: ROLES.CASHIER,
    user_id: user.id,
    user_name: user.full_name,
    closing_date: closingDate,
    generated_at: new Date().toISOString(),
    totals,
    transactions: sales,
    products_sold: itemsSold,
    debt_repayments: repayments,
  };
}

export async function buildSupplierClosingSummary(user, closingDate = todayIso()) {
  const movements = await query(
    `SELECT im.id, im.movement_type, im.product_id, p.sku AS product_sku, p.name AS product_name,
            im.quantity, im.unit_cost, im.total_acquisition_cost, im.reason, im.movement_date, im.reference_type, im.reference_id, im.created_at
     FROM inventory_movements im
     JOIN products p ON p.id = im.product_id
     WHERE im.performed_by = ? AND im.movement_date = ?
     ORDER BY im.created_at ASC`,
    [user.id, closingDate]
  );

  const procurements = await query(
    `SELECT id, request_code, product_name, quantity, purchase_cost, total_acquisition_cost, status, mismatch_reason, confirmed_at, mismatch_reported_at
     FROM procurement_requests
     WHERE (confirmed_by = ? AND DATE(confirmed_at) = ?)
        OR (mismatch_reported_by = ? AND DATE(mismatch_reported_at) = ?)`,
    [user.id, closingDate, user.id, closingDate]
  );

  const fulfilledRequests = await query(
    `SELECT id, product_name, requested_quantity, unit, status, handled_at
     FROM product_requests
     WHERE handled_by = ? AND DATE(handled_at) = ? AND status = 'FULFILLED'`,
    [user.id, closingDate]
  );

  const productIn = movements.filter((m) => m.movement_type === 'PRODUCT_IN');
  const productOut = movements.filter((m) => m.movement_type === 'PRODUCT_OUT');
  const confirmed = procurements.filter((p) => p.status === 'CONFIRMED');
  const mismatches = procurements.filter((p) => p.status === 'MISMATCH');

  return {
    role: ROLES.SUPPLIER_MANAGER,
    user_id: user.id,
    user_name: user.full_name,
    closing_date: closingDate,
    generated_at: new Date().toISOString(),
    totals: {
      product_in_count: productIn.length,
      product_in_quantity: roundMoney(productIn.reduce((a, m) => a + Number(m.quantity || 0), 0)),
      product_in_cost: roundMoney(productIn.reduce((a, m) => a + Number(m.total_acquisition_cost || 0), 0)),
      product_out_count: productOut.length,
      product_out_quantity: roundMoney(productOut.reduce((a, m) => a + Number(m.quantity || 0), 0)),
      procurement_confirmed_count: confirmed.length,
      procurement_mismatch_count: mismatches.length,
      requests_fulfilled_count: fulfilledRequests.length,
    },
    movements,
    procurements,
    requests_fulfilled: fulfilledRequests,
  };
}

export async function previewDailyClosing(user, closingDate = todayIso()) {
  const existing = await dailyClosingModel.findByUserAndDate(user.id, closingDate);
  const summary =
    user.role === ROLES.SUPPLIER_MANAGER
      ? await buildSupplierClosingSummary(user, closingDate)
      : await buildCashierClosingSummary(user, closingDate);

  return {
    closing_date: closingDate,
    already_submitted: Boolean(existing),
    existing_submission: existing,
    summary,
  };
}

export async function submitDailyClosing(user, payload = {}, meta = {}) {
  if (user.role !== ROLES.CASHIER && user.role !== ROLES.SUPPLIER_MANAGER) {
    throw forbidden('Only Cashiers and Supplier Managers submit daily closing reports');
  }

  const closingDate = payload.closing_date ? String(payload.closing_date).slice(0, 10) : todayIso();
  const existing = await dailyClosingModel.findByUserAndDate(user.id, closingDate);
  if (existing) {
    throw conflict(
      `Daily closing report for ${closingDate} has already been submitted (${existing.closing_code})`,
      'ALREADY_SUBMITTED'
    );
  }

  const summary =
    user.role === ROLES.SUPPLIER_MANAGER
      ? await buildSupplierClosingSummary(user, closingDate)
      : await buildCashierClosingSummary(user, closingDate);

  const closingCode = generateClosingCode();
  const filename = `suqflow-closing-${user.role.toLowerCase()}-${user.username}-${closingDate}.csv`;

  const record = await dailyClosingModel.create({
    closing_code: closingCode,
    user_id: user.id,
    role: user.role,
    closing_date: closingDate,
    summary,
    report_filename: filename,
    notes: payload.notes ? String(payload.notes).trim() : null,
  });

  await createNotification({
    target_role: ROLES.OWNER,
    type: 'DAILY_CLOSING',
    title: `Daily Closing: ${user.full_name} (${user.role})`,
    message: `${user.full_name} submitted closing report ${closingCode} for ${closingDate}.`,
    reference_type: 'daily_closing',
    reference_id: record.id,
  });

  await recordAudit({
    userId: user.id,
    action: AUDIT_ACTIONS.DAILY_CLOSING_SUBMIT,
    entityType: 'daily_closing',
    entityId: record.id,
    metadata: { closing_code: closingCode, closing_date: closingDate, role: user.role },
    ...meta,
  });

  return record;
}

export async function listDailyClosings(filters, pagination, actor) {
  const effective = { ...filters };
  if (actor.role !== ROLES.OWNER) {
    effective.userId = actor.id;
  }
  return dailyClosingModel.findAll({ ...effective, ...pagination });
}

export async function getDailyClosingById(id, actor) {
  const record = await dailyClosingModel.findById(id);
  if (!record) throw notFound('Daily closing report not found');
  if (actor.role !== ROLES.OWNER && record.user_id !== actor.id) {
    throw forbidden('You can only view your own closing reports');
  }
  return record;
}

function csvCell(value) {
  const str = String(value ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

export function formatClosingAsCsv(record) {
  const s = record.summary || {};
  const lines = [
    ['Report Code', record.closing_code],
    ['Role', record.role],
    ['Submitted By', record.user_name],
    ['Closing Date', record.closing_date],
    ['Submitted At', record.submitted_at],
    [],
    ['SUMMARY TOTALS'],
  ];

  Object.entries(s.totals || {}).forEach(([k, v]) => {
    lines.push([k, v]);
  });

  lines.push([]);
  if (record.role === ROLES.CASHIER) {
    lines.push(['TRANSACTIONS']);
    lines.push(['Receipt', 'Customer', 'Mode', 'Status', 'Total', 'Cash', 'Bank', 'Borrow', 'Date']);
    (s.transactions || []).forEach((t) => {
      lines.push([
        t.receipt_number,
        t.customer_name || 'Walk-in',
        t.payment_mode,
        t.status,
        t.total_amount,
        t.cash_amount,
        t.bank_amount,
        t.borrow_amount,
        t.created_at,
      ]);
    });
    lines.push([]);
    lines.push(['PRODUCTS SOLD']);
    lines.push(['Receipt', 'Product ID', 'Product Name', 'Qty', 'Unit Price', 'Subtotal']);
    (s.products_sold || []).forEach((p) => {
      lines.push([p.receipt_number, p.product_sku, p.product_name, p.quantity, p.unit_price, p.subtotal]);
    });
  } else {
    lines.push(['INVENTORY MOVEMENTS']);
    lines.push(['Date', 'Type', 'Product ID', 'Product Name', 'Qty', 'Unit Cost', 'Total Cost', 'Reason']);
    (s.movements || []).forEach((m) => {
      lines.push([
        m.movement_date,
        m.movement_type,
        m.product_sku,
        m.product_name,
        m.quantity,
        m.unit_cost,
        m.total_acquisition_cost,
        m.reason,
      ]);
    });
  }

  return lines.map((row) => row.map(csvCell).join(',')).join('\r\n');
}
