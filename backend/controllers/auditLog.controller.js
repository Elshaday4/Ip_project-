import * as auditLogService from '../services/auditLog.service.js';
import { parsePagination } from '../utils/pagination.js';
import { sendPaginated } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    userId: req.query.user_id,
    action: req.query.action,
    entityType: req.query.entity_type,
    entityId: req.query.entity_id,
    startDate: req.query.startDate,
    endDate: req.query.endDate,
  };
  const { rows, total } = await auditLogService.listAuditLogs(filters, pagination);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}
