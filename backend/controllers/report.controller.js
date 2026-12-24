import * as reportService from '../services/report.service.js';
import { sendSuccess } from '../utils/response.js';

export async function dashboard(_req, res) {
  const data = await reportService.getDashboardOverview();
  return sendSuccess(res, data);
}

export async function financial(req, res) {
  const data = await reportService.getFinancialSummary({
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

export async function inventory(_req, res) {
  const data = await reportService.getInventoryReport();
  return sendSuccess(res, data);
}
