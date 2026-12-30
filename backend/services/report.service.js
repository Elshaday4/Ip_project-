import * as reportModel from '../models/report.model.js';
import * as productModel from '../models/product.model.js';
import * as variantModel from '../models/variant.model.js';
import { roundMoney } from '../utils/money.js';

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

function getDateRanges(referenceDate = new Date()) {
  const today = isoDate(referenceDate);

  const weekStart = new Date(referenceDate);
  weekStart.setUTCDate(weekStart.getUTCDate() - 6);

  const monthStart = new Date(Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), 1));

  return {
    daily: { startDate: today, endDate: today },
    weekly: { startDate: isoDate(weekStart), endDate: today },
    monthly: { startDate: isoDate(monthStart), endDate: today },
  };
}

function extractByMethod(rows = [], method) {
  const found = rows.find((r) => r.method === method);
  return roundMoney(found?.total_amount || 0);
}

export async function getFinancialSummary({ startDate, endDate } = {}) {
  const [sales, allocations, repayments, cogs, expenses, debtSummary, inventory, variantValuation] = await Promise.all([
    reportModel.getSalesTotals({ startDate, endDate }),
    reportModel.getAllocationsCollected({ startDate, endDate }),
    reportModel.getDebtRepaymentsCollected({ startDate, endDate }),
    reportModel.getCostOfGoodsSold({ startDate, endDate }),
    reportModel.getExpensesSummary({ startDate, endDate }),
    reportModel.getDebtSummary(),
    reportModel.getInventoryValuation(),
    variantModel.getVariantValuation().catch(() => null),
  ]);

  const cashFromSales = extractByMethod(allocations, 'CASH');
  const bankFromSales = extractByMethod(allocations, 'BANK');
  const creditFromSales = extractByMethod(allocations, 'BORROW');

  const cashFromRepayments = extractByMethod(repayments, 'CASH');
  const bankFromRepayments = extractByMethod(repayments, 'BANK');
  const totalRepaid = roundMoney(cashFromRepayments + bankFromRepayments);

  const cashCollected = roundMoney(cashFromSales + cashFromRepayments);
  const bankCollected = roundMoney(bankFromSales + bankFromRepayments);

  // Outstanding credit properly accounts for repayments (#13)
  const outstandingDebt = roundMoney(debtSummary?.total_outstanding || 0);
  const creditOutstanding = Math.max(0, roundMoney(creditFromSales - totalRepaid));

  const totalSales = roundMoney(sales.total_sales);
  const costOfGoodsSold = roundMoney(cogs);
  const grossProfit = roundMoney(totalSales - costOfGoodsSold);
  const totalExpenses = roundMoney(expenses.total_expenses);
  const netProfit = roundMoney(grossProfit - totalExpenses);

  // Monthly Expense Breakdown (#5) — each category counted exactly once
  const catSum = (cat) => {
    const row = (expenses.by_category || []).find((c) => c.category === cat);
    return roundMoney(row?.total_amount || 0);
  };
  const breakdown = {
    product_cost: costOfGoodsSold,
    transport: catSum('TRANSPORT'),
    loading: catSum('LOADING'),
    utilities: catSum('UTILITIES'),
    rent: catSum('RENT'),
    salary: catSum('SALARY'),
    other: catSum('OTHER'),
  };
  breakdown.total_monthly_expense = roundMoney(
    breakdown.product_cost +
      breakdown.transport +
      breakdown.loading +
      breakdown.utilities +
      breakdown.rent +
      breakdown.salary +
      breakdown.other
  );

  // Profit / Loss / Break-even (Neutral) (#7)
  const resultStatus = netProfit > 0 ? 'PROFIT' : netProfit < 0 ? 'LOSS' : 'NEUTRAL';

  return {
    period: { startDate: startDate || null, endDate: endDate || null },
    sales: {
      total_transactions: sales.total_transactions,
      total_sales: totalSales,
      credit_sales_gross: creditFromSales,
      credit_repaid: totalRepaid,
      credit_sales: creditOutstanding,
      credit_outstanding: creditOutstanding,
      cancelled_transactions: sales.cancelled_transactions,
      cancelled_amount: roundMoney(sales.cancelled_amount),
    },
    collections: {
      cash_from_sales: cashFromSales,
      cash_from_debt_repayments: cashFromRepayments,
      cash_collected: cashCollected,
      bank_from_sales: bankFromSales,
      bank_from_debt_repayments: bankFromRepayments,
      bank_collected: bankCollected,
      total_repaid: totalRepaid,
      total_collected: roundMoney(cashCollected + bankCollected),
    },
    outstanding_debt: outstandingDebt,
    expenses: {
      total_expenses: totalExpenses,
      count: expenses.expense_count,
      by_category: expenses.by_category,
      monthly_breakdown: breakdown,
    },
    profitability: {
      cost_of_goods_sold: costOfGoodsSold,
      gross_profit: grossProfit,
      net_profit: netProfit,
      result_status: resultStatus,
    },
    inventory_valuation: {
      total_products: Number(inventory?.total_products || 0),
      total_units: Number(inventory?.total_units || 0),
      cost_value: variantValuation && variantValuation.total_variants > 0
        ? variantValuation.cost_value
        : roundMoney(inventory?.cost_value || 0),
      retail_value: variantValuation && variantValuation.total_variants > 0
        ? variantValuation.retail_value
        : roundMoney(inventory?.retail_value || 0),
      low_stock_count: variantValuation && variantValuation.total_variants > 0
        ? Number(variantValuation.low_stock_count || 0)
        : Number(inventory?.low_stock_count || 0),
      out_of_stock_count: variantValuation && variantValuation.total_variants > 0
        ? Number(variantValuation.out_of_stock_count || 0)
        : Number(inventory?.out_of_stock_count || 0),
    },
  };
}

