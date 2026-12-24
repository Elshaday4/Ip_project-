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
        window.location.href = '/login.html';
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
  login: (username, password) =>
    apiRequest('/auth/login', { method: 'POST', body: { username, password }, skipAuthRedirect: true }),
  logout: () => apiRequest('/auth/logout', { method: 'POST', skipAuthRedirect: true }),
  me: () => apiRequest('/auth/me'),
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
  productIn: (data) => apiRequest('/inventory/in', { method: 'POST', body: data }),
  productOut: (data) => apiRequest('/inventory/out', { method: 'POST', body: data }),

  // Sales
  listSales: (params) => apiRequest(`/sales${buildQuery(params)}`),
  getSale: (id) => apiRequest(`/sales/${id}`),
  createSale: (data) => apiRequest('/sales', { method: 'POST', body: data }),
  cancelSale: (id, reason) => apiRequest(`/sales/${id}/cancel`, { method: 'POST', body: { reason } }),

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

  // Reports
  dashboardReport: () => apiRequest('/reports/dashboard'),
  financialReport: (params) => apiRequest(`/reports/financial${buildQuery(params)}`),
  salesReport: (params) => apiRequest(`/reports/sales${buildQuery(params)}`),
  inventoryReport: () => apiRequest('/reports/inventory'),
};
