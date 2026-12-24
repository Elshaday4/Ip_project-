import * as reportService from '../services/report.service.js';
import { sendSuccess } from '../utils/response.js';

export async function dashboard(req, res) {
  const data = await reportService.getDashboardOverview({
    startDate: req.query.startDate,
    endDate: req.query.endDate,
  });
  return sendSuccess(res, data);
}

export async function sales(req, res) {
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const data = await reportService.getSalesReport({
    startDate: req.query.startDate,
    endDate: req.query.endDate,
    limit,
  });
  return sendSuccess(res, data);
}

export async function profitLoss(req, res) {
  const data = await reportService.getProfitAndLoss({
    startDate: req.query.startDate,
    endDate: req.query.endDate,
  });
  return sendSuccess(res, data);
}

export async function expenses(req, res) {
  const data = await reportService.getExpenseReport({
    startDate: req.query.startDate,
    endDate: req.query.endDate,
  });
  return sendSuccess(res, data);
}

export async function debts(_req, res) {
  const data = await reportService.getDebtReport();
  return sendSuccess(res, data);
}

export async function inventory(_req, res) {
  const data = await reportService.getInventoryReport();
  return sendSuccess(res, data);
}
