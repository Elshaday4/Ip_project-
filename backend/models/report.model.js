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

export async function getSalesSummary({ startDate, endDate } = {}) {
  const params = [];
  const clauses = ["status = 'completed'", ...buildDateFilter('DATE(created_at)', startDate, endDate, params)];
  const rows = await query(
    `SELECT
       COUNT(*) AS total_transactions,
       COALESCE(SUM(subtotal), 0) AS gross_sales,
       COALESCE(SUM(discount_amount), 0) AS total_discounts,
       COALESCE(SUM(tax_amount), 0) AS total_tax,
       COALESCE(SUM(total_amount), 0) AS net_sales,
       COALESCE(SUM(amount_paid), 0) AS total_collected,
       COALESCE(SUM(debt_amount), 0) AS total_credit_sales
     FROM sales
     WHERE ${clauses.join(' AND ')}`,
    params
  );

  const cancelledParams = [];
  const cancelledClauses = [
    "status = 'cancelled'",
    ...buildDateFilter('DATE(created_at)', startDate, endDate, cancelledParams),
  ];
  const cancelledRows = await query(
    `SELECT COUNT(*) AS cancelled_count, COALESCE(SUM(total_amount), 0) AS cancelled_amount
     FROM sales
     WHERE ${cancelledClauses.join(' AND ')}`,
    cancelledParams
  );

  return {
    ...rows[0],
    cancelled_transactions: Number(cancelledRows[0]?.cancelled_count || 0),
    cancelled_amount: Number(cancelledRows[0]?.cancelled_amount || 0),
  };
}

export async function getCostOfGoodsSold({ startDate, endDate } = {}) {
  const params = [];
  const clauses = ["s.status = 'completed'", ...buildDateFilter('DATE(s.created_at)', startDate, endDate, params)];
  const rows = await query(
    `SELECT COALESCE(SUM(si.unit_cost * si.quantity), 0) AS cogs
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE ${clauses.join(' AND ')}`,
    params
  );
  return Number(rows[0]?.cogs || 0);
}

export async function getPaymentBreakdown({ startDate, endDate } = {}) {
  const params = [];
  const clauses = ["s.status = 'completed'", ...buildDateFilter('DATE(s.created_at)', startDate, endDate, params)];
  return query(
    `SELECT
       sp.payment_method,
       COUNT(*) AS payment_count,
       COALESCE(SUM(sp.amount), 0) AS total_amount
     FROM sale_payments sp
     JOIN sales s ON s.id = sp.sale_id
     WHERE ${clauses.join(' AND ')}
     GROUP BY sp.payment_method
     ORDER BY total_amount DESC`,
    params
  );
}

export async function getTopProducts({ startDate, endDate, limit = 10 } = {}) {
  const params = [];
  const clauses = ["s.status = 'completed'", ...buildDateFilter('DATE(s.created_at)', startDate, endDate, params)];
  return query(
    `SELECT
       si.product_id,
       si.product_name,
       COALESCE(SUM(si.quantity), 0) AS total_quantity_sold,
       COALESCE(SUM(si.line_total), 0) AS total_revenue,
       COALESCE(SUM(si.line_total - (si.unit_cost * si.quantity)), 0) AS total_profit
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE ${clauses.join(' AND ')}
     GROUP BY si.product_id, si.product_name
     ORDER BY total_revenue DESC
     LIMIT ?`,
    [...params, limit]
  );
}

export async function getDailySalesTrend({ startDate, endDate } = {}) {
  const params = [];
  const clauses = ["status = 'completed'", ...buildDateFilter('DATE(created_at)', startDate, endDate, params)];
  return query(
    `SELECT
       DATE(created_at) AS sale_date,
       COUNT(*) AS transactions,
       COALESCE(SUM(total_amount), 0) AS total_sales,
       COALESCE(SUM(amount_paid), 0) AS total_collected,
       COALESCE(SUM(debt_amount), 0) AS total_credit
     FROM sales
     WHERE ${clauses.join(' AND ')}
     GROUP BY DATE(created_at)
     ORDER BY sale_date ASC`,
    params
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
       COALESCE(SUM(remaining_balance), 0) AS total_outstanding,
       SUM(CASE WHEN status IN ('open', 'partial') AND due_date IS NOT NULL AND due_date < CURDATE() THEN 1 ELSE 0 END) AS overdue_count,
       COALESCE(SUM(CASE WHEN status IN ('open', 'partial') AND due_date IS NOT NULL AND due_date < CURDATE() THEN remaining_balance ELSE 0 END), 0) AS overdue_amount
     FROM debts
     WHERE status <> 'cancelled'`
  );
  return rows[0];
}

export async function getDebtCollections({ startDate, endDate } = {}) {
  const params = [];
  const clauses = buildDateFilter('DATE(created_at)', startDate, endDate, params);
  const whereClause = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await query(
    `SELECT COUNT(*) AS payment_count, COALESCE(SUM(amount), 0) AS total_collected
     FROM debt_payments ${whereClause}`,
    params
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
