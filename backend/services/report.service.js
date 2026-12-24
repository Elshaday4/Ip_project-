import * as reportModel from '../models/report.model.js';
import * as productModel from '../models/product.model.js';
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
  const [sales, allocations, repayments, cogs, expenses, debtSummary, inventory] = await Promise.all([
    reportModel.getSalesTotals({ startDate, endDate }),
    reportModel.getAllocationsCollected({ startDate, endDate }),
    reportModel.getDebtRepaymentsCollected({ startDate, endDate }),
    reportModel.getCostOfGoodsSold({ startDate, endDate }),
    reportModel.getExpensesSummary({ startDate, endDate }),
    reportModel.getDebtSummary(),
    reportModel.getInventoryValuation(),
  ]);

  const cashFromSales = extractByMethod(allocations, 'CASH');
  const bankFromSales = extractByMethod(allocations, 'BANK');
  const creditFromSales = extractByMethod(allocations, 'BORROW');

  const cashFromRepayments = extractByMethod(repayments, 'CASH');
  const bankFromRepayments = extractByMethod(repayments, 'BANK');

  const cashCollected = roundMoney(cashFromSales + cashFromRepayments);
  const bankCollected = roundMoney(bankFromSales + bankFromRepayments);

  const totalSales = roundMoney(sales.total_sales);
  const costOfGoodsSold = roundMoney(cogs);
  const grossProfit = roundMoney(totalSales - costOfGoodsSold);
  const totalExpenses = roundMoney(expenses.total_expenses);
  const netProfit = roundMoney(grossProfit - totalExpenses);

  return {
    period: { startDate: startDate || null, endDate: endDate || null },
    sales: {
      total_transactions: sales.total_transactions,
      total_sales: totalSales,
      credit_sales: creditFromSales,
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
      total_collected: roundMoney(cashCollected + bankCollected),
    },
    outstanding_debt: roundMoney(debtSummary?.total_outstanding || 0),
    expenses: {
      total_expenses: totalExpenses,
      count: expenses.expense_count,
      by_category: expenses.by_category,
    },
    profitability: {
      cost_of_goods_sold: costOfGoodsSold,
      gross_profit: grossProfit,
      net_profit: netProfit,
    },
    inventory_valuation: {
      total_products: Number(inventory?.total_products || 0),
      total_units: Number(inventory?.total_units || 0),
      cost_value: roundMoney(inventory?.cost_value || 0),
      retail_value: roundMoney(inventory?.retail_value || 0),
      low_stock_count: Number(inventory?.low_stock_count || 0),
      out_of_stock_count: Number(inventory?.out_of_stock_count || 0),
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
    productModel.findLowStock(),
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
  const [valuation, lowStock] = await Promise.all([
    reportModel.getInventoryValuation(),
    productModel.findLowStock(),
  ]);
  const costValue = roundMoney(valuation?.cost_value || 0);
  const retailValue = roundMoney(valuation?.retail_value || 0);
  return {
    valuation: {
      total_products: Number(valuation?.total_products || 0),
      total_units: Number(valuation?.total_units || 0),
      cost_value: costValue,
      retail_value: retailValue,
      potential_profit: roundMoney(retailValue - costValue),
      low_stock_count: Number(valuation?.low_stock_count || 0),
      out_of_stock_count: Number(valuation?.out_of_stock_count || 0),
    },
    low_stock_products: lowStock,
  };
}
