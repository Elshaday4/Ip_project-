/**
 * Stateful in-memory MySQL2-compatible mock pool for automated API testing.
 * Supports transactions (snapshot/rollback) so every service runs end-to-end
 * against real Express routes, middleware, controllers, services, and models.
 */
function nowIso() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function todayDate() {
  return new Date().toISOString().slice(0, 10);
}

function toDateOnly(val) {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function likeMatch(haystack, needle) {
  if (haystack === null || haystack === undefined) return false;
  const clean = String(needle).replace(/^%|%$/g, '').toLowerCase();
  return String(haystack).toLowerCase().includes(clean);
}

function cloneTables(tables) {
  return structuredClone(tables);
}

function createInitialState() {
  return {
    nextId: {
      users: 1,
      categories: 1,
      suppliers: 1,
      products: 1,
      customers: 1,
      inventory_movements: 1,
      sales: 1,
      sale_items: 1,
      sale_payments: 1,
      debts: 1,
      debt_payments: 1,
      expenses: 1,
      notifications: 1,
      audit_logs: 1,
    },
    tables: {
      users: [],
      categories: [],
      suppliers: [],
      products: [],
      customers: [],
      inventory_movements: [],
      sales: [],
      sale_items: [],
      sale_payments: [],
      debts: [],
      debt_payments: [],
      expenses: [],
      notifications: [],
      audit_logs: [],
    },
  };
}

function parseSetFields(sql, params) {
  const match = sql.match(/SET\s+([\s\S]+?)\s+WHERE/i);
  if (!match) return { updates: {}, remainingParams: params };
  const setPart = match[1];
  const assignments = setPart.split(',').map((s) => s.trim());
  const updates = {};
  let idx = 0;
  for (const assignment of assignments) {
    const [colRaw, valRaw] = assignment.split('=').map((s) => s.trim());
    const col = colRaw.replace(/^.*\./, '');
    if (valRaw === '?') {
      updates[col] = params[idx++];
    } else if (valRaw.toUpperCase() === 'NOW()') {
      updates[col] = nowIso();
    } else if (valRaw.startsWith("'") && valRaw.endsWith("'")) {
      updates[col] = valRaw.slice(1, -1);
    } else if (!Number.isNaN(Number(valRaw))) {
      updates[col] = Number(valRaw);
    }
  }
  return { updates, remainingParams: params.slice(idx) };
}

function safeUser(u) {
  if (!u) return null;
  const { password_hash: _ph, ...rest } = u;
  return rest;
}

export function createMockPool() {
  let state = createInitialState();

  function insertRow(table, data) {
    const id = state.nextId[table]++;
    const ts = nowIso();
    const row = { id, ...data };
    if (!('created_at' in row)) row.created_at = ts;
    if (!('updated_at' in row) && table !== 'inventory_movements' && table !== 'sale_items' && table !== 'sale_payments' && table !== 'debt_payments' && table !== 'notifications' && table !== 'audit_logs') {
      row.updated_at = ts;
    }
    state.tables[table].push(row);
    return { insertId: id, affectedRows: 1 };
  }

  function applyWhere(rows, sql, params) {
    const norm = sql.replace(/\s+/g, ' ').trim();
    const whereMatch = norm.match(/WHERE\s+([\s\S]+?)(?:\s+GROUP BY|\s+ORDER BY|\s+LIMIT|$)/i);
    if (!whereMatch) return rows;

    const whereText = whereMatch[1];
    let pIdx = 0;

    // Extract values in order of `?` tokens inside simple clauses
    const conditions = whereText.split(/\s+AND\s+/i).map((c) => c.trim());
    let result = [...rows];

    for (const cond of conditions) {
      if (/^\(.+\s+OR\s+.+\)$/i.test(cond)) {
        const inner = cond.slice(1, -1);
        const orParts = inner.split(/\s+OR\s+/i).map((s) => s.trim());
        const orParams = [];
        const paramCount = (inner.match(/\?/g) || []).length;
        for (let i = 0; i < paramCount; i++) {
          orParams.push(params[pIdx++]);
        }
        result = result.filter((row) => {
          let localIdx = 0;
          return orParts.some((part) => {
            if (part.includes('LIKE ?')) {
              const col = part.split(/\s+/)[0].replace(/^.*\./, '');
              return likeMatch(row[col], orParams[localIdx++]);
            }
            if (part.includes('= ?')) {
              const col = part.split('=')[0].trim().replace(/^.*\./, '');
              return row[col] == orParams[localIdx++];
            }
            if (/target_role\s*=\s*'all'/i.test(part)) {
              return row.target_role === 'all';
            }
            return true;
          });
        });
        continue;
      }

      if (/status\s+IN\s*\('open',\s*'partial'\)/i.test(cond)) {
        const today = todayDate();
        result = result.filter(
          (r) => (r.status === 'open' || r.status === 'partial') && r.due_date && toDateOnly(r.due_date) < today
        );
        continue;
      }
      if (/stock_quantity\s*<=\s*reorder_level/i.test(cond)) {
        result = result.filter((r) => Number(r.stock_quantity) <= Number(r.reorder_level));
        continue;
      }
      if (/current_debt\s*>\s*0/i.test(cond)) {
        result = result.filter((r) => Number(r.current_debt) > 0);
        continue;
      }
      if (/^DATE\(([^)]+)\)\s*>=\s*\?$/i.test(cond)) {
        const col = cond.match(/^DATE\(([^)]+)\)/i)[1].replace(/^.*\./, '');
        const val = params[pIdx++];
        result = result.filter((r) => toDateOnly(r[col]) >= val);
        continue;
      }
      if (/^DATE\(([^)]+)\)\s*<=\s*\?$/i.test(cond)) {
        const col = cond.match(/^DATE\(([^)]+)\)/i)[1].replace(/^.*\./, '');
        const val = params[pIdx++];
        result = result.filter((r) => toDateOnly(r[col]) <= val);
        continue;
      }
      if (/>=\s*\?/.test(cond)) {
        const col = cond.split('>=')[0].trim().replace(/^.*\./, '');
        const val = params[pIdx++];
        result = result.filter((r) => toDateOnly(r[col]) >= val);
        continue;
      }
      if (/<=\s*\?/.test(cond)) {
        const col = cond.split('<=')[0].trim().replace(/^.*\./, '');
        const val = params[pIdx++];
        result = result.filter((r) => toDateOnly(r[col]) <= val);
        continue;
      }
      if (/LIKE\s+\?/i.test(cond)) {
        const col = cond.split(/\s+LIKE/i)[0].trim().replace(/^.*\./, '');
        const val = params[pIdx++];
        result = result.filter((r) => likeMatch(r[col], val));
        continue;
      }
      if (/=\s*\?/.test(cond)) {
        const col = cond.split('=')[0].trim().replace(/^.*\./, '');
        const val = params[pIdx++];
        result = result.filter((r) => r[col] == val);
        continue;
      }
      if (/=\s*1/.test(cond)) {
        const col = cond.split('=')[0].trim().replace(/^.*\./, '');
        result = result.filter((r) => Number(r[col]) === 1);
        continue;
      }
      if (/=\s*'([^']+)'/.test(cond)) {
        const col = cond.split('=')[0].trim().replace(/^.*\./, '');
        const val = cond.match(/=\s*'([^']+)'/)[1];
        result = result.filter((r) => r[col] === val);
        continue;
      }
      if (/<>\s*'([^']+)'/.test(cond)) {
        const col = cond.split('<>')[0].trim().replace(/^.*\./, '');
        const val = cond.match(/<>\s*'([^']+)'/)[1];
        result = result.filter((r) => r[col] !== val);
      }
    }

    return result;
  }

  function applyLimitOffset(rows, sql, params) {
    const hasLimitOffset = /LIMIT\s+\?\s+OFFSET\s+\?/i.test(sql);
    const hasLimitOnly = /LIMIT\s+\?$/i.test(sql.trim());
    if (hasLimitOffset) {
      const limit = Number(params[params.length - 2]);
      const offset = Number(params[params.length - 1]);
      return rows.slice(offset, offset + limit);
    }
    if (hasLimitOnly) {
      const limit = Number(params[params.length - 1]);
      return rows.slice(0, limit);
    }
    return rows;
  }

  async function executeQuery(rawSql, params = []) {
    const sql = rawSql.replace(/\s+/g, ' ').trim();
    const upper = sql.toUpperCase();

    // ---- REPORT QUERIES ----
    if (upper.includes('AS TOTAL_TRANSACTIONS') && upper.includes('FROM SALES')) {
      const rows = applyWhere(state.tables.sales, sql, params);
      const sum = (f) => round2(rows.reduce((a, r) => a + Number(r[f] || 0), 0));
      return [[{
        total_transactions: rows.length,
        gross_sales: sum('subtotal'),
        total_discounts: sum('discount_amount'),
        total_tax: sum('tax_amount'),
        net_sales: sum('total_amount'),
        total_collected: sum('amount_paid'),
        total_credit_sales: sum('debt_amount'),
      }]];
    }

    if (upper.includes('AS CANCELLED_COUNT') && upper.includes('FROM SALES')) {
      const rows = applyWhere(state.tables.sales, sql, params);
      return [[{
        cancelled_count: rows.length,
        cancelled_amount: round2(rows.reduce((a, r) => a + Number(r.total_amount || 0), 0)),
      }]];
    }

    if (upper.includes('AS COGS') && upper.includes('FROM SALE_ITEMS')) {
      const joined = state.tables.sale_items.map((si) => {
        const sale = state.tables.sales.find((s) => s.id === si.sale_id);
        return { ...si, status: sale?.status, created_at: sale?.created_at };
      });
      const rows = applyWhere(joined, sql, params);
      const cogs = round2(rows.reduce((a, r) => a + Number(r.unit_cost) * Number(r.quantity), 0));
      return [[{ cogs }]];
    }

    if (upper.includes('FROM SALE_PAYMENTS SP') && upper.includes('GROUP BY SP.PAYMENT_METHOD')) {
      const joined = state.tables.sale_payments.map((sp) => {
        const sale = state.tables.sales.find((s) => s.id === sp.sale_id);
        return { ...sp, status: sale?.status, created_at: sale?.created_at };
      });
      const rows = applyWhere(joined, sql, params);
      const map = new Map();
      for (const r of rows) {
        const cur = map.get(r.payment_method) || { payment_method: r.payment_method, payment_count: 0, total_amount: 0 };
        cur.payment_count += 1;
        cur.total_amount = round2(cur.total_amount + Number(r.amount));
        map.set(r.payment_method, cur);
      }
      return [[...map.values()].sort((a, b) => b.total_amount - a.total_amount)];
    }

    if (upper.includes('FROM SALE_ITEMS SI') && upper.includes('GROUP BY SI.PRODUCT_ID')) {
      const joined = state.tables.sale_items.map((si) => {
        const sale = state.tables.sales.find((s) => s.id === si.sale_id);
        return { ...si, status: sale?.status, created_at: sale?.created_at };
      });
      const rows = applyWhere(joined, sql, params);
      const map = new Map();
      for (const r of rows) {
        const cur = map.get(r.product_id) || {
          product_id: r.product_id,
          product_name: r.product_name,
          total_quantity_sold: 0,
          total_revenue: 0,
          total_profit: 0,
        };
        cur.total_quantity_sold += Number(r.quantity);
        cur.total_revenue = round2(cur.total_revenue + Number(r.line_total));
        cur.total_profit = round2(cur.total_profit + (Number(r.line_total) - Number(r.unit_cost) * Number(r.quantity)));
        map.set(r.product_id, cur);
      }
      const list = [...map.values()].sort((a, b) => b.total_revenue - a.total_revenue);
      return [applyLimitOffset(list, sql, params)];
    }

    if (upper.includes('AS SALE_DATE') && upper.includes('FROM SALES')) {
      const rows = applyWhere(state.tables.sales, sql, params);
      const map = new Map();
      for (const r of rows) {
        const d = toDateOnly(r.created_at);
        const cur = map.get(d) || { sale_date: d, transactions: 0, total_sales: 0, total_collected: 0, total_credit: 0 };
        cur.transactions += 1;
        cur.total_sales = round2(cur.total_sales + Number(r.total_amount));
        cur.total_collected = round2(cur.total_collected + Number(r.amount_paid));
        cur.total_credit = round2(cur.total_credit + Number(r.debt_amount));
        map.set(d, cur);
      }
      return [[...map.values()].sort((a, b) => a.sale_date.localeCompare(b.sale_date))];
    }

    if (upper.includes('AS EXPENSE_COUNT') && upper.includes('FROM EXPENSES')) {
      const rows = applyWhere(state.tables.expenses, sql, params);
      return [[{
        expense_count: rows.length,
        total_expenses: round2(rows.reduce((a, r) => a + Number(r.amount || 0), 0)),
      }]];
    }

    if (upper.includes('GROUP BY CATEGORY') && upper.includes('FROM EXPENSES')) {
      const rows = applyWhere(state.tables.expenses, sql, params);
      const map = new Map();
      for (const r of rows) {
        const cur = map.get(r.category) || { category: r.category, count: 0, total_amount: 0 };
        cur.count += 1;
        cur.total_amount = round2(cur.total_amount + Number(r.amount));
        map.set(r.category, cur);
      }
      return [[...map.values()].sort((a, b) => b.total_amount - a.total_amount)];
    }

    if (upper.includes('AS TOTAL_DEBTS') && upper.includes('FROM DEBTS')) {
      const rows = applyWhere(state.tables.debts, sql, params);
      const today = todayDate();
      const overdue = rows.filter((d) => (d.status === 'open' || d.status === 'partial') && d.due_date && toDateOnly(d.due_date) < today);
      return [[{
        total_debts: rows.length,
        total_borrowed: round2(rows.reduce((a, r) => a + Number(r.principal_amount), 0)),
        total_repaid: round2(rows.reduce((a, r) => a + Number(r.amount_paid), 0)),
        total_outstanding: round2(rows.reduce((a, r) => a + Number(r.remaining_balance), 0)),
        overdue_count: overdue.length,
        overdue_amount: round2(overdue.reduce((a, r) => a + Number(r.remaining_balance), 0)),
      }]];
    }

    if (upper.includes('AS PAYMENT_COUNT') && upper.includes('FROM DEBT_PAYMENTS')) {
      const rows = applyWhere(state.tables.debt_payments, sql, params);
      return [[{
        payment_count: rows.length,
        total_collected: round2(rows.reduce((a, r) => a + Number(r.amount), 0)),
      }]];
    }

    if (upper.includes('AS COST_VALUE') && upper.includes('FROM PRODUCTS')) {
      const rows = state.tables.products.filter((p) => Number(p.is_active) === 1);
      return [[{
        total_products: rows.length,
        total_units: rows.reduce((a, r) => a + Number(r.stock_quantity), 0),
        cost_value: round2(rows.reduce((a, r) => a + Number(r.stock_quantity) * Number(r.cost_price), 0)),
        retail_value: round2(rows.reduce((a, r) => a + Number(r.stock_quantity) * Number(r.selling_price), 0)),
        low_stock_count: rows.filter((r) => Number(r.stock_quantity) <= Number(r.reorder_level) && Number(r.stock_quantity) > 0).length,
        out_of_stock_count: rows.filter((r) => Number(r.stock_quantity) <= 0).length,
      }]];
    }

    // ---- USERS ----
    if (upper.startsWith('INSERT INTO USERS')) {
      const [full_name, username, email, phone, password_hash, role, is_active] = params;
      return [insertRow('users', { full_name, username, email, phone, password_hash, role, is_active, last_login_at: null })];
    }
    if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM USERS')) {
      return [[{ total: applyWhere(state.tables.users, sql, params).length }]];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM USERS')) {
      const wantsPassword = upper.startsWith('SELECT *');
      const rows = applyWhere(state.tables.users, sql, params).map((u) => (wantsPassword ? u : safeUser(u)));
      return [applyLimitOffset(rows, sql, params)];
    }
    if (upper.startsWith('UPDATE USERS')) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const targetId = remainingParams[0];
      const user = state.tables.users.find((u) => u.id == targetId);
      if (user) Object.assign(user, updates, { updated_at: nowIso() });
      return [{ affectedRows: user ? 1 : 0 }];
    }

    // ---- CATEGORIES ----
    if (upper.startsWith('INSERT INTO CATEGORIES')) {
      const [name, description] = params;
      return [insertRow('categories', { name, description })];
    }
    if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM CATEGORIES')) {
      return [[{ total: applyWhere(state.tables.categories, sql, params).length }]];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM CATEGORIES')) {
      const rows = applyWhere(state.tables.categories, sql, params).map((c) => ({
        ...c,
        product_count: state.tables.products.filter((p) => p.category_id === c.id && Number(p.is_active) === 1).length,
      }));
      return [applyLimitOffset(rows, sql, params)];
    }
    if (upper.startsWith('UPDATE CATEGORIES')) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const cat = state.tables.categories.find((c) => c.id == remainingParams[0]);
      if (cat) Object.assign(cat, updates, { updated_at: nowIso() });
      return [{ affectedRows: cat ? 1 : 0 }];
    }
    if (upper.startsWith('DELETE FROM CATEGORIES')) {
      const before = state.tables.categories.length;
      state.tables.categories = state.tables.categories.filter((c) => c.id != params[0]);
      return [{ affectedRows: before - state.tables.categories.length }];
    }

    // ---- SUPPLIERS ----
    if (upper.startsWith('INSERT INTO SUPPLIERS')) {
      const [name, contact_person, phone, email, address, notes] = params;
      return [insertRow('suppliers', { name, contact_person, phone, email, address, notes, is_active: 1 })];
    }
    if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM SUPPLIERS')) {
      return [[{ total: applyWhere(state.tables.suppliers, sql, params).length }]];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM SUPPLIERS')) {
      return [applyLimitOffset(applyWhere(state.tables.suppliers, sql, params), sql, params)];
    }
    if (upper.startsWith('UPDATE SUPPLIERS')) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const sup = state.tables.suppliers.find((s) => s.id == remainingParams[0]);
      if (sup) Object.assign(sup, updates, { updated_at: nowIso() });
      return [{ affectedRows: sup ? 1 : 0 }];
    }

    // ---- PRODUCTS ----
    if (upper.startsWith('INSERT INTO PRODUCTS')) {
      const [sku, barcode, name, category_id, supplier_id, unit, cost_price, selling_price, stock_quantity, reorder_level, description, image_url] = params;
      return [insertRow('products', {
        sku, barcode, name, category_id, supplier_id, unit, cost_price, selling_price,
        stock_quantity, reorder_level, description, image_url, is_active: 1,
      })];
    }
    if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM PRODUCTS')) {
      return [[{ total: applyWhere(state.tables.products, sql, params).length }]];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM PRODUCTS')) {
      const enriched = applyWhere(state.tables.products, sql, params).map((p) => {
        const cat = state.tables.categories.find((c) => c.id === p.category_id);
        const sup = state.tables.suppliers.find((s) => s.id === p.supplier_id);
        return { ...p, category_name: cat?.name || null, supplier_name: sup?.name || null };
      });
      return [applyLimitOffset(enriched, sql, params)];
    }
    if (upper.startsWith('UPDATE PRODUCTS')) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const prod = state.tables.products.find((p) => p.id == remainingParams[0]);
      if (prod) Object.assign(prod, updates, { updated_at: nowIso() });
      return [{ affectedRows: prod ? 1 : 0 }];
    }

    // ---- CUSTOMERS ----
    if (upper.startsWith('INSERT INTO CUSTOMERS')) {
      const [full_name, phone, email, address, credit_limit, notes] = params;
      return [insertRow('customers', { full_name, phone, email, address, credit_limit, current_debt: 0, notes, is_active: 1 })];
    }
    if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM CUSTOMERS')) {
      return [[{ total: applyWhere(state.tables.customers, sql, params).length }]];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM CUSTOMERS')) {
      return [applyLimitOffset(applyWhere(state.tables.customers, sql, params), sql, params)];
    }
    if (upper.startsWith('UPDATE CUSTOMERS')) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const cust = state.tables.customers.find((c) => c.id == remainingParams[0]);
      if (cust) Object.assign(cust, updates, { updated_at: nowIso() });
      return [{ affectedRows: cust ? 1 : 0 }];
    }

    // ---- INVENTORY MOVEMENTS ----
    if (upper.startsWith('INSERT INTO INVENTORY_MOVEMENTS')) {
      const [product_id, supplier_id, movement_type, quantity_change, quantity_before, quantity_after, unit_cost, reference_type, reference_id, reason, performed_by] = params;
      return [insertRow('inventory_movements', {
        product_id, supplier_id, movement_type, quantity_change, quantity_before,
        quantity_after, unit_cost, reference_type, reference_id, reason, performed_by,
      })];
    }
    if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM INVENTORY_MOVEMENTS')) {
      return [[{ total: applyWhere(state.tables.inventory_movements, sql, params).length }]];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM INVENTORY_MOVEMENTS')) {
      const enriched = applyWhere(state.tables.inventory_movements, sql, params).map((im) => {
        const p = state.tables.products.find((x) => x.id === im.product_id);
        const s = state.tables.suppliers.find((x) => x.id === im.supplier_id);
        const u = state.tables.users.find((x) => x.id === im.performed_by);
        return {
          ...im,
          product_name: p?.name || null,
          product_sku: p?.sku || null,
          supplier_name: s?.name || null,
          performed_by_name: u?.full_name || null,
        };
      });
      enriched.sort((a, b) => b.id - a.id);
      return [applyLimitOffset(enriched, sql, params)];
    }

    // ---- SALES ----
    if (upper.startsWith('INSERT INTO SALES')) {
      const [receipt_number, customer_id, cashier_id, subtotal, discount_amount, tax_amount, total_amount, amount_paid, debt_amount, change_amount, payment_status, notes] = params;
      return [insertRow('sales', {
        receipt_number, customer_id, cashier_id, subtotal, discount_amount, tax_amount,
        total_amount, amount_paid, debt_amount, change_amount, payment_status,
        status: 'completed', notes, cancelled_by: null, cancelled_at: null, cancellation_reason: null,
      })];
    }
    if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM SALES')) {
      return [[{ total: applyWhere(state.tables.sales, sql, params).length }]];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM SALES')) {
      const enriched = applyWhere(state.tables.sales, sql, params).map((s) => {
        const c = state.tables.customers.find((x) => x.id === s.customer_id);
        const u = state.tables.users.find((x) => x.id === s.cashier_id);
        const cu = state.tables.users.find((x) => x.id === s.cancelled_by);
        return {
          ...s,
          customer_name: c?.full_name || null,
          customer_phone: c?.phone || null,
          cashier_name: u?.full_name || null,
          cancelled_by_name: cu?.full_name || null,
        };
      });
      enriched.sort((a, b) => b.id - a.id);
      return [applyLimitOffset(enriched, sql, params)];
    }
    if (upper.startsWith('UPDATE SALES')) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const sale = state.tables.sales.find((s) => s.id == remainingParams[0]);
      if (sale) Object.assign(sale, updates, { updated_at: nowIso() });
      return [{ affectedRows: sale ? 1 : 0 }];
    }

    // ---- SALE ITEMS ----
    if (upper.startsWith('INSERT INTO SALE_ITEMS')) {
      const [sale_id, product_id, product_name, unit_price, unit_cost, quantity, discount_amount, line_total] = params;
      return [insertRow('sale_items', { sale_id, product_id, product_name, unit_price, unit_cost, quantity, discount_amount, line_total })];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM SALE_ITEMS')) {
      return [applyWhere(state.tables.sale_items, sql, params)];
    }

    // ---- SALE PAYMENTS ----
    if (upper.startsWith('INSERT INTO SALE_PAYMENTS')) {
      const [sale_id, payment_method, amount, reference_code, received_by] = params;
      return [insertRow('sale_payments', { sale_id, payment_method, amount, reference_code, received_by })];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM SALE_PAYMENTS')) {
      return [applyWhere(state.tables.sale_payments, sql, params)];
    }

    // ---- DEBTS ----
    if (upper.startsWith('INSERT INTO DEBTS')) {
      const [customer_id, sale_id, principal_amount, remaining_balance, due_date, notes, created_by] = params;
      return [insertRow('debts', {
        customer_id, sale_id, principal_amount, amount_paid: 0, remaining_balance,
        status: 'open', due_date, notes, created_by,
      })];
    }
    if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM DEBTS')) {
      return [[{ total: applyWhere(state.tables.debts, sql, params).length }]];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM DEBTS')) {
      const enriched = applyWhere(state.tables.debts, sql, params).map((d) => {
        const c = state.tables.customers.find((x) => x.id === d.customer_id);
        const s = state.tables.sales.find((x) => x.id === d.sale_id);
        const u = state.tables.users.find((x) => x.id === d.created_by);
        return {
          ...d,
          customer_name: c?.full_name || null,
          customer_phone: c?.phone || null,
          receipt_number: s?.receipt_number || null,
          created_by_name: u?.full_name || null,
        };
      });
      enriched.sort((a, b) => b.id - a.id);
      return [applyLimitOffset(enriched, sql, params)];
    }
    if (upper.startsWith('UPDATE DEBTS')) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const debt = state.tables.debts.find((d) => d.id == remainingParams[0]);
      if (debt) Object.assign(debt, updates, { updated_at: nowIso() });
      return [{ affectedRows: debt ? 1 : 0 }];
    }

    // ---- DEBT PAYMENTS ----
    if (upper.startsWith('INSERT INTO DEBT_PAYMENTS')) {
      const [debt_id, customer_id, amount, payment_method, reference_code, notes, received_by] = params;
      return [insertRow('debt_payments', { debt_id, customer_id, amount, payment_method, reference_code, notes, received_by })];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM DEBT_PAYMENTS')) {
      const enriched = applyWhere(state.tables.debt_payments, sql, params).map((dp) => {
        const u = state.tables.users.find((x) => x.id === dp.received_by);
        return { ...dp, received_by_name: u?.full_name || null };
      });
      return [enriched];
    }

    // ---- EXPENSES ----
    if (upper.startsWith('INSERT INTO EXPENSES')) {
      const [category, title, amount, payment_method, expense_date, reference_code, notes, recorded_by] = params;
      return [insertRow('expenses', { category, title, amount, payment_method, expense_date, reference_code, notes, recorded_by })];
    }
    if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM EXPENSES')) {
      return [[{ total: applyWhere(state.tables.expenses, sql, params).length }]];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM EXPENSES')) {
      const enriched = applyWhere(state.tables.expenses, sql, params).map((e) => {
        const u = state.tables.users.find((x) => x.id === e.recorded_by);
        return { ...e, recorded_by_name: u?.full_name || null };
      });
      return [applyLimitOffset(enriched, sql, params)];
    }
    if (upper.startsWith('UPDATE EXPENSES')) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const exp = state.tables.expenses.find((e) => e.id == remainingParams[0]);
      if (exp) Object.assign(exp, updates, { updated_at: nowIso() });
      return [{ affectedRows: exp ? 1 : 0 }];
    }
    if (upper.startsWith('DELETE FROM EXPENSES')) {
      const before = state.tables.expenses.length;
      state.tables.expenses = state.tables.expenses.filter((e) => e.id != params[0]);
      return [{ affectedRows: before - state.tables.expenses.length }];
    }

    // ---- NOTIFICATIONS ----
    if (upper.startsWith('INSERT INTO NOTIFICATIONS')) {
      const [user_id, target_role, type, title, message, reference_type, reference_id] = params;
      return [insertRow('notifications', { user_id, target_role, type, title, message, reference_type, reference_id, is_read: 0, read_at: null })];
    }
    if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM NOTIFICATIONS')) {
      return [[{ total: applyWhere(state.tables.notifications, sql, params).length }]];
    }
    if (upper.startsWith('SELECT COUNT(*) AS UNREAD_COUNT FROM NOTIFICATIONS')) {
      const [uid, role] = params;
      const unread = state.tables.notifications.filter(
        (n) => Number(n.is_read) === 0 && (n.user_id == uid || n.target_role === role || n.target_role === 'all')
      );
      return [[{ unread_count: unread.length }]];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM NOTIFICATIONS')) {
      const rows = applyWhere(state.tables.notifications, sql, params).sort((a, b) => b.id - a.id);
      return [applyLimitOffset(rows, sql, params)];
    }
    if (upper.startsWith('UPDATE NOTIFICATIONS')) {
      if (upper.includes('WHERE IS_READ = 0')) {
        const [uid, role] = params;
        let count = 0;
        for (const n of state.tables.notifications) {
          if (Number(n.is_read) === 0 && (n.user_id == uid || n.target_role === role || n.target_role === 'all')) {
            n.is_read = 1;
            n.read_at = nowIso();
            count++;
          }
        }
        return [{ affectedRows: count }];
      }
      const n = state.tables.notifications.find((x) => x.id == params[0]);
      if (n) {
        n.is_read = 1;
        n.read_at = nowIso();
      }
      return [{ affectedRows: n ? 1 : 0 }];
    }

    // ---- AUDIT LOGS ----
    if (upper.startsWith('INSERT INTO AUDIT_LOGS')) {
      const [user_id, action, entity_type, entity_id, details, ip_address, user_agent] = params;
      return [insertRow('audit_logs', { user_id, action, entity_type, entity_id, details: details ? JSON.parse(details) : null, ip_address, user_agent })];
    }
    if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM AUDIT_LOGS')) {
      return [[{ total: applyWhere(state.tables.audit_logs, sql, params).length }]];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM AUDIT_LOGS')) {
      const enriched = applyWhere(state.tables.audit_logs, sql, params).map((al) => {
        const u = state.tables.users.find((x) => x.id === al.user_id);
        return { ...al, user_name: u?.full_name || null, user_username: u?.username || null, user_role: u?.role || null };
      });
      enriched.sort((a, b) => b.id - a.id);
      return [applyLimitOffset(enriched, sql, params)];
    }

    throw new Error(`MockDB unhandled query: ${sql}`);
  }

  return {
    reset() {
      state = createInitialState();
    },
    query: executeQuery,
    async getConnection() {
      let snapshot = null;
      return {
        query: executeQuery,
        async beginTransaction() {
          snapshot = cloneTables(state);
        },
        async commit() {
          snapshot = null;
        },
        async rollback() {
          if (snapshot) {
            state = snapshot;
            snapshot = null;
          }
        },
        async ping() {
          return true;
        },
        release() {},
      };
    },
    async end() {},
  };
}
