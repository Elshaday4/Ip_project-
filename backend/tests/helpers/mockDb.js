/**
 * Stateful in-memory MySQL2-compatible mock pool for Jest + Supertest testing.
 * Supports transactions (snapshot/rollback) so every service runs end-to-end
 * against real Express routes, middleware, validators, controllers, services, and models.
 */
function nowIso() {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}

function todayDate() {
  return new Date().toISOString().slice(0, 10);
}

function toDateOnly(val) {
  if (!val) return "";
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function likeMatch(haystack, needle) {
  if (haystack === null || haystack === undefined) return false;
  const clean = String(needle).replace(/^%|%$/g, "").toLowerCase();
  return String(haystack).toLowerCase().includes(clean);
}

function cloneState(s) {
  return structuredClone(s);
}

function createInitialState() {
  return {
    nextId: {
      users: 1,
      suppliers: 1,
      products: 1,
      customers: 1,
      sales: 1,
      sale_items: 1,
      payments: 1,
      payment_allocations: 1,
      debts: 1,
      debt_repayments: 1,
      inventory_movements: 1,
      expenses: 1,
      notifications: 1,
      audit_logs: 1,
      product_requests: 1,
      borrow_ids: 1,
      procurement_requests: 1,
      delivery_requests: 1,
      daily_closings: 1,
      tax_settings: 1,
      password_reset_tokens: 1,
      product_categories: 1,
      product_variants: 1,
      credit_purchases: 1,
    },
    tables: {
      users: [],
      suppliers: [],
      products: [],
      customers: [],
      sales: [],
      sale_items: [],
      payments: [],
      payment_allocations: [],
      debts: [],
      debt_repayments: [],
      inventory_movements: [],
      expenses: [],
      notifications: [],
      audit_logs: [],
      product_requests: [],
      borrow_ids: [],
      procurement_requests: [],
      delivery_requests: [],
      daily_closings: [],
      tax_settings: [],
      password_reset_tokens: [],
      product_categories: [],
      product_variants: [],
      credit_purchases: [],
    },
  };
}

function parseSetFields(sql, params) {
  const match = sql.match(/SET\s+([\s\S]+?)\s+WHERE/i);
  if (!match) return { updates: {}, remainingParams: params };
  const setPart = match[1];
  // Split on commas outside parentheses so COALESCE(?, col) stays intact
  const assignments = [];
  let depth = 0;
  let current = "";
  for (const ch of setPart) {
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      if (current.trim()) assignments.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) assignments.push(current.trim());

  const updates = {};
  let idx = 0;
  for (const assignment of assignments) {
    const eqPos = assignment.indexOf("=");
    if (eqPos === -1) continue;
    const colRaw = assignment.slice(0, eqPos).trim();
    const valRaw = assignment.slice(eqPos + 1).trim();
    const col = colRaw.replace(/^.*\./, "");
    if (valRaw === "?") {
      updates[col] = params[idx++];
    } else if (/^COALESCE\(\s*\?\s*,\s*[^)]+\)$/i.test(valRaw)) {
      const nextVal = params[idx++];
      if (nextVal !== null && nextVal !== undefined) updates[col] = nextVal;
    } else if (valRaw.toUpperCase() === "NOW()") {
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
    if (!("created_at" in row)) row.created_at = ts;
    const noUpdatedAt = [
      "inventory_movements",
      "sale_items",
      "debt_repayments",
      "notifications",
      "audit_logs",
    ];
    if (!("updated_at" in row) && !noUpdatedAt.includes(table)) {
      row.updated_at = ts;
    }
    state.tables[table].push(row);
    return { insertId: id, affectedRows: 1 };
  }

  function applyWhere(rows, sql, params) {
    const norm = sql.replace(/\s+/g, " ").trim();
    const whereMatch = norm.match(
      /WHERE\s+([\s\S]+?)(?:\s+GROUP BY|\s+ORDER BY|\s+LIMIT|$)/i,
    );
    if (!whereMatch) return rows;

    const whereText = whereMatch[1];
    let pIdx = 0;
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
            if (part.includes("LIKE ?")) {
              const col = part.split(/\s+/)[0].replace(/^.*\./, "");
              return likeMatch(row[col], orParams[localIdx++]);
            }
            if (part.includes("= ?")) {
              const col = part.split("=")[0].trim().replace(/^.*\./, "");
              return row[col] == orParams[localIdx++];
            }
            if (/target_role\s*=\s*'ALL'/i.test(part)) {
              return row.target_role === "ALL";
            }
            return true;
          });
        });
        continue;
      }

      if (/status\s+IN\s*\('OPEN',\s*'PARTIAL'\)/i.test(cond)) {
        const today = todayDate();
        result = result.filter(
          (r) =>
            (r.status === "OPEN" || r.status === "PARTIAL") &&
            r.due_date &&
            toDateOnly(r.due_date) < today,
        );
        continue;
      }
      if (/stock_quantity\s*<=\s*reorder_level/i.test(cond)) {
        result = result.filter(
          (r) => Number(r.stock_quantity) <= Number(r.reorder_level),
        );
        continue;
      }
      if (/^DATE\(([^)]+)\)\s*>=\s*\?$/i.test(cond)) {
        const col = cond.match(/^DATE\(([^)]+)\)/i)[1].replace(/^.*\./, "");
        const val = params[pIdx++];
        result = result.filter((r) => toDateOnly(r[col]) >= val);
        continue;
      }
      if (/^DATE\(([^)]+)\)\s*<=\s*\?$/i.test(cond)) {
        const col = cond.match(/^DATE\(([^)]+)\)/i)[1].replace(/^.*\./, "");
        const val = params[pIdx++];
        result = result.filter((r) => toDateOnly(r[col]) <= val);
        continue;
      }
      if (/>=\s*\?/.test(cond)) {
        const col = cond.split(">=")[0].trim().replace(/^.*\./, "");
        const val = params[pIdx++];
        result = result.filter((r) => toDateOnly(r[col]) >= val);
        continue;
      }
      if (/<=\s*\?/.test(cond)) {
        const col = cond.split("<=")[0].trim().replace(/^.*\./, "");
        const val = params[pIdx++];
        result = result.filter((r) => toDateOnly(r[col]) <= val);
        continue;
      }
      if (/LIKE\s+\?/i.test(cond)) {
        const col = cond
          .split(/\s+LIKE/i)[0]
          .trim()
          .replace(/^.*\./, "");
        const val = params[pIdx++];
        result = result.filter((r) => likeMatch(r[col], val));
        continue;
      }
      if (/^LOWER\(([^)]+)\)\s*=\s*\?$/i.test(cond)) {
        const col = cond.match(/^LOWER\(([^)]+)\)/i)[1].replace(/^.*\./, "");
        const val = String(params[pIdx++] || "").toLowerCase();
        result = result.filter(
          (r) => String(r[col] || "").toLowerCase() === val,
        );
        continue;
      }
      if (/=\s*\?/.test(cond)) {
        const col = cond.split("=")[0].trim().replace(/^.*\./, "");
        const val = params[pIdx++];
        result = result.filter((r) => r[col] == val);
        continue;
      }
      if (/=\s*1/.test(cond)) {
        const col = cond.split("=")[0].trim().replace(/^.*\./, "");
        result = result.filter((r) => Number(r[col]) === 1);
        continue;
      }
      if (/=\s*'([^']+)'/.test(cond)) {
        const col = cond.split("=")[0].trim().replace(/^.*\./, "");
        const val = cond.match(/=\s*'([^']+)'/)[1];
        result = result.filter((r) => r[col] === val);
        continue;
      }
      if (/<>\s*'([^']+)'/.test(cond)) {
        const col = cond.split("<>")[0].trim().replace(/^.*\./, "");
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
    const sql = rawSql.replace(/\s+/g, " ").trim();
    const upper = sql.toUpperCase();

    // ---- REPORT QUERIES ----
    if (
      upper.includes("AS TOTAL_TRANSACTIONS") &&
      upper.includes("FROM SALES")
    ) {
      const rows = applyWhere(state.tables.sales, sql, params);
      return [
        [
          {
            total_transactions: rows.length,
            total_sales: round2(
              rows.reduce((a, r) => a + Number(r.total_amount || 0), 0),
            ),
          },
        ],
      ];
    }

    if (upper.includes("AS CANCELLED_COUNT") && upper.includes("FROM SALES")) {
      const rows = applyWhere(state.tables.sales, sql, params);
      return [
        [
          {
            cancelled_count: rows.length,
            cancelled_amount: round2(
              rows.reduce((a, r) => a + Number(r.total_amount || 0), 0),
            ),
          },
        ],
      ];
    }

    if (
      upper.includes("FROM PAYMENT_ALLOCATIONS PA") &&
      upper.includes("GROUP BY PA.METHOD")
    ) {
      const joined = state.tables.payment_allocations.map((pa) => {
        const sale = state.tables.sales.find((s) => s.id === pa.sale_id);
        return {
          ...pa,
          created_at: sale?.created_at,
          status:
            pa.status === "COMPLETED" && sale?.status === "COMPLETED"
              ? "COMPLETED"
              : "REVERSED",
        };
      });
      const rows = joined.filter((r) => {
        const sale = state.tables.sales.find((s) => s.id === r.sale_id);
        if (!sale || sale.status !== "COMPLETED" || r.status !== "COMPLETED")
          return false;
        const wherePart = sql.split("GROUP BY")[0];
        let pIdx = 0;
        if (
          wherePart.includes(">= ?") &&
          toDateOnly(r.created_at) < params[pIdx++]
        )
          return false;
        if (
          wherePart.includes("<= ?") &&
          toDateOnly(r.created_at) > params[pIdx++]
        )
          return false;
        return true;
      });
      const map = new Map();
      for (const r of rows) {
        map.set(r.method, round2((map.get(r.method) || 0) + Number(r.amount)));
      }
      return [
        [...map.entries()].map(([method, total_amount]) => ({
          method,
          total_amount,
        })),
      ];
    }

    if (
      upper.includes("FROM DEBT_REPAYMENTS") &&
      upper.includes("GROUP BY METHOD")
    ) {
      const rows = applyWhere(state.tables.debt_repayments, sql, params);
      const map = new Map();
      for (const r of rows) {
        map.set(r.method, round2((map.get(r.method) || 0) + Number(r.amount)));
      }
      return [
        [...map.entries()].map(([method, total_amount]) => ({
          method,
          total_amount,
        })),
      ];
    }

    if (upper.includes("AS COGS") && upper.includes("FROM SALE_ITEMS")) {
      const joined = state.tables.sale_items.map((si) => {
        const sale = state.tables.sales.find((s) => s.id === si.sale_id);
        return { ...si, status: sale?.status, created_at: sale?.created_at };
      });
      const rows = applyWhere(joined, sql, params);
      return [
        [
          {
            cogs: round2(
              rows.reduce(
                (a, r) => a + Number(r.unit_cost) * Number(r.quantity),
                0,
              ),
            ),
          },
        ],
      ];
    }

    if (
      upper.includes("FROM SALE_ITEMS SI") &&
      upper.includes("GROUP BY SI.PRODUCT_ID")
    ) {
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
        cur.total_revenue = round2(cur.total_revenue + Number(r.subtotal));
        cur.total_profit = round2(
          cur.total_profit +
            (Number(r.subtotal) - Number(r.unit_cost) * Number(r.quantity)),
        );
        map.set(r.product_id, cur);
      }
      const list = [...map.values()].sort(
        (a, b) => b.total_quantity_sold - a.total_quantity_sold,
      );
      return [applyLimitOffset(list, sql, params)];
    }

    if (upper.includes("AS EXPENSE_COUNT") && upper.includes("FROM EXPENSES")) {
      const rows = applyWhere(state.tables.expenses, sql, params);
      return [
        [
          {
            expense_count: rows.length,
            total_expenses: round2(
              rows.reduce((a, r) => a + Number(r.amount || 0), 0),
            ),
          },
        ],
      ];
    }

    if (
      upper.includes("GROUP BY CATEGORY") &&
      upper.includes("FROM EXPENSES")
    ) {
      const rows = applyWhere(state.tables.expenses, sql, params);
      const map = new Map();
      for (const r of rows) {
        const cur = map.get(r.category) || {
          category: r.category,
          count: 0,
          total_amount: 0,
        };
        cur.count += 1;
        cur.total_amount = round2(cur.total_amount + Number(r.amount));
        map.set(r.category, cur);
      }
      return [
        [...map.values()].sort((a, b) => b.total_amount - a.total_amount),
      ];
    }

    if (upper.includes("AS TOTAL_DEBTS") && upper.includes("FROM DEBTS")) {
      const rows = applyWhere(state.tables.debts, sql, params);
      return [
        [
          {
            total_debts: rows.length,
            total_borrowed: round2(
              rows.reduce((a, r) => a + Number(r.principal_amount), 0),
            ),
            total_repaid: round2(
              rows.reduce((a, r) => a + Number(r.amount_paid), 0),
            ),
            total_outstanding: round2(
              rows.reduce((a, r) => a + Number(r.outstanding_balance), 0),
            ),
          },
        ],
      ];
    }

    if (upper.includes("AS COST_VALUE") && upper.includes("FROM PRODUCTS")) {
      const rows = state.tables.products.filter(
        (p) => Number(p.is_active) === 1,
      );
      return [
        [
          {
            total_products: rows.length,
            total_units: rows.reduce((a, r) => a + Number(r.stock_quantity), 0),
            cost_value: round2(
              rows.reduce(
                (a, r) => a + Number(r.stock_quantity) * Number(r.cost_price),
                0,
              ),
            ),
            retail_value: round2(
              rows.reduce(
                (a, r) =>
                  a + Number(r.stock_quantity) * Number(r.selling_price),
                0,
              ),
            ),
            low_stock_count: rows.filter(
              (r) =>
                Number(r.stock_quantity) <= Number(r.reorder_level) &&
                Number(r.stock_quantity) > 0,
            ).length,
            out_of_stock_count: rows.filter(
              (r) => Number(r.stock_quantity) <= 0,
            ).length,
          },
        ],
      ];
    }

    // ---- PASSWORD RESET TOKENS (#1) ----
    if (upper.startsWith("INSERT INTO PASSWORD_RESET_TOKENS")) {
      const [user_id, email, token_hash, expires_at] = params;
      return [
        insertRow("password_reset_tokens", {
          user_id,
          email,
          token_hash,
          expires_at,
          used_at: null,
        }),
      ];
    }
    if (
      upper.startsWith("SELECT") &&
      upper.includes("FROM PASSWORD_RESET_TOKENS")
    ) {
      return [applyWhere(state.tables.password_reset_tokens, sql, params)];
    }
    if (upper.startsWith("UPDATE PASSWORD_RESET_TOKENS")) {
      if (upper.includes("WHERE USER_ID = ? AND USED_AT IS NULL")) {
        const uid = params[0];
        let count = 0;
        for (const t of state.tables.password_reset_tokens) {
          if (t.user_id == uid && !t.used_at) {
            t.used_at = nowIso();
            count++;
          }
        }
        return [{ affectedRows: count }];
      }
      const id = params[0];
      const rec = state.tables.password_reset_tokens.find((t) => t.id == id);
      if (rec) rec.used_at = nowIso();
      return [{ affectedRows: rec ? 1 : 0 }];
    }

    // ---- PRODUCT CATEGORIES (#2) ----
    if (upper.startsWith("INSERT INTO PRODUCT_CATEGORIES")) {
      const [name, created_by] = params;
      return [
        insertRow("product_categories", { name, is_custom: 1, created_by }),
      ];
    }
    if (
      upper.startsWith("SELECT") &&
      upper.includes("FROM PRODUCT_CATEGORIES")
    ) {
      if (upper.includes("LOWER(NAME) = LOWER(?)")) {
        const target = String(params[0] || "").toLowerCase();
        return [
          state.tables.product_categories.filter(
            (c) => String(c.name || "").toLowerCase() === target,
          ),
        ];
      }
      const rows = applyWhere(
        state.tables.product_categories,
        sql,
        params,
      ).sort((a, b) => a.name.localeCompare(b.name));
      return [rows];
    }

    // ---- USERS ----
    if (upper.startsWith("INSERT INTO USERS")) {
      const [
        full_name,
        username,
        email,
        phone,
        password_hash,
        role,
        is_active,
      ] = params;
      return [
        insertRow("users", {
          full_name,
          username,
          email,
          phone,
          password_hash,
          role,
          is_active,
          token_version: 0,
          last_login_at: null,
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM USERS")) {
      return [[{ total: applyWhere(state.tables.users, sql, params).length }]];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM USERS")) {
      const wantsPassword = upper.startsWith("SELECT *");
      const rows = applyWhere(state.tables.users, sql, params).map((u) =>
        wantsPassword ? u : safeUser(u),
      );
      return [applyLimitOffset(rows, sql, params)];
    }
    if (upper.startsWith("UPDATE USERS")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const user = state.tables.users.find((u) => u.id == remainingParams[0]);
      if (user) Object.assign(user, updates, { updated_at: nowIso() });
      return [{ affectedRows: user ? 1 : 0 }];
    }

    // ---- SUPPLIERS ----
    if (upper.startsWith("INSERT INTO SUPPLIERS")) {
      const [name, contact_person, phone, email, address, notes] = params;
      return [
        insertRow("suppliers", {
          name,
          contact_person,
          phone,
          email,
          address,
          notes,
          is_active: 1,
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM SUPPLIERS")) {
      return [
        [{ total: applyWhere(state.tables.suppliers, sql, params).length }],
      ];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM SUPPLIERS")) {
      return [
        applyLimitOffset(
          applyWhere(state.tables.suppliers, sql, params),
          sql,
          params,
        ),
      ];
    }
    if (upper.startsWith("UPDATE SUPPLIERS")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const sup = state.tables.suppliers.find(
        (s) => s.id == remainingParams[0],
      );
      if (sup) Object.assign(sup, updates, { updated_at: nowIso() });
      return [{ affectedRows: sup ? 1 : 0 }];
    }

    // ---- PRODUCT VARIANTS ----
    if (upper.startsWith('INSERT INTO PRODUCT_VARIANTS')) {
      const [
        product_id, variant_code, barcode, package_type, package_label,
        package_size_value, package_size_unit, units_per_package,
        stock_quantity, starting_stock, purchase_price, selling_price, reorder_level,
      ] = params;
      return [insertRow('product_variants', {
        product_id, variant_code, barcode, package_type, package_label,
        package_size_value, package_size_unit, units_per_package,
        stock_quantity, starting_stock, sold_since_restock: 0,
        purchase_price, selling_price, reorder_level, is_active: 1,
      })];
    }
    if (upper.startsWith('SELECT') && upper.includes('FROM PRODUCT_VARIANTS')) {
      const joined = state.tables.product_variants.map((pv) => {
        const p = state.tables.products.find((x) => x.id === pv.product_id) || {};
        return {
          ...pv,
          product_name: p.name || null,
          product_sku: p.sku || null,
          category: p.category || null,
          product_is_active: p.is_active ?? 1,
        };
      });
      const rows = applyWhere(joined, sql, params);
      return [applyLimitOffset(rows, sql, params)];
    }
    if (upper.startsWith('UPDATE PRODUCT_VARIANTS')) {
      const match = sql.match(/SET\s+([\s\S]+?)\s+WHERE/i);
      const setPart = match ? match[1] : '';
      const assignments = [];
      let depth = 0;
      let cur = '';
      for (const ch of setPart) {
        if (ch === '(') depth++;
        else if (ch === ')') depth = Math.max(0, depth - 1);
        if (ch === ',' && depth === 0) {
          if (cur.trim()) assignments.push(cur.trim());
          cur = '';
        } else cur += ch;
      }
      if (cur.trim()) assignments.push(cur.trim());
      let idx = 0;
      const updates = {};
      let addSold = 0;
      let subSold = 0;
      for (const a of assignments) {
        const eq = a.indexOf('=');
        const col = a.slice(0, eq).trim().replace(/^.*\./, '');
        const rhs = a.slice(eq + 1).trim();
        if (rhs === '?') updates[col] = params[idx++];
        else if (/^COALESCE\(sold_since_restock,\s*0\)\s*\+\s*\?$/i.test(rhs)) addSold = Number(params[idx++]);
        else if (/^GREATEST\(0,\s*COALESCE\(sold_since_restock,\s*0\)\s*-\s*\?\)$/i.test(rhs)) subSold = Number(params[idx++]);
        else if (!Number.isNaN(Number(rhs))) updates[col] = Number(rhs);
      }
      const id = params[idx];
      const row = state.tables.product_variants.find((v) => v.id == id);
      if (row) {
        Object.assign(row, updates, { updated_at: nowIso() });
        if (addSold > 0) row.sold_since_restock = round2(Number(row.sold_since_restock || 0) + addSold);
        if (subSold > 0) row.sold_since_restock = Math.max(0, round2(Number(row.sold_since_restock || 0) - subSold));
      }
      return [{ affectedRows: row ? 1 : 0 }];
    }

    // ---- PRODUCTS ----
    if (upper.startsWith("INSERT INTO PRODUCTS")) {
      const [
        sku,
        barcode,
        name,
        category,
        unit,
        cost_price,
        selling_price,
        stock_quantity,
        reorder_level,
        description,
      ] = params;
      return [
        insertRow("products", {
          sku,
          barcode,
          name,
          category,
          unit,
          cost_price,
          selling_price,
          stock_quantity,
          starting_stock: stock_quantity,
          sold_since_restock: 0,
          reorder_level,
          description,
          is_active: 1,
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM PRODUCTS")) {
      return [
        [{ total: applyWhere(state.tables.products, sql, params).length }],
      ];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM PRODUCTS")) {
      return [
        applyLimitOffset(
          applyWhere(state.tables.products, sql, params),
          sql,
          params,
        ),
      ];
    }
    if (upper.startsWith("UPDATE PRODUCTS")) {
      if (
        upper.includes(
          "SOLD_SINCE_RESTOCK = COALESCE(SOLD_SINCE_RESTOCK, 0) + ?",
        )
      ) {
        const [inc, id] = params;
        const prod = state.tables.products.find((p) => p.id == id);
        if (prod) {
          prod.sold_since_restock = round2(
            Number(prod.sold_since_restock || 0) + Number(inc),
          );
          prod.updated_at = nowIso();
        }
        return [{ affectedRows: prod ? 1 : 0 }];
      }
      if (
        upper.includes(
          "SOLD_SINCE_RESTOCK = GREATEST(0, COALESCE(SOLD_SINCE_RESTOCK, 0) - ?)",
        )
      ) {
        const [dec, id] = params;
        const prod = state.tables.products.find((p) => p.id == id);
        if (prod) {
          prod.sold_since_restock = Math.max(
            0,
            round2(Number(prod.sold_since_restock || 0) - Number(dec)),
          );
          prod.updated_at = nowIso();
        }
        return [{ affectedRows: prod ? 1 : 0 }];
      }
      const { updates, remainingParams } = parseSetFields(sql, params);
      const prod = state.tables.products.find(
        (p) => p.id == remainingParams[0],
      );
      if (prod) Object.assign(prod, updates, { updated_at: nowIso() });
      return [{ affectedRows: prod ? 1 : 0 }];
    }

    // ---- CUSTOMERS ----
    if (upper.startsWith("INSERT INTO CUSTOMERS")) {
      const [full_name, phone, email, address, notes] = params;
      return [
        insertRow("customers", {
          full_name,
          phone,
          email,
          address,
          notes,
          is_active: 1,
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM CUSTOMERS")) {
      return [
        [{ total: applyWhere(state.tables.customers, sql, params).length }],
      ];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM CUSTOMERS")) {
      return [
        applyLimitOffset(
          applyWhere(state.tables.customers, sql, params),
          sql,
          params,
        ),
      ];
    }
    if (upper.startsWith("UPDATE CUSTOMERS")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const cust = state.tables.customers.find(
        (c) => c.id == remainingParams[0],
      );
      if (cust) Object.assign(cust, updates, { updated_at: nowIso() });
      return [{ affectedRows: cust ? 1 : 0 }];
    }

    // ---- SALES ----
    if (upper.startsWith("INSERT INTO SALES")) {
      const [
        receipt_number,
        cashier_id,
        customer_name,
        subtotal,
        total_amount,
        payment_mode,
        notes,
      ] = params;
      return [
        insertRow("sales", {
          receipt_number,
          cashier_id,
          customer_name,
          subtotal,
          total_amount,
          payment_mode,
          status: "COMPLETED",
          notes,
          cancelled_by: null,
          cancelled_at: null,
          cancellation_reason: null,
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM SALES")) {
      return [[{ total: applyWhere(state.tables.sales, sql, params).length }]];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM SALES")) {
      const fromSalesIdx = upper.indexOf("FROM SALES");
      const outerSql = sql.slice(fromSalesIdx);
      const enriched = applyWhere(state.tables.sales, outerSql, params).map(
        (s) => {
          const u = state.tables.users.find((x) => x.id === s.cashier_id);
          const cu = state.tables.users.find((x) => x.id === s.cancelled_by);
          const activeAllocs = state.tables.payment_allocations.filter(
            (pa) => pa.sale_id === s.id && pa.status === "COMPLETED",
          );
          const sumMethod = (m) =>
            round2(
              activeAllocs
                .filter((pa) => pa.method === m)
                .reduce((a, pa) => a + Number(pa.amount), 0),
            );
          return {
            ...s,
            cashier_name: u?.full_name || null,
            cancelled_by_name: cu?.full_name || null,
            cash_amount: sumMethod("CASH"),
            bank_amount: sumMethod("BANK"),
            borrow_amount: sumMethod("BORROW"),
          };
        },
      );
      enriched.sort((a, b) => b.id - a.id);
      return [applyLimitOffset(enriched, sql, params)];
    }
    if (upper.startsWith("UPDATE SALES")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const sale = state.tables.sales.find((s) => s.id == remainingParams[0]);
      if (sale) Object.assign(sale, updates, { updated_at: nowIso() });
      return [{ affectedRows: sale ? 1 : 0 }];
    }

    // ---- SALE ITEMS HISTORY (Feature #7) ----
    if (upper.includes("AS ITEM_ID") && upper.includes("FROM SALE_ITEMS SI")) {
      const joined = state.tables.sale_items.map((si) => {
        const s = state.tables.sales.find((x) => x.id === si.sale_id) || {};
        const p =
          state.tables.products.find((x) => x.id === si.product_id) || {};
        const u = state.tables.users.find((x) => x.id === s.cashier_id) || {};
        return {
          item_id: si.id,
          sale_id: si.sale_id,
          receipt_number: s.receipt_number,
          sale_date: s.created_at,
          created_at: s.created_at,
          customer_name: s.customer_name,
          cashier_id: s.cashier_id,
          cashier_name: u.full_name || null,
          payment_mode: s.payment_mode,
          sale_status: s.status,
          status: s.status,
          transaction_total: s.total_amount,
          product_id: si.product_id,
          product_sku: p.sku || null,
          product_name: si.product_name,
          quantity: si.quantity,
          unit_price: si.unit_price,
          subtotal: si.subtotal,
        };
      });
      const rows = applyWhere(joined, sql, params);
      return [applyLimitOffset(rows, sql, params)];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM SALE_ITEMS SI")) {
      const joined = state.tables.sale_items.map((si) => {
        const s = state.tables.sales.find((x) => x.id === si.sale_id) || {};
        return {
          ...si,
          cashier_id: s.cashier_id,
          status: s.status,
          payment_mode: s.payment_mode,
          created_at: s.created_at,
        };
      });
      return [[{ total: applyWhere(joined, sql, params).length }]];
    }

    // ---- TAX SETTINGS ----
    if (upper.startsWith("SELECT") && upper.includes("FROM TAX_SETTINGS")) {
      return [state.tables.tax_settings.slice(0, 1)];
    }
    if (upper.startsWith("INSERT INTO TAX_SETTINGS")) {
      const [
        annual_tax,
        monthly_reserve,
        accumulated_reserve,
        months_added,
        months_history_json,
        updated_by,
      ] =
        params.length >= 6
          ? params
          : [params[0], params[1], params[2], 0, "[]", params[3]];
      return [
        insertRow("tax_settings", {
          annual_tax,
          monthly_reserve,
          accumulated_reserve,
          months_added,
          months_history_json,
          updated_by,
        }),
      ];
    }
    if (upper.startsWith("UPDATE TAX_SETTINGS")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const row = state.tables.tax_settings.find(
        (t) => t.id == remainingParams[0],
      );
      if (row) Object.assign(row, updates, { updated_at: nowIso() });
      return [{ affectedRows: row ? 1 : 0 }];
    }

    // ---- BORROW IDS (Feature #6 & #13) ----
    if (upper.startsWith("INSERT INTO BORROW_IDS")) {
      const [
        borrow_id,
        customer_id,
        credit_limit,
        issued_by,
        notes,
        eligibility_reason,
      ] = params;
      return [
        insertRow("borrow_ids", {
          borrow_id,
          customer_id,
          status: "ACTIVE",
          credit_limit,
          issued_by,
          notes,
          eligibility_reason,
          issued_at: nowIso(),
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM BORROW_IDS")) {
      const joined = state.tables.borrow_ids.map((b) => {
        const c =
          state.tables.customers.find((x) => x.id === b.customer_id) || {};
        return { ...b, full_name: c.full_name, phone: c.phone };
      });
      return [[{ total: applyWhere(joined, sql, params).length }]];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM BORROW_IDS")) {
      const fromIdx = upper.indexOf("FROM BORROW_IDS");
      const outerSql = sql.slice(fromIdx);
      const joined = state.tables.borrow_ids.map((b) => {
        const c =
          state.tables.customers.find((x) => x.id === b.customer_id) || {};
        const u = state.tables.users.find((x) => x.id === b.issued_by) || {};
        const outstanding = round2(
          state.tables.debts
            .filter(
              (d) =>
                d.customer_id === b.customer_id &&
                (d.status === "OPEN" || d.status === "PARTIAL"),
            )
            .reduce((a, d) => a + Number(d.outstanding_balance), 0),
        );
        return {
          ...b,
          customer_name: c.full_name || null,
          customer_phone: c.phone || null,
          customer_is_active: c.is_active ?? 1,
          issued_by_name: u.full_name || null,
          outstanding_debt: outstanding,
        };
      });
      return [
        applyLimitOffset(applyWhere(joined, outerSql, params), sql, params),
      ];
    }
    if (upper.startsWith("UPDATE BORROW_IDS")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const row = state.tables.borrow_ids.find(
        (b) => b.id == remainingParams[0],
      );
      if (row) Object.assign(row, updates, { updated_at: nowIso() });
      return [{ affectedRows: row ? 1 : 0 }];
    }

    // ---- PROCUREMENT REQUESTS (Feature #5 & #7-11 + Package Variants) ----
    if (upper.startsWith("INSERT INTO PROCUREMENT_REQUESTS")) {
      const [
        request_code,
        batch_code,
        product_id,
        variant_id,
        is_new_product,
        product_name,
        category,
        unit,
        package_type,
        package_label,
        package_size_value,
        package_size_unit,
        units_per_package,
        variant_barcode,
        selling_price,
        reorder_level,
        description,
        supplier_id,
        company_name,
        quantity,
        purchase_cost,
        buy_cost_total,
        transport_expense,
        loading_expense,
        other_expense,
        total_acquisition_cost,
        cost_per_unit,
        purchase_date,
        requested_by,
      ] = params;
      return [
        insertRow("procurement_requests", {
          request_code,
          batch_code,
          product_id,
          variant_id,
          is_new_product,
          product_name,
          category,
          unit,
          package_type,
          package_label,
          package_size_value,
          package_size_unit,
          units_per_package,
          variant_barcode,
          selling_price,
          reorder_level,
          description,
          supplier_id,
          company_name,
          quantity,
          purchase_cost,
          buy_cost_total,
          transport_expense,
          loading_expense,
          other_expense,
          total_acquisition_cost,
          cost_per_unit,
          purchase_date,
          status: "PENDING",
          mismatch_reason: null,
          mismatch_reported_at: null,
          mismatch_reported_by: null,
          confirmed_by: null,
          confirmed_at: null,
          inventory_movement_id: null,
          requested_by,
        }),
      ];
    }
    if (
      upper.startsWith("SELECT COUNT(*) AS TOTAL FROM PROCUREMENT_REQUESTS")
    ) {
      return [
        [
          {
            total: applyWhere(state.tables.procurement_requests, sql, params)
              .length,
          },
        ],
      ];
    }
    if (
      upper.startsWith("SELECT") &&
      upper.includes("FROM PROCUREMENT_REQUESTS")
    ) {
      const joined = state.tables.procurement_requests.map((pr) => {
        const p = state.tables.products.find((x) => x.id === pr.product_id);
        const s = state.tables.suppliers.find((x) => x.id === pr.supplier_id);
        const u = state.tables.users.find((x) => x.id === pr.requested_by);
        return {
          ...pr,
          product_sku: p?.sku || null,
          supplier_name: s?.name || null,
          requested_by_name: u?.full_name || null,
        };
      });
      return [applyLimitOffset(applyWhere(joined, sql, params), sql, params)];
    }
    if (upper.startsWith("UPDATE PROCUREMENT_REQUESTS")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const row = state.tables.procurement_requests.find(
        (p) => p.id == remainingParams[0],
      );
      if (row) Object.assign(row, updates, { updated_at: nowIso() });
      return [{ affectedRows: row ? 1 : 0 }];
    }

    // ---- DELIVERY REQUESTS (Feature #9) ----
    if (upper.startsWith("INSERT INTO DELIVERY_REQUESTS")) {
      const [
        delivery_code,
        sale_id,
        receipt_number,
        customer_name,
        cashier_id,
        notes,
      ] = params;
      return [
        insertRow("delivery_requests", {
          delivery_code,
          sale_id,
          receipt_number,
          customer_name,
          cashier_id,
          status: "PENDING",
          confirmed_by: null,
          confirmed_at: null,
          notes,
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM DELIVERY_REQUESTS")) {
      return [
        [
          {
            total: applyWhere(state.tables.delivery_requests, sql, params)
              .length,
          },
        ],
      ];
    }
    if (
      upper.startsWith("SELECT") &&
      upper.includes("FROM DELIVERY_REQUESTS")
    ) {
      const joined = state.tables.delivery_requests.map((dr) => {
        const u = state.tables.users.find((x) => x.id === dr.cashier_id);
        const s = state.tables.sales.find((x) => x.id === dr.sale_id);
        return {
          ...dr,
          cashier_name: u?.full_name || null,
          sale_total_amount: s?.total_amount,
          sale_status: s?.status,
        };
      });
      return [applyLimitOffset(applyWhere(joined, sql, params), sql, params)];
    }
    if (upper.startsWith("UPDATE DELIVERY_REQUESTS")) {
      if (upper.includes("SET STATUS = 'CANCELLED' WHERE SALE_ID = ?")) {
        const saleId = params[0];
        let count = 0;
        for (const dr of state.tables.delivery_requests) {
          if (dr.sale_id == saleId && dr.status !== "DELIVERED") {
            dr.status = "CANCELLED";
            count++;
          }
        }
        return [{ affectedRows: count }];
      }
      const { updates, remainingParams } = parseSetFields(sql, params);
      const row = state.tables.delivery_requests.find(
        (d) => d.id == remainingParams[0],
      );
      if (row) Object.assign(row, updates, { updated_at: nowIso() });
      return [{ affectedRows: row ? 1 : 0 }];
    }

    // ---- DAILY CLOSINGS (Feature #8) ----
    if (upper.startsWith("INSERT INTO DAILY_CLOSINGS")) {
      const [
        closing_code,
        user_id,
        role,
        closing_date,
        summary_json,
        report_filename,
        notes,
      ] = params;
      return [
        insertRow("daily_closings", {
          closing_code,
          user_id,
          role,
          closing_date,
          summary_json,
          report_filename,
          status: "SUBMITTED",
          notes,
          submitted_at: nowIso(),
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM DAILY_CLOSINGS")) {
      return [
        [
          {
            total: applyWhere(state.tables.daily_closings, sql, params).length,
          },
        ],
      ];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM DAILY_CLOSINGS")) {
      const joined = state.tables.daily_closings.map((dc) => {
        const u = state.tables.users.find((x) => x.id === dc.user_id);
        return {
          ...dc,
          user_name: u?.full_name || null,
          user_username: u?.username || null,
        };
      });
      return [applyLimitOffset(applyWhere(joined, sql, params), sql, params)];
    }

    // ---- SALE ITEMS ----
    if (upper.startsWith('INSERT INTO SALE_ITEMS')) {
      const [sale_id, product_id, variant_id, product_name, variant_label, unit_price, unit_cost, quantity, subtotal] = params.length >= 9
        ? params
        : [params[0], params[1], null, params[2], null, params[3], params[4], params[5], params[6]];
      return [insertRow('sale_items', { sale_id, product_id, variant_id, product_name, variant_label, unit_price, unit_cost, quantity, subtotal })];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM SALE_ITEMS")) {
      return [applyWhere(state.tables.sale_items, sql, params)];
    }
    if (upper.startsWith("UPDATE SALE_ITEMS")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const [itemId, saleId] = remainingParams;
      const item = state.tables.sale_items.find(
        (si) => si.id == itemId && si.sale_id == saleId,
      );
      if (item) Object.assign(item, updates);
      return [{ affectedRows: item ? 1 : 0 }];
    }
    if (upper.startsWith("DELETE FROM SALE_ITEMS")) {
      const [itemId, saleId] = params;
      const idx = state.tables.sale_items.findIndex(
        (si) => si.id == itemId && si.sale_id == saleId,
      );
      if (idx !== -1) state.tables.sale_items.splice(idx, 1);
      return [{ affectedRows: idx !== -1 ? 1 : 0 }];
    }

    // ---- PAYMENTS ----
    if (upper.startsWith("INSERT INTO PAYMENTS")) {
      const [sale_id, payment_mode, total_amount, received_by] = params;
      return [
        insertRow("payments", {
          sale_id,
          payment_mode,
          total_amount,
          status: "COMPLETED",
          received_by,
          reversed_at: null,
        }),
      ];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM PAYMENTS")) {
      return [applyWhere(state.tables.payments, sql, params)];
    }
    if (upper.startsWith("UPDATE PAYMENTS")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const rows = state.tables.payments.filter(
        (p) => p.sale_id == remainingParams[0],
      );
      rows.forEach((p) => Object.assign(p, updates, { updated_at: nowIso() }));
      return [{ affectedRows: rows.length }];
    }

    // ---- PAYMENT ALLOCATIONS ----
    if (upper.startsWith("INSERT INTO PAYMENT_ALLOCATIONS")) {
      const [
        payment_id,
        sale_id,
        method,
        amount,
        customer_id,
        reference_code,
        notes,
      ] = params;
      return [
        insertRow("payment_allocations", {
          payment_id,
          sale_id,
          method,
          amount,
          customer_id,
          reference_code,
          status: "COMPLETED",
          notes,
        }),
      ];
    }
    if (
      upper.startsWith("SELECT") &&
      upper.includes("FROM PAYMENT_ALLOCATIONS")
    ) {
      const enriched = applyWhere(
        state.tables.payment_allocations,
        sql,
        params,
      ).map((pa) => {
        const c = state.tables.customers.find((x) => x.id === pa.customer_id);
        return { ...pa, customer_name: c?.full_name || null };
      });
      return [enriched];
    }
    if (upper.startsWith("UPDATE PAYMENT_ALLOCATIONS")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const byId = /WHERE\s+ID\s*=\s*\?/i.test(upper);
      const rows = byId
        ? state.tables.payment_allocations.filter(
            (pa) => pa.id == remainingParams[0],
          )
        : state.tables.payment_allocations.filter(
            (pa) => pa.sale_id == remainingParams[0],
          );
      rows.forEach((pa) =>
        Object.assign(pa, updates, { updated_at: nowIso() }),
      );
      return [{ affectedRows: rows.length }];
    }

    // ---- DEBTS ----
    if (upper.startsWith("INSERT INTO DEBTS")) {
      const [
        borrow_id,
        customer_id,
        sale_id,
        payment_allocation_id,
        customer_borrow_id_id,
        issued_borrow_code,
        principal_amount,
        outstanding_balance,
        due_date,
        notes,
        created_by,
      ] = params;
      return [
        insertRow("debts", {
          borrow_id,
          customer_id,
          sale_id,
          payment_allocation_id,
          customer_borrow_id_id,
          issued_borrow_code,
          principal_amount,
          amount_paid: 0,
          outstanding_balance,
          status: "OPEN",
          due_date,
          notes,
          created_by,
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM DEBTS")) {
      return [[{ total: applyWhere(state.tables.debts, sql, params).length }]];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM DEBTS")) {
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
    if (upper.startsWith("UPDATE DEBTS")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const debt = state.tables.debts.find((d) => d.id == remainingParams[0]);
      if (debt) Object.assign(debt, updates, { updated_at: nowIso() });
      return [{ affectedRows: debt ? 1 : 0 }];
    }

    // ---- DEBT REPAYMENTS ----
    if (upper.startsWith("INSERT INTO DEBT_REPAYMENTS")) {
      const [
        debt_id,
        customer_id,
        amount,
        method,
        reference_code,
        notes,
        received_by,
      ] = params;
      return [
        insertRow("debt_repayments", {
          debt_id,
          customer_id,
          amount,
          method,
          reference_code,
          notes,
          received_by,
        }),
      ];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM DEBT_REPAYMENTS")) {
      const enriched = applyWhere(
        state.tables.debt_repayments,
        sql,
        params,
      ).map((dp) => {
        const u = state.tables.users.find((x) => x.id === dp.received_by);
        return { ...dp, received_by_name: u?.full_name || null };
      });
      return [enriched];
    }

    // ---- INVENTORY MOVEMENTS ----
    if (upper.startsWith("INSERT INTO INVENTORY_MOVEMENTS")) {
      const [
        product_id, variant_id, variant_label, movement_type, quantity, quantity_before, quantity_after,
        unit_cost, transport_expense, loading_expense, other_expense, total_acquisition_cost,
        supplier_id, reason, damage_or_expiry_details, movement_date,
        reference_type, reference_id, performed_by,
      ] = params.length >= 19
        ? params
        : [params[0], null, null, ...params.slice(1)];
      return [insertRow('inventory_movements', {
        product_id, variant_id, variant_label, movement_type, quantity, quantity_before, quantity_after,
        unit_cost, transport_expense, loading_expense, other_expense, total_acquisition_cost,
        supplier_id, reason, damage_or_expiry_details, movement_date,
        reference_type, reference_id, performed_by,
      })];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM INVENTORY_MOVEMENTS")) {
      return [
        [
          {
            total: applyWhere(state.tables.inventory_movements, sql, params)
              .length,
          },
        ],
      ];
    }
    if (
      upper.startsWith("SELECT") &&
      upper.includes("FROM INVENTORY_MOVEMENTS")
    ) {
      const enriched = applyWhere(
        state.tables.inventory_movements,
        sql,
        params,
      ).map((im) => {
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

    // ---- EXPENSES ----
    if (upper.startsWith("INSERT INTO EXPENSES")) {
      const [
        category,
        title,
        amount,
        payment_method,
        expense_date,
        reference_code,
        reference_type,
        reference_id,
        notes,
        recorded_by,
      ] = params;
      return [
        insertRow("expenses", {
          category,
          title,
          amount,
          payment_method,
          expense_date,
          reference_code,
          reference_type,
          reference_id,
          notes,
          recorded_by,
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM EXPENSES")) {
      return [
        [{ total: applyWhere(state.tables.expenses, sql, params).length }],
      ];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM EXPENSES")) {
      const enriched = applyWhere(state.tables.expenses, sql, params).map(
        (e) => {
          const u = state.tables.users.find((x) => x.id === e.recorded_by);
          return { ...e, recorded_by_name: u?.full_name || null };
        },
      );
      return [applyLimitOffset(enriched, sql, params)];
    }
    if (upper.startsWith("UPDATE EXPENSES")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const exp = state.tables.expenses.find((e) => e.id == remainingParams[0]);
      if (exp) Object.assign(exp, updates, { updated_at: nowIso() });
      return [{ affectedRows: exp ? 1 : 0 }];
    }

    // ---- NOTIFICATIONS ----
    if (upper.startsWith("INSERT INTO NOTIFICATIONS")) {
      const [
        user_id,
        target_role,
        type,
        title,
        message,
        reference_type,
        reference_id,
      ] = params;
      return [
        insertRow("notifications", {
          user_id,
          target_role,
          type,
          title,
          message,
          reference_type,
          reference_id,
          is_read: 0,
          read_at: null,
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM NOTIFICATIONS")) {
      return [
        [{ total: applyWhere(state.tables.notifications, sql, params).length }],
      ];
    }
    if (
      upper.startsWith("SELECT COUNT(*) AS UNREAD_COUNT FROM NOTIFICATIONS")
    ) {
      const [uid, role] = params;
      const unread = state.tables.notifications.filter(
        (n) =>
          Number(n.is_read) === 0 &&
          (n.user_id == uid ||
            n.target_role === role ||
            n.target_role === "ALL"),
      );
      return [[{ unread_count: unread.length }]];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM NOTIFICATIONS")) {
      const rows = applyWhere(state.tables.notifications, sql, params).sort(
        (a, b) => b.id - a.id,
      );
      return [applyLimitOffset(rows, sql, params)];
    }
    if (upper.startsWith("UPDATE NOTIFICATIONS")) {
      if (upper.includes("WHERE IS_READ = 0")) {
        const [uid, role] = params;
        let count = 0;
        for (const n of state.tables.notifications) {
          if (
            Number(n.is_read) === 0 &&
            (n.user_id == uid ||
              n.target_role === role ||
              n.target_role === "ALL")
          ) {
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
    if (upper.startsWith("INSERT INTO AUDIT_LOGS")) {
      const [
        user_id,
        action,
        entity_type,
        entity_id,
        metadata,
        ip_address,
        user_agent,
      ] = params;
      return [
        insertRow("audit_logs", {
          user_id,
          action,
          entity_type,
          entity_id,
          metadata: metadata ? JSON.parse(metadata) : null,
          ip_address,
          user_agent,
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM AUDIT_LOGS")) {
      return [
        [{ total: applyWhere(state.tables.audit_logs, sql, params).length }],
      ];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM AUDIT_LOGS")) {
      const enriched = applyWhere(state.tables.audit_logs, sql, params).map(
        (al) => {
          const u = state.tables.users.find((x) => x.id === al.user_id);
          return {
            ...al,
            user_name: u?.full_name || null,
            user_username: u?.username || null,
            user_role: u?.role || null,
          };
        },
      );
      enriched.sort((a, b) => b.id - a.id);
      return [applyLimitOffset(enriched, sql, params)];
    }

    // ---- PRODUCT REQUESTS ----
    if (upper.startsWith("INSERT INTO PRODUCT_REQUESTS")) {
      const [
        product_name,
        category,
        requested_quantity,
        unit,
        notes,
        requested_by,
      ] = params;
      return [
        insertRow("product_requests", {
          product_name,
          category,
          requested_quantity,
          unit,
          notes,
          status: "PENDING",
          requested_by,
          handled_by: null,
          handler_notes: null,
          handled_at: null,
        }),
      ];
    }
    if (upper.startsWith("SELECT COUNT(*) AS TOTAL FROM PRODUCT_REQUESTS")) {
      return [
        [
          {
            total: applyWhere(state.tables.product_requests, sql, params)
              .length,
          },
        ],
      ];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM PRODUCT_REQUESTS")) {
      const enriched = applyWhere(
        state.tables.product_requests,
        sql,
        params,
      ).map((pr) => {
        const u = state.tables.users.find((x) => x.id === pr.requested_by);
        const h = state.tables.users.find((x) => x.id === pr.handled_by);
        return {
          ...pr,
          requested_by_name: u?.full_name || null,
          handled_by_name: h?.full_name || null,
        };
      });
      enriched.sort((a, b) => b.id - a.id);
      return [applyLimitOffset(enriched, sql, params)];
    }
    if (upper.startsWith("UPDATE PRODUCT_REQUESTS")) {
      const { updates, remainingParams } = parseSetFields(sql, params);
      const pr = state.tables.product_requests.find(
        (x) => x.id == remainingParams[0],
      );
      if (pr) Object.assign(pr, updates, { updated_at: nowIso() });
      return [{ affectedRows: pr ? 1 : 0 }];
    }

    if (upper.startsWith("INSERT INTO CREDIT_PURCHASES")) {
      const hasFkCols = upper.includes("SALE_ITEM_ID");
      const row = hasFkCols
        ? insertRow("credit_purchases", {
            credit_code: params[0],
            sale_id: params[1],
            sale_item_id: params[2],
            debt_id: null,
            product_id: params[3],
            variant_id: params[4],
            buyer_name: params[5],
            buyer_fan: params[6],
            product_name: params[7],
            quantity: Number(params[8]),
            unit_price: Number(params[9]),
            total_amount: Number(params[10]),
            amount_paid: 0,
            amount_owed: Number(params[11]),
            status: "OPEN",
            notes: params[12] || null,
            recorded_by: params[13],
          })
        : insertRow("credit_purchases", {
            credit_code: params[0],
            sale_id: null,
            sale_item_id: null,
            debt_id: null,
            product_id: null,
            variant_id: null,
            buyer_name: params[1],
            buyer_fan: params[2],
            product_name: params[3],
            quantity: Number(params[4]),
            unit_price: Number(params[5]),
            total_amount: Number(params[6]),
            amount_paid: 0,
            amount_owed: Number(params[7]),
            status: "OPEN",
            notes: params[8] || null,
            recorded_by: params[9],
          });
      return [{ insertId: row.id, affectedRows: 1 }];
    }
    if (upper.startsWith("SELECT") && upper.includes("FROM CREDIT_PURCHASES")) {
      let rows = [...state.tables.credit_purchases];
      if (upper.includes("DEBT_ID = ?") && upper.includes("IN ('OPEN', 'PARTIAL')")) {
        const [debtId, saleId, notesLike] = params;
        rows = rows.filter(
          (r) =>
            (r.status === "OPEN" || r.status === "PARTIAL") &&
            ((r.debt_id && r.debt_id == debtId) ||
              (r.sale_id && r.sale_id == saleId) ||
              (notesLike !== "__NONE__" && likeMatch(r.notes, notesLike)))
        );
        rows.sort((a, b) => a.id - b.id);
        return [rows];
      }
      if (upper.includes("WHERE NOTES LIKE ?") && upper.includes("IN ('OPEN', 'PARTIAL')")) {
        rows = rows.filter(
          (r) =>
            likeMatch(r.notes, params[0]) &&
            (r.status === "OPEN" || r.status === "PARTIAL")
        );
        rows.sort((a, b) => a.id - b.id);
        return [rows];
      }
      if (upper.includes("WHERE BUYER_FAN = ?")) {
        rows = rows.filter((r) => r.buyer_fan === params[0]);
        rows.sort((a, b) => b.id - a.id);
        return [rows];
      }
      if (upper.startsWith("SELECT COUNT(*)")) {
        return [[{ total: rows.length }]];
      }
      rows.sort((a, b) => b.id - a.id);
      return [applyLimitOffset(rows, sql, params)];
    }
    if (upper.startsWith("UPDATE CREDIT_PURCHASES")) {
      if (upper.includes("SET AMOUNT_PAID = ?, AMOUNT_OWED = ?, STATUS = ?")) {
        const [amount_paid, amount_owed, status, id] = params;
        const cp = state.tables.credit_purchases.find((r) => r.id == id);
        if (cp) {
          cp.amount_paid = Number(amount_paid);
          cp.amount_owed = Number(amount_owed);
          cp.status = status;
          cp.updated_at = nowIso();
        }
        return [{ affectedRows: cp ? 1 : 0 }];
      }
      if (upper.includes("SET QUANTITY = ?") && upper.includes("SALE_ITEM_ID = ?")) {
        const [nextQty, nextSubtotal1, nextSubtotal2, nextSubtotal3, itemId, saleId, notesLike, prodName] = params;
        let affected = 0;
        for (const cp of state.tables.credit_purchases) {
          const matched =
            (cp.sale_item_id && cp.sale_item_id == itemId) ||
            (((cp.sale_id && cp.sale_id == saleId) || likeMatch(cp.notes, notesLike)) &&
              cp.product_name === prodName);
          if (matched && cp.status !== "CLOSED") {
            cp.quantity = Number(nextQty);
            cp.total_amount = Number(nextSubtotal1);
            cp.amount_owed = Math.max(0, round2(Number(nextSubtotal2) - Number(cp.amount_paid || 0)));
            if (Number(nextSubtotal3) - Number(cp.amount_paid || 0) <= 0) cp.status = "CLOSED";
            cp.updated_at = nowIso();
            affected++;
          }
        }
        return [{ affectedRows: affected }];
      }
      if (upper.includes("STATUS = 'CLOSED'") && upper.includes("SALE_ITEM_ID = ?")) {
        const [itemId, saleId, notesLike, prodName] = params;
        let affected = 0;
        for (const cp of state.tables.credit_purchases) {
          const matched =
            (cp.sale_item_id && cp.sale_item_id == itemId) ||
            (((cp.sale_id && cp.sale_id == saleId) || likeMatch(cp.notes, notesLike)) &&
              cp.product_name === prodName);
          if (matched && cp.status !== "CLOSED") {
            cp.status = "CLOSED";
            cp.amount_owed = 0;
            cp.updated_at = nowIso();
            affected++;
          }
        }
        return [{ affectedRows: affected }];
      }
      if (upper.includes("STATUS = 'CLOSED'") && upper.includes("SALE_ID = ?")) {
        const [saleId, notesLike] = params;
        let affected = 0;
        for (const cp of state.tables.credit_purchases) {
          const matched = (cp.sale_id && cp.sale_id == saleId) || likeMatch(cp.notes, notesLike);
          if (matched && cp.status !== "CLOSED") {
            cp.status = "CLOSED";
            cp.amount_owed = 0;
            cp.updated_at = nowIso();
            affected++;
          }
        }
        return [{ affectedRows: affected }];
      }
      if (upper.includes("SET QUANTITY = ?") && upper.includes("PRODUCT_NAME = ?")) {
        const [nextQty, nextSubtotal1, nextSubtotal2, nextSubtotal3, notesLike, prodName] = params;
        let affected = 0;
        for (const cp of state.tables.credit_purchases) {
          if (likeMatch(cp.notes, notesLike) && cp.product_name === prodName && cp.status !== "CLOSED") {
            cp.quantity = Number(nextQty);
            cp.total_amount = Number(nextSubtotal1);
            cp.amount_owed = Math.max(0, round2(Number(nextSubtotal2) - Number(cp.amount_paid || 0)));
            if (Number(nextSubtotal3) - Number(cp.amount_paid || 0) <= 0) cp.status = "CLOSED";
            cp.updated_at = nowIso();
            affected++;
          }
        }
        return [{ affectedRows: affected }];
      }
      if (upper.includes("STATUS = 'CLOSED'")) {
        const [notesLike] = params;
        let affected = 0;
        for (const cp of state.tables.credit_purchases) {
          if (likeMatch(cp.notes, notesLike) && cp.status !== "CLOSED") {
            cp.status = "CLOSED";
            cp.amount_owed = 0;
            cp.updated_at = nowIso();
            affected++;
          }
        }
        return [{ affectedRows: affected }];
      }
    }

    throw new Error(`MockDB unhandled query: ${sql}`);
  }

  return {
    reset() {
      state = createInitialState();
    },
    seedUser(user) {
      return insertRow("users", user);
    },
    query: executeQuery,
    async getConnection() {
      let snapshot = null;
      return {
        query: executeQuery,
        async beginTransaction() {
          snapshot = cloneState(state);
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
