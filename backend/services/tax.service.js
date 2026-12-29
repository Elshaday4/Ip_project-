import { query } from '../config/db.js';
import { badRequest, conflict } from '../utils/AppError.js';
import { roundMoney } from '../utils/money.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';

const MAX_MONTHS = 12;

function parseMonthsHistory(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function getTaxSettings() {
  const rows = await query('SELECT * FROM tax_settings ORDER BY id ASC LIMIT 1');
  if (!rows[0]) {
    return {
      annual_tax: 0,
      monthly_tax_savings: 0,
      suggested_monthly_reserve: 0,
      accumulated_reserve: 0,
      months_added: 0,
      max_months: MAX_MONTHS,
      months_history: [],
      updated_at: null,
      note: 'Future tax reserve recommendation — NOT deducted from calculated profit.',
    };
  }
  const r = rows[0];
  const annual = roundMoney(r.annual_tax);
  const monthly = roundMoney(annual / 12);
  const monthsHistory = parseMonthsHistory(r.months_history_json);
  const monthsAdded = Math.min(MAX_MONTHS, Number(r.months_added ?? monthsHistory.length ?? 0));

  return {
    id: r.id,
    annual_tax: annual,
    monthly_tax_savings: monthly,
    suggested_monthly_reserve: monthly,
    accumulated_reserve: roundMoney(r.accumulated_reserve),
    months_added: monthsAdded,
    max_months: MAX_MONTHS,
    months_history: monthsHistory,
    all_months_completed: monthsAdded >= MAX_MONTHS,
    updated_at: r.updated_at,
    note: 'Future tax reserve recommendation — NOT deducted from calculated profit.',
  };
}

export async function saveTaxSettings(payload, actor, meta = {}) {
  const annualTax = roundMoney(payload.annual_tax);
  const monthlyReserve = roundMoney(annualTax / 12);
  const addReserve = payload.add_to_reserve ? roundMoney(payload.add_to_reserve) : 0;
  const monthKey = payload.month_key ? String(payload.month_key).trim() : null;

  const rows = await query('SELECT * FROM tax_settings ORDER BY id ASC LIMIT 1');
  const current = rows[0];
  let monthsHistory = parseMonthsHistory(current?.months_history_json);
  let monthsAdded = Number(current?.months_added ?? monthsHistory.length ?? 0);

  if (addReserve > 0) {
    if (monthsAdded >= MAX_MONTHS) {
      throw badRequest('All 12 months have already been added. You cannot add a 13th month.', null, 'MAX_MONTHS_REACHED');
    }
    const targetMonth = monthKey || `Month ${monthsAdded + 1}`;
    if (monthsHistory.includes(targetMonth)) {
      throw conflict(`Month "${targetMonth}" has already been added`, 'DUPLICATE_MONTH');
    }
    monthsHistory = [...monthsHistory, targetMonth];
    monthsAdded += 1;
  } else if (payload.months_added !== undefined) {
    const requested = Number(payload.months_added);
    if (requested > MAX_MONTHS) {
      throw badRequest('Cannot exceed 12 months', null, 'MAX_MONTHS_REACHED');
    }
    monthsAdded = Math.max(0, requested);
  }

  const accumulated = payload.accumulated_reserve !== undefined && !(addReserve > 0)
    ? roundMoney(payload.accumulated_reserve)
    : roundMoney(Number(current?.accumulated_reserve || 0) + addReserve);

  if (!current) {
    await query(
      `INSERT INTO tax_settings (annual_tax, monthly_reserve, accumulated_reserve, months_added, months_history_json, updated_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [annualTax, monthlyReserve, accumulated, monthsAdded, JSON.stringify(monthsHistory), actor.id]
    );
  } else {
    await query(
      `UPDATE tax_settings
       SET annual_tax = ?, monthly_reserve = ?, accumulated_reserve = ?, months_added = ?, months_history_json = ?, updated_by = ?
       WHERE id = ?`,
      [annualTax, monthlyReserve, accumulated, monthsAdded, JSON.stringify(monthsHistory), actor.id, current.id]
    );
  }

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.TAX_SETTINGS_UPDATE,
    entityType: 'tax_settings',
    entityId: current?.id || 1,
    metadata: {
      annual_tax: annualTax,
      monthly_reserve: monthlyReserve,
      accumulated_reserve: accumulated,
      months_added: monthsAdded,
    },
    ...meta,
  });

  return getTaxSettings();
}

export async function startNewTaxYear(actor, meta = {}) {
  const rows = await query('SELECT * FROM tax_settings ORDER BY id ASC LIMIT 1');
  const current = rows[0];

  if (!current) {
    await query(
      `INSERT INTO tax_settings (annual_tax, monthly_reserve, accumulated_reserve, months_added, months_history_json, updated_by)
       VALUES (0, 0, 0, 0, '[]', ?)`,
      [actor.id]
    );
  } else {
    await query(
      `UPDATE tax_settings
       SET accumulated_reserve = 0, months_added = 0, months_history_json = '[]', updated_by = ?
       WHERE id = ?`,
      [actor.id, current.id]
    );
  }

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.TAX_SETTINGS_UPDATE,
    entityType: 'tax_settings',
    entityId: current?.id || 1,
    metadata: {
      event: 'START_NEW_TAX_YEAR',
      previous_accumulated_reserve: roundMoney(current?.accumulated_reserve || 0),
      previous_months_added: Number(current?.months_added || 0),
    },
    ...meta,
  });

  return getTaxSettings();
}
