import * as notificationService from '../services/notification.service.js';
import { parsePagination } from '../utils/pagination.js';
import { sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    isRead: req.query.is_read,
    type: req.query.type,
  };
  const { rows, total, unreadCount } = await notificationService.listUserNotifications(
    req.user,
    filters,
    pagination
  );
  const totalPages = Math.max(1, Math.ceil(total / pagination.limit));
  return sendSuccess(res, rows, 'Notifications retrieved', 200, {
    unreadCount,
    pagination: {
      total,
      page: pagination.page,
      limit: pagination.limit,
      totalPages,
      hasNext: pagination.page < totalPages,
      hasPrev: pagination.page > 1,
    },
  });
}

export async function markRead(req, res) {
  const notification = await notificationService.markNotificationRead(Number(req.params.id), req.user);
  return sendSuccess(res, notification, 'Notification marked as read');
}

export async function markAllRead(req, res) {
  const result = await notificationService.markAllNotificationsRead(req.user);
  return sendSuccess(res, result, 'All notifications marked as read');
}
