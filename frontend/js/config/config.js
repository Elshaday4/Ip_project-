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
  'RENT',
  'UTILITIES',
  'SALARY',
  'OTHER',
]);

export const PACKAGE_OPTIONS = Object.freeze({
  Carton: [
    { label: '4 units', size: 4 },
    { label: '6 units', size: 6 },
    { label: '12 units', size: 12 },
    { label: '24 units', size: 24 },
  ],
  'Kilogram (kg)': [
    { label: '5 kg', size: 5 },
    { label: '10 kg', size: 10 },
    { label: '25 kg', size: 25 },
    { label: '50 kg', size: 50 },
    { label: '100 kg', size: 100 },
  ],
  Liter: [
    { label: '0.5 liter', size: 0.5 },
    { label: '1 liter', size: 1 },
    { label: '2 liters', size: 2 },
    { label: '3 liters', size: 3 },
    { label: '5 liters', size: 5 },
    { label: '10 liters', size: 10 },
    { label: '20 liters', size: 20 },
    { label: '25 liters', size: 25 },
  ],
  Water: [
    { label: 'Dozen (12 bottles)', size: 12 },
    { label: 'Half Dozen (6 bottles)', size: 6 },
  ],
  Dozen: [
    { label: 'Dozen (12 units)', size: 12 },
    { label: 'Half Dozen (6 units)', size: 6 },
  ],
  'Half Dozen': [
    { label: 'Half Dozen (6 units)', size: 6 },
  ],
});

export const CATEGORY_UNITS = Object.freeze({
  Liquid: ['Liter', 'Carton', 'Dozen'],
  Solid: ['Kilogram (kg)', 'Carton', 'Dozen', 'Half Dozen'],
  Other: ['pcs', 'Pack', 'Box', 'Carton', 'Dozen', 'Half Dozen', 'Kilogram (kg)', 'Liter'],
});

export function roleLabel(role) {
  if (role === ROLES.SUPPLIER_MANAGER) return 'Stock Manager';
  if (role === ROLES.OWNER) return 'Owner';
  if (role === ROLES.CASHIER) return 'Cashier';
  return role || '';
}

export const PAYMENT_MODES = Object.freeze(['CASH', 'BANK', 'BORROW', 'MULTIPLE']);
