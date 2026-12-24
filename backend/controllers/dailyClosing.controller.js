import * as dailyClosingService from '../services/dailyClosing.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function preview(req, res) {
  const data = await dailyClosingService.previewDailyClosing(req.user, req.query.closing_date);
  return sendSuccess(res, data);
}

export async function submit(req, res) {
  const record = await dailyClosingService.submitDailyClosing(req.user, req.body, getRequestMeta(req));
  return sendCreated(res, record, 'Daily closing report submitted to Owner');
}

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    role: req.query.role,
    startDate: req.query.startDate,
    endDate: req.query.endDate,
  };
  const { rows, total } = await dailyClosingService.listDailyClosings(filters, pagination, req.user);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getById(req, res) {
  const record = await dailyClosingService.getDailyClosingById(Number(req.params.id), req.user);
  return sendSuccess(res, record);
}

export async function downloadCsv(req, res) {
  const record = await dailyClosingService.getDailyClosingById(Number(req.params.id), req.user);
  const csv = dailyClosingService.formatClosingAsCsv(record);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${record.report_filename}"`);
  return res.status(200).send(csv);
}
