export const API_BASE_URL = '/api/v1';

export const STORAGE_KEYS = Object.freeze({
  TOKEN: 'suqflow_token',
  USER: 'suqflow_user',
  THEME: 'suqflow_theme',
});

export const ROLES = Object.freeze({
  OWNER: 'OWNER',
  CASHIER: 'CASHIER',
  SUPPLIER_MANAGER: 'SUPPLIER_MANAGER',
});

export const ROLE_DASHBOARDS = Object.freeze({
  OWNER: '/pages/owner/dashboard.html',
  CASHIER: '/pages/cashier/dashboard.html',
  SUPPLIER_MANAGER: '/pages/supplier-manager/dashboard.html',
});

export const EXPENSE_CATEGORIES = Object.freeze([
  'TRANSPORT',
  'LOADING',
  'RENT',
  'UTILITIES',
  'OTHER',
]);

export const PAYMENT_MODES = Object.freeze(['CASH', 'BANK', 'BORROW', 'MULTIPLE']);