export async function getDashboardOverview() {
  const ranges = getDateRanges();
  const [daily, weekly, monthly, overall, bestSelling, lowStock] = await Promise.all([
    reportModel.getSalesTotals(ranges.daily),
    reportModel.getSalesTotals(ranges.weekly),
    reportModel.getSalesTotals(ranges.monthly),
    getFinancialSummary(),
    reportModel.getBestSellingProducts({ limit: 10 }),
    variantModel.findLowStock().catch(() => productModel.findLowStock()),
  ]);

  return {
    daily_sales: roundMoney(daily.total_sales),
    weekly_sales: roundMoney(weekly.total_sales),
    monthly_sales: roundMoney(monthly.total_sales),
    ...overall,
    best_selling_products: bestSelling,
    low_stock_products: lowStock,
  };
}

export async function getSalesReport({ startDate, endDate, limit = 10 } = {}) {
  const ranges = getDateRanges();
  const [summary, daily, weekly, monthly, bestSelling] = await Promise.all([
    getFinancialSummary({ startDate, endDate }),
    reportModel.getSalesTotals(ranges.daily),
    reportModel.getSalesTotals(ranges.weekly),
    reportModel.getSalesTotals(ranges.monthly),
    reportModel.getBestSellingProducts({ startDate, endDate, limit }),
  ]);

  return {
    period: summary.period,
    daily_sales: roundMoney(daily.total_sales),
    weekly_sales: roundMoney(weekly.total_sales),
    monthly_sales: roundMoney(monthly.total_sales),
    ...summary.sales,
    collections: summary.collections,
    best_selling_products: bestSelling,
  };
}

export async function getInventoryReport() {
  const [valuation, lowStock, variantValuation, lowStockVariants] = await Promise.all([
    reportModel.getInventoryValuation(),
    productModel.findLowStock(),
    variantModel.getVariantValuation().catch(() => null),
    variantModel.findLowStock().catch(() => []),
  ]);
  const costValue = variantValuation && variantValuation.total_variants > 0
    ? variantValuation.cost_value
    : roundMoney(valuation?.cost_value || 0);
  const retailValue = variantValuation && variantValuation.total_variants > 0
    ? variantValuation.retail_value
    : roundMoney(valuation?.retail_value || 0);
  return {
    valuation: {
      total_products: Number(valuation?.total_products || 0),
      total_variants: Number(variantValuation?.total_variants || 0),
      total_units: Number(valuation?.total_units || 0),
      cost_value: costValue,
      retail_value: retailValue,
      potential_profit: roundMoney(retailValue - costValue),
      low_stock_count: Number(variantValuation?.low_stock_count ?? valuation?.low_stock_count ?? 0),
      out_of_stock_count: Number(variantValuation?.out_of_stock_count ?? valuation?.out_of_stock_count ?? 0),
      note: 'Total stock value sums monetary value per variant — incompatible package quantities are never combined.',
    },
    low_stock_products: lowStockVariants.length > 0 ? lowStockVariants : lowStock,
    low_stock_variants: lowStockVariants,
  };
}
