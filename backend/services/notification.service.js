import * as notificationModel from '../models/notification.model.js';
import { forbidden, notFound } from '../utils/AppError.js';
import { ROLES } from '../config/constants.js';

export async function createNotification(data, connection = null) {
  return notificationModel.create(data, connection);
}

export async function checkAndNotifyLowStock(product, connection = null) {
  const qty = Number(product.stock_quantity);
  const reorder = Number(product.reorder_level);

  if (qty <= reorder) {
    await notificationModel.create(
      {
        target_role: ROLES.SUPPLIER_MANAGER,
        type: 'LOW_STOCK',
        title: `Low Stock: ${product.name}`,
        message: `${product.name} (SKU: ${product.sku}) has ${qty} ${product.unit || 'units'} left (reorder level: ${reorder}).`,
        reference_type: 'product',
        reference_id: product.id,
      },
      connection
    );
    await notificationModel.create(
      {
        target_role: ROLES.OWNER,
        type: 'LOW_STOCK',
        title: `Low Stock: ${product.name}`,
        message: `${product.name} (SKU: ${product.sku}) has ${qty} ${product.unit || 'units'} left (reorder level: ${reorder}).`,
        reference_type: 'product',
        reference_id: product.id,
      },
      connection
    );
  }
}

export async function listUserNotifications(user, filters, pagination) {
  return notificationModel.findForUser(user, { ...filters, ...pagination });
}

export async function markNotificationRead(id, user) {
  const notification = await notificationModel.findById(id);
  if (!notification) throw notFound('Notification not found');

  const canAccess =
    notification.user_id === user.id ||
    notification.target_role === user.role ||
    notification.target_role === 'ALL' ||
    user.role === ROLES.OWNER;

  if (!canAccess) {
    throw forbidden('You do not have access to this notification');
  }
  return notificationModel.markAsRead(id);
}

export async function markAllNotificationsRead(user) {
  const updatedCount = await notificationModel.markAllAsRead(user);
  return { updated_count: updatedCount };
}
