import { API_BASE_URL, STORAGE_KEYS } from '../config/config.js';
import { buildQuery } from '../components/ui.js';

export function getToken() {
  return localStorage.getItem(STORAGE_KEYS.TOKEN);
}

export class ApiError extends Error {
  constructor(message, status, code, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest(path, { method = 'GET', body = undefined, skipAuthRedirect = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    if (res.status === 401 && !skipAuthRedirect) {
      localStorage.removeItem(STORAGE_KEYS.TOKEN);
      localStorage.removeItem(STORAGE_KEYS.USER);
      if (!window.location.pathname.endsWith('/login.html')) {
        window.location.replace('/login.html');
      }
    }
    const errObj = payload?.error || {};
    const detailMsg = Array.isArray(errObj.details) && errObj.details.length
      ? `: ${errObj.details.map((d) => d.message).join('; ')}`
      : '';
    throw new ApiError(
      (errObj.message || `Request failed (${res.status})`) + detailMsg,
      res.status,
      errObj.code || 'API_ERROR',
      errObj.details || null
    );
  }

  return payload;
}

export const api = {
  // Auth
  login: (username, password, expected_role = null) =>
    apiRequest('/auth/login', {
      method: 'POST',
      body: expected_role ? { username, password, expected_role } : { username, password },
      skipAuthRedirect: true,
    }),
  forgotPassword: (email) =>
    apiRequest('/auth/forgot-password', { method: 'POST', body: { email }, skipAuthRedirect: true }),
  resetPassword: (data) =>
    apiRequest('/auth/reset-password', { method: 'POST', body: data, skipAuthRedirect: true }),
  logout: () => apiRequest('/auth/logout', { method: 'POST', skipAuthRedirect: true }),
  me: () => apiRequest('/auth/me'),
  updateProfile: (data) => apiRequest('/auth/profile', { method: 'PUT', body: data }),
  changePassword: (current_password, new_password) =>
    apiRequest('/auth/change-password', { method: 'PUT', body: { current_password, new_password } }),

  // Users
  listUsers: (params) => apiRequest(`/users${buildQuery(params)}`),
  createUser: (data) => apiRequest('/users', { method: 'POST', body: data }),
  updateUser: (id, data) => apiRequest(`/users/${id}`, { method: 'PUT', body: data }),
  deactivateUser: (id) => apiRequest(`/users/${id}`, { method: 'DELETE' }),

  // Products
  listProducts: (params) => apiRequest(`/products${buildQuery(params)}`),
  getProduct: (id) => apiRequest(`/products/${id}`),
  lowStockProducts: () => apiRequest('/products/low-stock'),
  createProduct: (data) => apiRequest('/products', { method: 'POST', body: data }),
  updateProduct: (id, data) => apiRequest(`/products/${id}`, { method: 'PUT', body: data }),
  deactivateProduct: (id) => apiRequest(`/products/${id}`, { method: 'DELETE' }),
  activateProduct: (id) => apiRequest(`/products/${id}/activate`, { method: 'PATCH' }),

  // Customers
  listCustomers: (params) => apiRequest(`/customers${buildQuery(params)}`),
  getCustomer: (id) => apiRequest(`/customers/${id}`),
  createCustomer: (data) => apiRequest('/customers', { method: 'POST', body: data }),
  updateCustomer: (id, data) => apiRequest(`/customers/${id}`, { method: 'PUT', body: data }),

  // Suppliers
  listSuppliers: (params) => apiRequest(`/suppliers${buildQuery(params)}`),
  getSupplier: (id) => apiRequest(`/suppliers/${id}`),
  createSupplier: (data) => apiRequest('/suppliers', { method: 'POST', body: data }),
  updateSupplier: (id, data) => apiRequest(`/suppliers/${id}`, { method: 'PUT', body: data }),

  // Inventory
  listMovements: (params) => apiRequest(`/inventory/movements${buildQuery(params)}`),
  lowStockInventory: () => apiRequest('/inventory/low-stock'),
  notifyOwnerLowStock: (data = {}) => apiRequest('/inventory/low-stock/notify', { method: 'POST', body: data }),
  productIn: (data) => apiRequest('/inventory/in', { method: 'POST', body: data }),
  productOut: (data) => apiRequest('/inventory/out', { method: 'POST', body: data }),

  // Product Categories (reusable + custom)
  listCategories: (search = '') => apiRequest(`/categories${buildQuery(search ? { search } : {})}`),
  createCategory: (name) => apiRequest('/categories', { method: 'POST', body: { name } }),

  // Sales
  listSales: (params) => apiRequest(`/sales${buildQuery(params)}`),
  listSaleItems: (params) => apiRequest(`/sales/items${buildQuery(params)}`),
  getSale: (id) => apiRequest(`/sales/${id}`),
  createSale: (data) => apiRequest('/sales', { method: 'POST', body: data }),
  cancelSale: (id, reason) => apiRequest(`/sales/${id}/cancel`, { method: 'POST', body: { reason } }),
  cancelSaleItem: (saleId, itemId, reason, quantity = undefined) =>
    apiRequest(`/sales/${saleId}/items/${itemId}/cancel`, { method: 'POST', body: { reason, quantity } }),

  // Owner-issued Borrow IDs & Prediction
  listBorrowIds: (params) => apiRequest(`/borrow-ids${buildQuery(params)}`),
  predictBorrowEligibility: (params) => apiRequest(`/borrow-ids/predictions${buildQuery(params)}`),
  autoEvaluateBorrowIds: (data) => apiRequest('/borrow-ids/auto-evaluate', { method: 'POST', body: data }),
  issueBorrowId: (data) => apiRequest('/borrow-ids', { method: 'POST', body: data }),
  updateBorrowIdStatus: (id, data) => apiRequest(`/borrow-ids/${id}/status`, { method: 'PATCH', body: data }),
  validateBorrowId: (code) => apiRequest(`/borrow-ids/validate/${encodeURIComponent(code)}`),

  // Annual Tax Savings Reserve (Owner)
  getTaxSettings: () => apiRequest('/tax-settings'),
  saveTaxSettings: (data) => apiRequest('/tax-settings', { method: 'PUT', body: data }),
  startNewTaxYear: () => apiRequest('/tax-settings/new-year', { method: 'POST' }),

  // Owner Procurements
  listProcurements: (params) => apiRequest(`/procurements${buildQuery(params)}`),
  createProcurement: (data) => apiRequest('/procurements', { method: 'POST', body: data }),
  updateProcurement: (id, data) => apiRequest(`/procurements/${id}`, { method: 'PUT', body: data }),
  confirmProcurement: (id) => apiRequest(`/procurements/${id}/confirm`, { method: 'POST' }),
  receiveProcurement: (id, data) => apiRequest(`/procurements/${id}/receive`, { method: 'POST', body: data }),
  reportProcurementMismatch: (id, reason) =>
    apiRequest(`/procurements/${id}/mismatch`, { method: 'POST', body: { reason } }),

  // Delivery Confirmations
  listDeliveries: (params) => apiRequest(`/deliveries${buildQuery(params)}`),
  updateDeliveryStatus: (id, data) => apiRequest(`/deliveries/${id}/status`, { method: 'PATCH', body: data }),

  // Daily Closings
  previewDailyClosing: (params) => apiRequest(`/daily-closings/preview${buildQuery(params)}`),
  submitDailyClosing: (data) => apiRequest('/daily-closings/submit', { method: 'POST', body: data }),
  listDailyClosings: (params) => apiRequest(`/daily-closings${buildQuery(params)}`),
  downloadDailyClosingUrl: (id) => `${API_BASE_URL}/daily-closings/${id}/download`,

  // Credit Purchases (National ID FAN)
  listCreditPurchases: (params) => apiRequest(`/credit-purchases${buildQuery(params)}`),
  lookupCreditByFan: (fan) => apiRequest(`/credit-purchases/fan/${encodeURIComponent(fan)}`),
  createCreditPurchase: (data) => apiRequest('/credit-purchases', { method: 'POST', body: data }),

  // Debts
  listDebts: (params) => apiRequest(`/debts${buildQuery(params)}`),
  getDebt: (id) => apiRequest(`/debts/${id}`),
  createDebt: (data) => apiRequest('/debts', { method: 'POST', body: data }),
  addRepayment: (id, data) => apiRequest(`/debts/${id}/repayments`, { method: 'POST', body: data }),

  // Expenses
  listExpenses: (params) => apiRequest(`/expenses${buildQuery(params)}`),
  createExpense: (data) => apiRequest('/expenses', { method: 'POST', body: data }),
  updateExpense: (id, data) => apiRequest(`/expenses/${id}`, { method: 'PUT', body: data }),

  // Product Requests
  listProductRequests: (params) => apiRequest(`/product-requests${buildQuery(params)}`),
  createProductRequest: (data) => apiRequest('/product-requests', { method: 'POST', body: data }),
  updateProductRequestStatus: (id, data) =>
    apiRequest(`/product-requests/${id}/status`, { method: 'PATCH', body: data }),

  // Notifications
  listNotifications: (params) => apiRequest(`/notifications${buildQuery(params)}`),
  markNotificationRead: (id) => apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () => apiRequest('/notifications/read-all', { method: 'PATCH' }),

  // Audit Logs
  listAuditLogs: (params) => apiRequest(`/audit-logs${buildQuery(params)}`),

  // Product Package Variants
  listVariants: (params) => apiRequest(`/variants${buildQuery(params)}`),
  getVariant: (id) => apiRequest(`/variants/${id}`),
  getVariantByBarcode: (barcode) => apiRequest(`/variants/barcode/${encodeURIComponent(barcode)}`),
  lowStockVariants: () => apiRequest('/variants/low-stock'),
  createVariant: (data) => apiRequest('/variants', { method: 'POST', body: data }),
  updateVariant: (id, data) => apiRequest(`/variants/${id}`, { method: 'PUT', body: data }),
  deactivateVariant: (id) => apiRequest(`/variants/${id}`, { method: 'DELETE' }),
  activateVariant: (id) => apiRequest(`/variants/${id}/activate`, { method: 'PATCH' }),

  // Reports
  dashboardReport: () => apiRequest('/reports/dashboard'),
  financialReport: (params) => apiRequest(`/reports/financial${buildQuery(params)}`),
  salesReport: (params) => apiRequest(`/reports/sales${buildQuery(params)}`),
  inventoryReport: () => apiRequest('/reports/inventory'),
};
