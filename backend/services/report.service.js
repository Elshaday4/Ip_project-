import * as reportModel from '../models/report.model.js';
import * as productModel from '../models/product.model.js';
import { roundMoney } from '../utils/money.js';

export async function getSalesReport({ startDate, endDate, limit = 10 } = {}) {
  const [summary, paymentBreakdown, topProducts, dailyTrend] = await Promise.all([
    reportModel.getSalesSummary({ startDate, endDate }),
    reportModel.getPaymentBreakdown({ startDate, endDate }),
    reportModel.getTopProducts({ startDate, endDate, limit }),
    reportModel.getDailySalesTrend({ startDate, endDate }),
  ]);

  return {
    period: { startDate: startDate || null, endDate: endDate || null },
    summary: {
      total_transactions: Number(summary.total_transactions || 0),
      gross_sales: roundMoney(summary.gross_sales),
      total_discounts: roundMoney(summary.total_discounts),
      total_tax: roundMoney(summary.total_tax),
      net_sales: roundMoney(summary.net_sales),
      total_collected: roundMoney(summary.total_collected),
      total_credit_sales: roundMoney(summary.total_credit_sales),
      cancelled_transactions: Number(summary.cancelled_transactions || 0),
      cancelled_amount: roundMoney(summary.cancelled_amount),
    },
    payment_breakdown: paymentBreakdown,
    top_products: topProducts,
    daily_trend: dailyTrend,
  };
}

export async function getProfitAndLoss({ startDate, endDate } = {}) {
  const [salesSummary, cogs, expensesSummary, debtCollections] = await Promise.all([
    reportModel.getSalesSummary({ startDate, endDate }),
    reportModel.getCostOfGoodsSold({ startDate, endDate }),
    reportModel.getExpensesSummary({ startDate, endDate }),
    reportModel.getDebtCollections({ startDate, endDate }),
  ]);

  const netSales = roundMoney(salesSummary.net_sales);
  const costOfGoodsSold = roundMoney(cogs);
  const grossProfit = roundMoney(netSales - costOfGoodsSold);
  const totalExpenses = roundMoney(expensesSummary.total_expenses);
  const netProfit = roundMoney(grossProfit - totalExpenses);
  const grossMarginPercent = netSales > 0 ? roundMoney((grossProfit / netSales) * 100) : 0;
  const netMarginPercent = netSales > 0 ? roundMoney((netProfit / netSales) * 100) : 0;

  return {
    period: { startDate: startDate || null, endDate: endDate || null },
    revenue: {
      gross_sales: roundMoney(salesSummary.gross_sales),
      discounts: roundMoney(salesSummary.total_discounts),
      tax_collected: roundMoney(salesSummary.total_tax),
      net_sales: netSales,
    },
    cost_of_goods_sold: costOfGoodsSold,
    gross_profit: grossProfit,
    gross_margin_percent: grossMarginPercent,
    expenses: {
      total_expenses: totalExpenses,
      count: expensesSummary.expense_count,
      by_category: expensesSummary.by_category,
    },
    net_profit: netProfit,
    net_margin_percent: netMarginPercent,
    cash_flow: {
      sales_collected: roundMoney(salesSummary.total_collected),
      debt_collections: roundMoney(debtCollections?.total_collected || 0),
      expenses_paid: totalExpenses,
      net_cash_flow: roundMoney(
        Number(salesSummary.total_collected || 0) +
          Number(debtCollections?.total_collected || 0) -
          totalExpenses
      ),
    },
  };
}

export async function getExpenseReport({ startDate, endDate } = {}) {
  const summary = await reportModel.getExpensesSummary({ startDate, endDate });
  return {
    period: { startDate: startDate || null, endDate: endDate || null },
    ...summary,
  };
}

export async function getDebtReport() {
  const summary = await reportModel.getDebtSummary();
  return {
    total_debts: Number(summary?.total_debts || 0),
    total_borrowed: roundMoney(summary?.total_borrowed),
    total_repaid: roundMoney(summary?.total_repaid),
    total_outstanding: roundMoney(summary?.total_outstanding),
    overdue_count: Number(summary?.overdue_count || 0),
    overdue_amount: roundMoney(summary?.overdue_amount),
  };
}

export async function getInventoryReport() {
  const [valuation, lowStockProducts] = await Promise.all([
    reportModel.getInventoryValuation(),
    productModel.findLowStock(),
  ]);

  const costValue = roundMoney(valuation?.cost_value);
  const retailValue = roundMoney(valuation?.retail_value);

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
    low_stock_products: lowStockProducts,
  };
}

export async function getDashboardOverview({ startDate, endDate } = {}) {
  const [pnl, debt, inventory] = await Promise.all([
    getProfitAndLoss({ startDate, endDate }),
    getDebtReport(),
    reportModel.getInventoryValuation(),
  ]);

  return {
    period: { startDate: startDate || null, endDate: endDate || null },
    financials: {
      net_sales: pnl.revenue.net_sales,
      gross_profit: pnl.gross_profit,
      total_expenses: pnl.expenses.total_expenses,
      net_profit: pnl.net_profit,
      net_cash_flow: pnl.cash_flow.net_cash_flow,
    },
    debts: debt,
    inventory: {
      total_products: Number(inventory?.total_products || 0),
      low_stock_count: Number(inventory?.low_stock_count || 0),
      out_of_stock_count: Number(inventory?.out_of_stock_count || 0),
      cost_value: roundMoney(inventory?.cost_value),
      retail_value: roundMoney(inventory?.retail_value),
    },
  };
}
