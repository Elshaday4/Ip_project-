import * as auditLogModel from '../models/auditLog.model.js';

export async function recordAudit(
  { userId, action, entityType, entityId = null, details = null, ipAddress = null, userAgent = null },
  connection = null
) {
  return auditLogModel.create(
    {
      user_id: userId || null,
      action,
      entity_type: entityType,
      entity_id: entityId,
      details,
      ip_address: ipAddress,
      user_agent: userAgent,
    },
    connection
  );
}

export async function listAuditLogs(filters, pagination) {
  return auditLogModel.findAll({ ...filters, ...pagination });
}
