import { query } from '../config/db.js';

function buildDateFilter(column, startDate, endDate, params) {
  const clauses = [];
  if (startDate) {
    clauses.push(`${column} >= ?`);
    params.push(startDate);
  }
  if (endDate) {
    clauses.push(`${column} <= ?`);
    params.push(endDate);
  }
  return clauses;
}

export async function getSalesTotals({ startDate, endDate } = {}) {
  const params = [];
  const clauses = ["status = 'COMPLETED'", ...buildDateFilter('DATE(created_at)', startDate, endDate, params)];
  const rows = await query(
    `SELECT
       COUNT(*) AS total_transactions,
       COALESCE(SUM(total_amount), 0) AS total_sales
     FROM sales
     WHERE ${clauses.join(' AND ')}`,
    params
  );

  const cancelledParams = [];
  const cancelledClauses = [
    "status = 'CANCELLED'",
    ...buildDateFilter('DATE(created_at)', startDate, endDate, cancelledParams),
  ];
  const cancelledRows = await query(
    `SELECT COUNT(*) AS cancelled_count, COALESCE(SUM(total_amount), 0) AS cancelled_amount
     FROM sales
     WHERE ${cancelledClauses.join(' AND ')}`,
    cancelledParams
  );

  return {
    total_transactions: Number(rows[0]?.total_transactions || 0),
    total_sales: Number(rows[0]?.total_sales || 0),
    cancelled_transactions: Number(cancelledRows[0]?.cancelled_count || 0),
    cancelled_amount: Number(cancelledRows[0]?.cancelled_amount || 0),
  };
}

export async function getAllocationsCollected({ startDate, endDate } = {}) {
  const params = [];
  const clauses = [
    "s.status = 'COMPLETED'",
    "pa.status = 'COMPLETED'",
    ...buildDateFilter('DATE(s.created_at)', startDate, endDate, params),
  ];
  return query(
    `SELECT pa.method, COALESCE(SUM(pa.amount), 0) AS total_amount
     FROM payment_allocations pa
     JOIN sales s ON s.id = pa.sale_id
     WHERE ${clauses.join(' AND ')}
     GROUP BY pa.method`,
    params
  );
}

export async function getDebtRepaymentsCollected({ startDate, endDate } = {}) {
  const params = [];
  const clauses = buildDateFilter('DATE(created_at)', startDate, endDate, params);
  const whereClause = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return query(
    `SELECT method, COALESCE(SUM(amount), 0) AS total_amount
     FROM debt_repayments
     ${whereClause}
     GROUP BY method`,
    params
  );
}

export async function getCostOfGoodsSold({ startDate, endDate } = {}) {
  const params = [];
  const clauses = ["s.status = 'COMPLETED'", ...buildDateFilter('DATE(s.created_at)', startDate, endDate, params)];
  const rows = await query(
    `SELECT COALESCE(SUM(si.unit_cost * si.quantity), 0) AS cogs
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE ${clauses.join(' AND ')}`,
    params
  );
  return Number(rows[0]?.cogs || 0);
}

export async function getBestSellingProducts({ startDate, endDate, limit = 10 } = {}) {
  const params = [];
  const clauses = ["s.status = 'COMPLETED'", ...buildDateFilter('DATE(s.created_at)', startDate, endDate, params)];
  return query(
    `SELECT
       si.product_id,
       si.product_name,
       COALESCE(SUM(si.quantity), 0) AS total_quantity_sold,
       COALESCE(SUM(si.subtotal), 0) AS total_revenue,
       COALESCE(SUM(si.subtotal - (si.unit_cost * si.quantity)), 0) AS total_profit
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE ${clauses.join(' AND ')}
     GROUP BY si.product_id, si.product_name
     ORDER BY total_quantity_sold DESC, total_revenue DESC
     LIMIT ?`,
    [...params, limit]
  );
}

export async function getExpensesSummary({ startDate, endDate } = {}) {
  const params = [];
  const clauses = buildDateFilter('expense_date', startDate, endDate, params);
  const whereClause = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const totalRows = await query(
    `SELECT COUNT(*) AS expense_count, COALESCE(SUM(amount), 0) AS total_expenses
     FROM expenses ${whereClause}`,
    params
  );
  const byCategory = await query(
    `SELECT category, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total_amount
     FROM expenses ${whereClause}
     GROUP BY category
     ORDER BY total_amount DESC`,
    params
  );
  return {
    expense_count: Number(totalRows[0]?.expense_count || 0),
    total_expenses: Number(totalRows[0]?.total_expenses || 0),
    by_category: byCategory,
  };
}

export async function getDebtSummary() {
  const rows = await query(
    `SELECT
       COUNT(*) AS total_debts,
       COALESCE(SUM(principal_amount), 0) AS total_borrowed,
       COALESCE(SUM(amount_paid), 0) AS total_repaid,
       COALESCE(SUM(outstanding_balance), 0) AS total_outstanding
     FROM debts
     WHERE status <> 'CANCELLED'`
  );
  return rows[0];
}

export async function getInventoryValuation() {
  const rows = await query(
    `SELECT
       COUNT(*) AS total_products,
       COALESCE(SUM(stock_quantity), 0) AS total_units,
       COALESCE(SUM(stock_quantity * cost_price), 0) AS cost_value,
       COALESCE(SUM(stock_quantity * selling_price), 0) AS retail_value,
       SUM(CASE WHEN stock_quantity <= reorder_level AND stock_quantity > 0 THEN 1 ELSE 0 END) AS low_stock_count,
       SUM(CASE WHEN stock_quantity <= 0 THEN 1 ELSE 0 END) AS out_of_stock_count
     FROM products
     WHERE is_active = 1`
  );
  return rows[0];
}
