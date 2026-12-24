export const ROLES = Object.freeze({
  OWNER: 'owner',
  CASHIER: 'cashier',
  SUPPLIER_MANAGER: 'supplier_manager',
});

export const ALL_ROLES = Object.freeze(Object.values(ROLES));

export const PAYMENT_METHODS = Object.freeze([
  'cash',
  'telebirr',
  'cbe_birr',
  'bank_transfer',
  'card',
  'borrow',
]);

export const NON_BORROW_PAYMENT_METHODS = Object.freeze([
  'cash',
  'telebirr',
  'cbe_birr',
  'bank_transfer',
  'card',
]);

export const MOVEMENT_TYPES = Object.freeze([
  'restock',
  'sale',
  'sale_cancellation',
  'adjustment_in',
  'adjustment_out',
  'return',
  'damage',
]);

export const INBOUND_MOVEMENT_TYPES = Object.freeze([
  'restock',
  'sale_cancellation',
  'adjustment_in',
  'return',
]);

export const SALE_STATUSES = Object.freeze(['completed', 'cancelled']);

export const PAYMENT_STATUSES = Object.freeze(['paid', 'partial', 'unpaid', 'cancelled']);

export const DEBT_STATUSES = Object.freeze(['open', 'partial', 'paid', 'cancelled']);

export const EXPENSE_CATEGORIES = Object.freeze([
  'rent',
  'utilities',
  'salaries',
  'transport',
  'maintenance',
  'supplies',
  'marketing',
  'tax',
  'other',
]);

export const NOTIFICATION_TYPES = Object.freeze([
  'low_stock',
  'out_of_stock',
  'debt_due',
  'debt_created',
  'debt_payment',
  'sale_cancelled',
  'system',
]);

export const AUDIT_ACTIONS = Object.freeze({
  USER_REGISTER: 'user.register',
  USER_LOGIN: 'user.login',
  USER_PASSWORD_CHANGE: 'user.password_change',
  USER_CREATE: 'user.create',
  USER_UPDATE: 'user.update',
  USER_DEACTIVATE: 'user.deactivate',
  CATEGORY_CREATE: 'category.create',
  CATEGORY_UPDATE: 'category.update',
  CATEGORY_DELETE: 'category.delete',
  SUPPLIER_CREATE: 'supplier.create',
  SUPPLIER_UPDATE: 'supplier.update',
  SUPPLIER_DELETE: 'supplier.delete',
  PRODUCT_CREATE: 'product.create',
  PRODUCT_UPDATE: 'product.update',
  PRODUCT_DELETE: 'product.delete',
  CUSTOMER_CREATE: 'customer.create',
  CUSTOMER_UPDATE: 'customer.update',
  CUSTOMER_DELETE: 'customer.delete',
  INVENTORY_RESTOCK: 'inventory.restock',
  INVENTORY_ADJUST: 'inventory.adjust',
  SALE_CREATE: 'sale.create',
  SALE_CANCEL: 'sale.cancel',
  DEBT_CREATE: 'debt.create',
  DEBT_PAYMENT: 'debt.payment',
  DEBT_CANCEL: 'debt.cancel',
  EXPENSE_CREATE: 'expense.create',
  EXPENSE_UPDATE: 'expense.update',
  EXPENSE_DELETE: 'expense.delete',
});
