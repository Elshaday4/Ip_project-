import * as notificationModel from '../models/notification.model.js';
import { forbidden, notFound } from '../utils/AppError.js';

export async function createNotification(data, connection = null) {
  return notificationModel.create(data, connection);
}

export async function checkAndNotifyStockLevel(product, connection = null) {
  const qty = Number(product.stock_quantity);
  const reorder = Number(product.reorder_level);

  if (qty <= 0) {
    return notificationModel.create(
      {
        target_role: 'supplier_manager',
        type: 'out_of_stock',
        title: `Out of Stock: ${product.name}`,
        message: `${product.name} (SKU: ${product.sku}) is out of stock. Immediate restocking is required.`,
        reference_type: 'product',
        reference_id: product.id,
      },
      connection
    );
  }

  if (qty <= reorder) {
    return notificationModel.create(
      {
        target_role: 'supplier_manager',
        type: 'low_stock',
        title: `Low Stock: ${product.name}`,
        message: `${product.name} (SKU: ${product.sku}) has ${qty} ${product.unit || 'units'} left (reorder level: ${reorder}).`,
        reference_type: 'product',
        reference_id: product.id,
      },
      connection
    );
  }

  return null;
}

export async function listUserNotifications(user, filters, pagination) {
  return notificationModel.findForUser(user, { ...filters, ...pagination });
}

export async function markNotificationRead(id, user) {
  const notification = await notificationModel.findById(id);
  if (!notification) {
    throw notFound('Notification not found');
  }

  const canAccess =
    notification.user_id === user.id ||
    notification.target_role === user.role ||
    notification.target_role === 'all' ||
    user.role === 'owner';

  if (!canAccess) {
    throw forbidden('You do not have access to this notification');
  }

  return notificationModel.markAsRead(id);
}

export async function markAllNotificationsRead(user) {
  const updatedCount = await notificationModel.markAllAsRead(user);
  return { updated_count: updatedCount };
}
