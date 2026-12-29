import { api } from '../services/api.js';
import { initDashboardHistory, performLogout, pushDashboardView, requireRole } from '../auth/auth.js';
import { CATEGORY_UNITS, EXPENSE_CATEGORIES, PACKAGE_OPTIONS, ROLES, roleLabel } from '../config/config.js';
import { initTheme } from '../components/theme.js';
import { openNotificationsModal, refreshNotificationBadge } from '../components/notifications.js';
import {
  bindLiveSearch,
  escapeHtml,
  formatDate,
  formatDateTime,
  formatETB,
  openModal,
  renderPaginationHtml,
  showToast,
  statusBadge,
} from '../components/ui.js';

initTheme();

const VIEW_TITLES = {
  overview: 'Home',
  users: 'Staff',
  products: 'Available Items',
  procurements: 'Buy Stock',
  customers: 'Customers',
  'borrow-ids': 'Credit IDs',
  sales: 'Sales List',
  debts: 'Debts',
  expenses: 'Expenses',
  requests: 'Cashier Requests',
  closings: 'Daily Reports',
  reports: 'Profit Reports',
  audit: 'Activity Log',
};

let currentUser = null;
let currentView = 'overview';

const viewEl = document.getElementById('owner-view');
const titleEl = document.getElementById('page-title');
const userMetaEl = document.getElementById('user-meta');
const profitPillEl = document.getElementById('profit-status-pill');
const sidebarEl = document.getElementById('sidebar');
const backdropEl = document.getElementById('sidebar-backdrop');

// Mobile sidebar drawer
document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
  sidebarEl.classList.add('open');
  backdropEl.classList.add('open');
});
backdropEl?.addEventListener('click', () => {
  sidebarEl.classList.remove('open');
  backdropEl.classList.remove('open');
});

document.getElementById('logout-btn')?.addEventListener('click', performLogout);
document.getElementById('notif-btn')?.addEventListener('click', () => openNotificationsModal());

document.querySelectorAll('#owner-nav .nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    if (!view) return;
    document.querySelectorAll('#owner-nav .nav-item').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    sidebarEl.classList.remove('open');
    backdropEl.classList.remove('open');
    navigate(view);
  });
});

function setLoading() {
  viewEl.innerHTML = `<div class="empty-state"><p>Loading...</p></div>`;
}

function setError(err) {
  viewEl.innerHTML = `<div class="status-banner error">${escapeHtml(err.message || 'Failed to load data')}</div>`;
}

async function refreshPendingRequestsBadge() {
  const badge = document.getElementById('pending-requests-badge');
  if (!badge) return;
  try {
    const res = await api.listProductRequests({ status: 'PENDING', limit: 1 });
    const count = Number(res.meta?.pagination?.total || 0);
    badge.textContent = String(count);
    badge.classList.toggle('hidden', count === 0);
  } catch {
    // silent
  }
}

const OWNER_VALID_VIEWS = Object.keys(VIEW_TITLES);

async function navigate(view, { fromHistory = false } = {}) {
  const safeView = OWNER_VALID_VIEWS.includes(view) ? view : 'overview';
  currentView = safeView;
  titleEl.textContent = VIEW_TITLES[safeView] || 'Owner Dashboard';
  document.querySelectorAll('#owner-nav .nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === safeView);
  });
  if (!fromHistory) pushDashboardView(safeView);
  setLoading();
  try {
    if (safeView === 'overview') await renderOverview();
    else if (safeView === 'users') await renderUsers();
    else if (safeView === 'products') await renderProducts();
    else if (safeView === 'procurements') await renderProcurements();
    else if (safeView === 'customers') await renderCustomers();
    else if (safeView === 'borrow-ids') await renderBorrowIds();
    else if (safeView === 'sales') await renderSales();
    else if (safeView === 'debts') await renderDebts();
    else if (safeView === 'expenses') await renderExpenses();
    else if (safeView === 'requests') await renderRequests();
    else if (safeView === 'closings') await renderDailyClosings();
    else if (safeView === 'reports') await renderReports();
    else if (safeView === 'audit') await renderAuditLogs();
  } catch (err) {
    setError(err);
  }
}

// ------------------------------------------------------------------
// 1. OVERVIEW
// ------------------------------------------------------------------
async function renderOverview() {
  const [dashRes, salesRes] = await Promise.all([
    api.dashboardReport(),
    api.listSales({ limit: 6 }),
  ]);
  const d = dashRes.data;
  const recentSales = salesRes.data || [];
  const netProfit = Number(d.profitability?.net_profit || 0);

  profitPillEl.textContent = netProfit >= 0 ? 'Status: Profit' : 'Status: Loss';
  profitPillEl.className = `badge ${netProfit >= 0 ? 'badge-success' : 'badge-danger'}`;
  profitPillEl.classList.remove('hidden');

  const maxBar = Math.max(
    1,
    d.monthly_sales || 0,
    d.weekly_sales || 0,
    d.daily_sales || 0,
    d.expenses?.total_expenses || 0
  );
  const pct = (v) => Math.max(4, Math.round((Number(v || 0) / maxBar) * 165));

  viewEl.innerHTML = `
    <div class="kpi-grid-4">
      <div class="kpi-card">
        <div class="flex justify-between items-center">
          <span class="kpi-label">Total Revenue (Month)</span>
          <span class="kpi-icon"><span class="material-symbols-outlined">payments</span></span>
        </div>
        <div class="kpi-value">${formatETB(d.monthly_sales)}</div>
        <span class="kpi-hint">Today: ${formatETB(d.daily_sales)}</span>
      </div>

      <div class="kpi-card">
        <div class="flex justify-between items-center">
          <span class="kpi-label">Net Profit / Loss</span>
          <span class="kpi-icon"><span class="material-symbols-outlined">trending_up</span></span>
        </div>
        <div class="kpi-value ${netProfit >= 0 ? 'green' : 'red'}">${netProfit >= 0 ? '+' : ''}${formatETB(netProfit)}</div>
        <span class="kpi-hint">Gross Profit: ${formatETB(d.profitability?.gross_profit)}</span>
      </div>

      <div class="kpi-card">
        <div class="flex justify-between items-center">
          <span class="kpi-label">Total Cash &amp; Bank Collected</span>
          <span class="kpi-icon"><span class="material-symbols-outlined">account_balance</span></span>
        </div>
        <div class="kpi-value">${formatETB(d.collections?.total_collected)}</div>
        <span class="kpi-hint">Includes debt repayments</span>
      </div>

      <div class="kpi-card">
        <div class="flex justify-between items-center">
          <span class="kpi-label">Outstanding Debts</span>
          <span class="kpi-icon amber"><span class="material-symbols-outlined">account_balance_wallet</span></span>
        </div>
        <div class="kpi-value amber">${formatETB(d.outstanding_debt)}</div>
        <span class="kpi-hint">Active Credit balances</span>
      </div>
    </div>

    <div class="kpi-grid-4 mt-4">
      <div class="kpi-card kpi-card-row">
        <div>
          <span class="kpi-label">Expense</span>
          <div class="kpi-value red mt-1">${formatETB(d.expenses?.total_expenses)}</div>
          <span class="kpi-hint">Operating expenses</span>
        </div>
        <span class="kpi-icon red"><span class="material-symbols-outlined">receipt</span></span>
      </div>

      <div class="kpi-card kpi-card-row">
        <div>
          <span class="kpi-label">Total Expenses</span>
          <div class="kpi-value red mt-1">${formatETB(Number(d.expenses?.total_expenses || 0) + Number(d.profitability?.cost_of_goods_sold || 0))}</div>
          <span class="kpi-hint">Expense + COGS (${formatETB(d.profitability?.cost_of_goods_sold)})</span>
        </div>
        <span class="kpi-icon red"><span class="material-symbols-outlined">receipt_long</span></span>
      </div>

      <div class="kpi-card kpi-card-row">
        <div>
          <span class="kpi-label">Total Products</span>
          <div class="kpi-value mt-1">${d.inventory_valuation?.total_products || 0} SKUs</div>
        </div>
        <span class="kpi-icon"><span class="material-symbols-outlined">inventory_2</span></span>
      </div>

      <div class="kpi-card kpi-card-row">
        <div>
          <span class="kpi-label">Low Stock Products</span>
          <div class="kpi-value amber mt-1">${(d.inventory_valuation?.low_stock_count || 0) + (d.inventory_valuation?.out_of_stock_count || 0)} Items</div>
        </div>
        <span class="kpi-icon amber"><span class="material-symbols-outlined">warning</span></span>
      </div>
    </div>

    <div class="overview-bottom-grid mt-4">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Sales vs Expenses (ETB)</h2>
            <p class="card-subtitle">Comparison across Daily, Weekly, and Monthly active revenue</p>
          </div>
        </div>
        <div class="bar-chart">
          <div class="bar-group">
            <div class="bar-pair">
              <div class="bar revenue" style="height:${pct(d.daily_sales)}px" title="Daily Sales: ${formatETB(d.daily_sales)}"></div>
              <div class="bar expense" style="height:${pct(d.expenses?.total_expenses)}px" title="Expenses: ${formatETB(d.expenses?.total_expenses)}"></div>
            </div>
            <span class="bar-label">Daily</span>
          </div>
          <div class="bar-group">
            <div class="bar-pair">
              <div class="bar revenue" style="height:${pct(d.weekly_sales)}px" title="Weekly Sales: ${formatETB(d.weekly_sales)}"></div>
              <div class="bar expense" style="height:${pct(d.expenses?.total_expenses)}px"></div>
            </div>
            <span class="bar-label">Weekly</span>
          </div>
          <div class="bar-group">
            <div class="bar-pair">
              <div class="bar revenue" style="height:${pct(d.monthly_sales)}px" title="Monthly Sales: ${formatETB(d.monthly_sales)}"></div>
              <div class="bar expense" style="height:${pct(d.expenses?.total_expenses)}px"></div>
            </div>
            <span class="bar-label">Monthly</span>
          </div>
        </div>
        <div class="chart-legend">
          <span><span class="legend-dot" style="background:var(--chart-revenue)"></span>Revenue</span>
          <span><span class="legend-dot" style="background:var(--chart-expense)"></span>Total Expenses</span>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Recent Sales</h2>
          <button type="button" class="btn btn-ghost btn-sm text-success" id="btn-view-all-sales">View All</button>
        </div>
        ${
          recentSales.length
            ? `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Receipt</th><th>Mode</th><th class="text-right">Amount</th></tr></thead>
                <tbody>
                  ${recentSales
                    .map(
                      (s) => `
                    <tr>
                      <td class="mono">${escapeHtml(s.receipt_number)}</td>
                      <td>${s.status === 'CANCELLED' ? statusBadge('CANCELLED') : statusBadge(s.payment_mode)}</td>
                      <td class="text-right mono tabular ${s.status === 'CANCELLED' ? 'text-error' : ''}">${formatETB(s.total_amount)}</td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table></div>`
            : `<div class="empty-state"><p>No sales recorded yet.</p></div>`
        }
      </div>
    </div>
  `;

  document.getElementById('btn-view-all-sales')?.addEventListener('click', () => {
    document.querySelector('#owner-nav [data-view="sales"]')?.click();
  });
}

// ------------------------------------------------------------------
// 2. USER MANAGEMENT
// ------------------------------------------------------------------
async function renderUsers(state = { page: 1, search: '', role: '' }) {
  const res = await api.listUsers({ page: state.page, limit: 15, search: state.search, role: state.role });
  const users = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="usr-search" class="form-control" style="width:240px" placeholder="Search users..." value="${escapeHtml(state.search)}" />
          <select id="usr-role" class="form-control" style="width:180px">
            <option value="">All Roles</option>
            <option value="OWNER" ${state.role === 'OWNER' ? 'selected' : ''}>Owner</option>
            <option value="CASHIER" ${state.role === 'CASHIER' ? 'selected' : ''}>Cashier</option>
            <option value="SUPPLIER_MANAGER" ${state.role === 'SUPPLIER_MANAGER' ? 'selected' : ''}>Stock Manager</option>
          </select>
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-user">
          <span class="material-symbols-outlined">person_add</span>Create Staff User
        </button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Contact</th><th>Status</th><th class="text-right">Actions</th></tr></thead>
          <tbody>
            ${
              users.length
                ? users
                    .map(
                      (u) => `
                  <tr>
                    <td class="font-semibold">${escapeHtml(u.full_name)}</td>
                    <td class="mono">${escapeHtml(u.username)}</td>
                    <td><span class="badge badge-info">${escapeHtml(u.role)}</span></td>
                    <td class="text-sm text-muted">${escapeHtml(u.phone || u.email || '—')}</td>
                    <td>${statusBadge(u.is_active ? 'ACTIVE' : 'INACTIVE')}</td>
                    <td class="text-right">
                      ${
                        u.role === 'OWNER'
                          ? '<span class="text-sm text-muted">Owner</span>'
                          : `<div class="flex gap-2" style="justify-content:flex-end;align-items:center">
                               <button type="button" class="btn btn-secondary btn-sm" data-edit-user="${u.id}">Edit</button>
                               ${
                                 u.is_active
                                   ? `<button type="button" class="btn btn-danger btn-sm" data-deactivate-user="${u.id}">Deactivate</button>`
                                   : `<button type="button" class="btn btn-primary btn-sm" data-activate-user="${u.id}">Activate Again</button>`
                               }
                             </div>`
                      }
                    </td>
                  </tr>`
                    )
                    .join('')
                : `<tr><td colspan="6" class="empty-state">No users found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  bindLiveSearch('usr-search', (q) => renderUsers({ ...state, page: 1, search: q }));
  document.getElementById('usr-role').addEventListener('change', (e) => renderUsers({ ...state, page: 1, role: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderUsers({ ...state, page: Number(b.dataset.page) })));

  document.getElementById('btn-add-user').addEventListener('click', () => openUserModal(null, () => renderUsers(state)));
  viewEl.querySelectorAll('[data-edit-user]').forEach((b) => {
    const user = users.find((u) => u.id === Number(b.dataset.editUser));
    b.addEventListener('click', () => openUserModal(user, () => renderUsers(state)));
  });
  viewEl.querySelectorAll('[data-deactivate-user]').forEach((b) => {
    const user = users.find((u) => u.id === Number(b.dataset.deactivateUser));
    b.addEventListener('click', () => {
      openModal({
        title: 'Confirm Staff Deactivation',
        bodyHtml: `<p class="mb-2">Are you sure you want to deactivate <strong>${escapeHtml(user.full_name)}</strong> (<span class="mono">${escapeHtml(user.username)}</span>)?</p>
          <p class="text-sm text-muted">They will not be able to log in until you click <strong>Activate Again</strong>. Their past records stay safe.</p>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-danger" id="confirm-deact-user-btn">Yes, Deactivate</button>`,
        onMount(overlay, close) {
          overlay.querySelector('#confirm-deact-user-btn').addEventListener('click', async () => {
            try {
              await api.deactivateUser(user.id);
              showToast(`${user.full_name} deactivated`);
              close();
              renderUsers(state);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });

  viewEl.querySelectorAll('[data-activate-user]').forEach((b) => {
    const user = users.find((u) => u.id === Number(b.dataset.activateUser));
    b.addEventListener('click', async () => {
      try {
        await api.updateUser(user.id, { is_active: true });
        showToast(`${user.full_name} is active again`);
        renderUsers(state);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function openUserModal(user, onSaved) {
  const isEdit = Boolean(user);
  openModal({
    title: isEdit ? `Edit User — ${user.username}` : 'Create Staff Account',
    bodyHtml: `
      <form id="user-form">
        <div class="form-group">
          <label class="form-label">Full Name *</label>
          <input name="full_name" class="form-control" required value="${escapeHtml(user?.full_name || '')}" />
        </div>
        ${
          isEdit
            ? ''
            : `<div class="form-group">
                <label class="form-label">Username * (at least 1 letter)</label>
                <input name="username" class="form-control" required minlength="3" pattern=".*[A-Za-z].*" title="Username must contain at least one letter" />
              </div>`
        }
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Role *</label>
            <select name="role" class="form-control" required>
              <option value="CASHIER" ${user?.role === 'CASHIER' ? 'selected' : ''}>Cashier</option>
              <option value="SUPPLIER_MANAGER" ${user?.role === 'SUPPLIER_MANAGER' ? 'selected' : ''}>Supplier Manager</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Phone</label>
            <input name="phone" class="form-control" value="${escapeHtml(user?.phone || '')}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Email</label>
          <input name="email" type="email" class="form-control" value="${escapeHtml(user?.email || '')}" />
        </div>
        <div class="form-group">
          <label class="form-label">${isEdit ? 'New Password (leave blank to keep)' : 'Password * (min 6 chars)'}</label>
          <input name="password" type="password" class="form-control" ${isEdit ? '' : 'required minlength="6"'} />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
      <button type="button" class="btn btn-primary" id="save-user-btn">${isEdit ? 'Save Changes' : 'Create User'}</button>
    `,
    onMount(overlay, close) {
      overlay.querySelector('#save-user-btn').addEventListener('click', async () => {
        const fd = new FormData(overlay.querySelector('#user-form'));
        const payload = {
          full_name: fd.get('full_name'),
          role: fd.get('role'),
          phone: fd.get('phone') || null,
          email: fd.get('email') || null,
        };
        if (!isEdit) {
          const uname = String(fd.get('username') || '').trim();
          if (uname.length < 3) {
            return showToast('Username must be at least 3 characters', 'warning');
          }
          if (!/[A-Za-z]/.test(uname)) {
            return showToast('Username must contain at least one letter', 'warning');
          }
          payload.username = uname;
        }
        const pwd = fd.get('password');
        if (pwd) payload.password = pwd;

        try {
          if (isEdit) await api.updateUser(user.id, payload);
          else await api.createUser(payload);
          showToast(isEdit ? 'User updated' : 'User created');
          close();
          onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// ------------------------------------------------------------------
// 3. AVAILABLE ITEMS (with Deactivate confirmation & Activate Again)
// ------------------------------------------------------------------
async function renderProducts(state = { page: 1, search: '', status: '', showInactive: false }) {
  const res = await api.listProducts({
    page: state.page,
    limit: 50,
    is_active: state.showInactive ? 'false' : 'true',
    search: state.search,
  });
  let products = state.showInactive
    ? (res.data || []).filter((p) => !p.is_active)
    : (res.data || []).filter((p) => p.is_active && Number(p.stock_quantity) > 0);

  if (!state.showInactive && state.status === 'ACTIVE') {
    products = products.filter((p) => Number(p.stock_quantity) > Number(p.reorder_level));
  } else if (!state.showInactive && state.status === 'LOW_STOCK') {
    products = products.filter((p) => Number(p.stock_quantity) <= Number(p.reorder_level));
  }

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="prod-search" class="form-control" style="width:220px" placeholder="Search item name or ID..." value="${escapeHtml(state.search)}" />
          <select id="prod-status" class="form-control" style="width:160px">
            <option value="">Status</option>
            <option value="ACTIVE" ${state.status === 'ACTIVE' ? 'selected' : ''}>Active</option>
            <option value="LOW_STOCK" ${state.status === 'LOW_STOCK' ? 'selected' : ''}>Low Stock</option>
          </select>
          <label class="flex items-center gap-2 text-sm" style="cursor:pointer">
            <input type="checkbox" id="prod-show-inactive" ${state.showInactive ? 'checked' : ''} /> Show deactivated items
          </label>
        </div>
        <button type="button" class="btn btn-primary" id="btn-go-buy-stock">
          <span class="material-symbols-outlined">add_shopping_cart</span>Buy New Stock
        </button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Item ID</th><th>Name</th><th>Category</th><th class="text-right">Cost/Unit</th><th class="text-right">Sell Price</th><th class="text-right">In Stock</th><th>Status</th><th class="text-right">Actions</th></tr></thead>
          <tbody>
            ${
              products.length
                ? products
                    .map((p) => {
                      const isLow = Number(p.stock_quantity) <= Number(p.reorder_level);
                      return `
                    <tr>
                      <td class="mono">${escapeHtml(p.sku)}</td>
                      <td class="font-semibold">${escapeHtml(p.name)}</td>
                      <td>${escapeHtml(p.category)}</td>
                      <td class="text-right mono tabular">${formatETB(p.cost_price)}</td>
                      <td class="text-right mono tabular">${formatETB(p.selling_price)}</td>
                      <td class="text-right mono tabular ${isLow && p.is_active ? 'text-warning font-bold' : ''}">${p.stock_quantity} ${escapeHtml(p.unit)}</td>
                      <td>${p.is_active ? (isLow ? '<span class="badge badge-warning">LOW STOCK</span>' : statusBadge('ACTIVE')) : statusBadge('INACTIVE')}</td>
                      <td class="text-right">
                        <div class="flex gap-2" style="justify-content:flex-end;align-items:center">
                          ${
                            p.is_active
                              ? `<button type="button" class="btn btn-secondary btn-sm" data-edit-prod="${p.id}">Edit Price</button>
                                 <button type="button" class="btn btn-danger btn-sm" data-deact-prod="${p.id}">Deactivate</button>`
                              : `<button type="button" class="btn btn-primary btn-sm" data-react-prod="${p.id}">Activate Again</button>`
                          }
                        </div>
                      </td>
                    </tr>`;
                    })
                    .join('')
                : `<tr><td colspan="8" class="empty-state">${state.showInactive ? 'No deactivated items.' : 'No available items in stock right now. Use Buy Stock to request new items.'}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  bindLiveSearch('prod-search', (q) => renderProducts({ ...state, page: 1, search: q }));
  document.getElementById('prod-status').addEventListener('change', (e) => renderProducts({ ...state, page: 1, status: e.target.value }));
  document.getElementById('prod-show-inactive').addEventListener('change', (e) => renderProducts({ ...state, page: 1, showInactive: e.target.checked }));
  document.getElementById('btn-go-buy-stock').addEventListener('click', () => {
    document.querySelector('#owner-nav [data-view="procurements"]')?.click();
  });

  viewEl.querySelectorAll('[data-edit-prod]').forEach((b) => {
    const product = products.find((p) => p.id === Number(b.dataset.editProd));
    b.addEventListener('click', () => openProductModal(product, () => renderProducts(state)));
  });

  viewEl.querySelectorAll('[data-manage-vars]').forEach((b) => {
    const product = products.find((p) => p.id === Number(b.dataset.manageVars));
    b.addEventListener('click', () => openManageVariantsModal(product, () => renderProducts(state)));
  });

  // Deactivate WITH explicit confirmation modal identifying the product
  viewEl.querySelectorAll('[data-deact-prod]').forEach((b) => {
    const product = products.find((p) => p.id === Number(b.dataset.deactProd));
    b.addEventListener('click', () => {
      openModal({
        title: 'Confirm Deactivation',
        bodyHtml: `<p class="mb-2">Are you sure you want to deactivate <strong>${escapeHtml(product.name)}</strong> (<span class="mono">${escapeHtml(product.sku)}</span>)?</p>
          <p class="text-sm text-muted">Inactive items cannot be sold, but all past sales records stay safe. You can activate it again anytime.</p>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-danger" id="confirm-deact-btn">Yes, Deactivate</button>`,
        onMount(overlay, close) {
          overlay.querySelector('#confirm-deact-btn').addEventListener('click', async () => {
            try {
              await api.deactivateProduct(product.id);
              showToast(`${product.name} deactivated`);
              close();
              renderProducts(state);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });

  // Activate Again (reactivate without duplicating)
  viewEl.querySelectorAll('[data-react-prod]').forEach((b) => {
    const product = products.find((p) => p.id === Number(b.dataset.reactProd));
    b.addEventListener('click', async () => {
      try {
        await api.activateProduct(product.id);
        showToast(`${product.name} is active again`);
        renderProducts(state);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function openManageVariantsModal(product, onSaved) {
  async function loadAndRender() {
    const res = await api.listVariants({ product_id: product.id, limit: 100 });
    const variants = res.data || [];
    const totalVal = variants.filter((v) => v.is_active).reduce((s, v) => s + Number(v.stock_value || 0), 0);

    openModal({
      title: `Package Variants — ${product.name}`,
      size: 'modal-lg',
      bodyHtml: `
        <div class="flex justify-between items-center mb-3">
          <span class="text-sm text-muted">Each package size has independent stock, pricing, and a unique barcode.</span>
          <span class="badge badge-success mono">Total Stock Value: ${formatETB(totalVal)}</span>
        </div>
        <div class="table-wrap mb-4">
          <table class="data-table">
            <thead><tr><th>Package Variant</th><th>Barcode</th><th class="text-right">Qty</th><th class="text-right">Buy Price</th><th class="text-right">Sell Price</th><th class="text-right">Value</th><th>Status</th><th class="text-right">Action</th></tr></thead>
            <tbody>
              ${
                variants.length
                  ? variants.map((v) => `<tr>
                      <td class="font-semibold">${escapeHtml(v.package_label)}</td>
                      <td class="mono text-sm">${escapeHtml(v.barcode || '—')}</td>
                      <td class="text-right mono">${v.stock_quantity} ${escapeHtml(v.package_type)}</td>
                      <td class="text-right mono">${formatETB(v.purchase_price)}</td>
                      <td class="text-right mono">${formatETB(v.selling_price)}</td>
                      <td class="text-right mono">${formatETB(v.stock_value)}</td>
                      <td>${!v.is_active ? statusBadge('INACTIVE') : statusBadge(v.stock_status || 'NORMAL')}</td>
                      <td class="text-right">
                        ${
                          v.is_active
                            ? `<button type="button" class="btn btn-danger btn-sm" data-var-deact="${v.id}">Deactivate</button>`
                            : `<button type="button" class="btn btn-primary btn-sm" data-var-act="${v.id}">Activate</button>`
                        }
                      </td>
                    </tr>`).join('')
                  : `<tr><td colspan="8" class="empty-state">No package variants yet. Add one below.</td></tr>`
              }
            </tbody>
          </table>
        </div>
        <h4 class="mb-2">+ Add New Package Variant</h4>
        <form id="new-var-form">
          <div class="form-row-3">
            <div class="form-group"><label class="form-label">Package Type *</label><input name="package_type" class="form-control" required placeholder="e.g. Carton, Single, Bag" value="Carton" /></div>
            <div class="form-group"><label class="form-label">Package Size *</label><input name="package_size_value" type="number" step="0.01" min="0.01" class="form-control" required placeholder="e.g. 5, 1, 500, 6" /></div>
            <div class="form-group"><label class="form-label">Size Unit *</label><input name="package_size_unit" class="form-control" required placeholder="e.g. Litres, ml, kg, units" /></div>
          </div>
          <div class="form-row-3">
            <div class="form-group"><label class="form-label">Units / Package</label><input name="units_per_package" type="number" step="1" min="1" class="form-control" value="1" /></div>
            <div class="form-group"><label class="form-label">Initial Stock (pkgs)</label><input name="stock_quantity" type="number" step="0.01" min="0" class="form-control" value="0" /></div>
            <div class="form-group"><label class="form-label">Barcode (auto if blank)</label><input name="barcode" class="form-control mono" placeholder="Auto-generated" /></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Purchase Price / Pkg (ETB) *</label><input name="purchase_price" type="number" step="0.01" min="0" class="form-control" required value="${product.cost_price ?? 0}" /></div>
            <div class="form-group"><label class="form-label">Selling Price / Pkg (ETB) *</label><input name="selling_price" type="number" step="0.01" min="0" class="form-control" required value="${product.selling_price ?? 0}" /></div>
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Add Package Variant</button>
        </form>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Close</button>`,
      onMount(overlay, close) {
        overlay.querySelector('#new-var-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            const out = await api.createVariant({
              product_id: product.id,
              package_type: fd.get('package_type'),
              package_size_value: Number(fd.get('package_size_value')),
              package_size_unit: fd.get('package_size_unit'),
              units_per_package: Number(fd.get('units_per_package') || 1),
              stock_quantity: Number(fd.get('stock_quantity') || 0),
              purchase_price: Number(fd.get('purchase_price')),
              selling_price: Number(fd.get('selling_price')),
              barcode: fd.get('barcode') || undefined,
            });
            showToast(`Added ${out.data.package_label} (Barcode: ${out.data.barcode})`, 'success', 5000);
            close();
            if (onSaved) onSaved();
            loadAndRender();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        overlay.querySelectorAll('[data-var-deact]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await api.deactivateVariant(Number(btn.dataset.varDeact));
              showToast('Variant deactivated');
              close();
              loadAndRender();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
        overlay.querySelectorAll('[data-var-act]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await api.activateVariant(Number(btn.dataset.varAct));
              showToast('Variant activated');
              close();
              loadAndRender();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
      },
    });
  }
  loadAndRender().catch((err) => showToast(err.message, 'error'));
}

function openProductModal(product, onSaved) {
  const isEdit = Boolean(product);
  openModal({
    title: isEdit ? `Edit Product — ${product.sku}` : 'Add Product (ID Auto-Generated)',
    bodyHtml: `
      <form id="prod-form">
        ${
          isEdit
            ? `<div class="form-group"><label class="form-label">Product ID (Permanent)</label><input class="form-control mono" value="${escapeHtml(product.sku)}" disabled /></div>`
            : `<div class="status-banner success" style="font-size:12px">A unique permanent <strong>Product ID</strong> (e.g. <span class="mono">PRD-...</span>) will be generated automatically on save.</div>`
        }
        <div class="form-group"><label class="form-label">Product Name *</label><input name="name" class="form-control" required value="${escapeHtml(product?.name || '')}" /></div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Category *</label><input name="category" class="form-control" required value="${escapeHtml(product?.category || 'General')}" /></div>
          <div class="form-group"><label class="form-label">Unit</label><input name="unit" class="form-control" value="${escapeHtml(product?.unit || 'pcs')}" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Purchase Cost (ETB) *</label><input name="cost_price" type="number" step="0.01" min="0" class="form-control" required value="${product?.cost_price ?? ''}" /></div>
          <div class="form-group"><label class="form-label">Selling Price (ETB) *</label><input name="selling_price" type="number" step="0.01" min="0" class="form-control" required value="${product?.selling_price ?? ''}" /></div>
        </div>
        <div class="form-group"><label class="form-label">Barcode (optional)</label><input name="barcode" class="form-control" value="${escapeHtml(product?.barcode || '')}" /></div>
        <div class="form-group"><label class="form-label">Description</label><textarea name="description" class="form-control" rows="2">${escapeHtml(product?.description || '')}</textarea></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
      <button type="button" class="btn btn-primary" id="save-prod-btn">${isEdit ? 'Save Changes' : 'Create Product'}</button>
    `,
    onMount(overlay, close) {
      overlay.querySelector('#save-prod-btn').addEventListener('click', async () => {
        const fd = new FormData(overlay.querySelector('#prod-form'));
        const payload = {
          barcode: fd.get('barcode') || null,
          name: fd.get('name'),
          category: fd.get('category'),
          unit: fd.get('unit') || 'pcs',
          cost_price: Number(fd.get('cost_price')),
          selling_price: Number(fd.get('selling_price')),
          reorder_level: Number(product?.reorder_level ?? 5),
          description: fd.get('description') || null,
        };
        try {
          if (isEdit) {
            await api.updateProduct(product.id, payload);
            showToast('Product updated');
          } else {
            const res = await api.createProduct(payload);
            showToast(`Product created! Generated Product ID: ${res.data.sku}`, 'success', 6000);
          }
          close();
          onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// ------------------------------------------------------------------
// 4. INVENTORY MONITORING
// ------------------------------------------------------------------
async function renderInventory(state = { page: 1, movementType: '' }) {
  const [invRes, movRes] = await Promise.all([
    api.inventoryReport(),
    api.listMovements({ page: state.page, limit: 15, movement_type: state.movementType }),
  ]);
  const v = invRes.data.valuation;
  const movements = movRes.data || [];

  viewEl.innerHTML = `
    <div class="kpi-grid-4 mb-4">
      <div class="kpi-card"><span class="kpi-label">Active Products</span><div class="kpi-value">${v.total_products}</div></div>
      <div class="kpi-card"><span class="kpi-label">Total Stock Value (Cost)</span><div class="kpi-value">${formatETB(v.cost_value)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Retail Value</span><div class="kpi-value green">${formatETB(v.retail_value)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Low / Out of Stock</span><div class="kpi-value amber">${v.low_stock_count} / ${v.out_of_stock_count}</div></div>
    </div>

    <div class="card">
      <div class="toolbar">
        <h2 class="card-title">Stock Movement History</h2>
        <select id="mov-type" class="form-control" style="width:200px">
          <option value="">All Movement Types</option>
          <option value="PRODUCT_IN" ${state.movementType === 'PRODUCT_IN' ? 'selected' : ''}>Product IN</option>
          <option value="PRODUCT_OUT" ${state.movementType === 'PRODUCT_OUT' ? 'selected' : ''}>Product OUT</option>
          <option value="SALE" ${state.movementType === 'SALE' ? 'selected' : ''}>Sale</option>
          <option value="SALE_CANCELLATION" ${state.movementType === 'SALE_CANCELLATION' ? 'selected' : ''}>Sale Cancellation</option>
        </select>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Type</th><th>Product</th><th class="text-right">Qty</th><th>Before &rarr; After</th><th>Supplier / Reason</th><th>By</th></tr></thead>
          <tbody>
            ${
              movements.length
                ? movements
                    .map(
                      (m) => `
                  <tr>
                    <td class="mono text-sm">${formatDate(m.movement_date)}</td>
                    <td>${statusBadge(m.movement_type)}</td>
                    <td class="font-semibold">${escapeHtml(m.product_name)}</td>
                    <td class="text-right mono tabular">${m.quantity}</td>
                    <td class="mono text-sm">${m.quantity_before} &rarr; ${m.quantity_after}</td>
                    <td class="text-sm text-muted">${escapeHtml(m.supplier_name || m.reason || '—')}</td>
                    <td class="text-sm">${escapeHtml(m.performed_by_name)}</td>
                  </tr>`
                    )
                    .join('')
                : `<tr><td colspan="7" class="empty-state">No inventory movements found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(movRes.meta)}
    </div>
  `;

  document.getElementById('mov-type').addEventListener('change', (e) => renderInventory({ page: 1, movementType: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderInventory({ ...state, page: Number(b.dataset.page) })));
}

// ------------------------------------------------------------------
// 5. CUSTOMERS
// ------------------------------------------------------------------
async function renderCustomers(state = { page: 1, search: '' }) {
  const res = await api.listCustomers({ page: state.page, limit: 15, search: state.search });
  const customers = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input id="cust-search" class="form-control" style="width:260px" placeholder="Search customers..." value="${escapeHtml(state.search)}" />
        <button type="button" class="btn btn-primary" id="btn-add-customer"><span class="material-symbols-outlined">person_add</span>Add Customer</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Address</th><th class="text-right">Actions</th></tr></thead>
          <tbody>
            ${
              customers.length
                ? customers
                    .map(
                      (c) => `
                  <tr>
                    <td class="font-semibold">${escapeHtml(c.full_name)}</td>
                    <td class="mono">${escapeHtml(c.phone || '—')}</td>
                    <td>${escapeHtml(c.email || '—')}</td>
                    <td class="text-sm text-muted">${escapeHtml(c.address || '—')}</td>
                    <td class="text-right">
                      <button type="button" class="btn btn-secondary btn-sm" data-edit-cust="${c.id}">Edit</button>
                    </td>
                  </tr>`
                    )
                    .join('')
                : `<tr><td colspan="5" class="empty-state">No customers found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  bindLiveSearch('cust-search', (q) => renderCustomers({ page: 1, search: q }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderCustomers({ ...state, page: Number(b.dataset.page) })));
  document.getElementById('btn-add-customer').addEventListener('click', () => openCustomerModal(null, () => renderCustomers(state)));
  viewEl.querySelectorAll('[data-edit-cust]').forEach((b) => {
    const cust = customers.find((c) => c.id === Number(b.dataset.editCust));
    b.addEventListener('click', () => openCustomerModal(cust, () => renderCustomers(state)));
  });
}

function openCustomerModal(customer, onSaved) {
  const isEdit = Boolean(customer);
  openModal({
    title: isEdit ? `Edit Customer — ${customer.full_name}` : 'Add Customer',
    bodyHtml: `
      <form id="cust-form">
        <div class="form-group"><label class="form-label">Full Name *</label><input name="full_name" class="form-control" required value="${escapeHtml(customer?.full_name || '')}" /></div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Phone</label><input name="phone" class="form-control" value="${escapeHtml(customer?.phone || '')}" /></div>
          <div class="form-group"><label class="form-label">Email</label><input name="email" type="email" class="form-control" value="${escapeHtml(customer?.email || '')}" /></div>
        </div>
        <div class="form-group"><label class="form-label">Address</label><input name="address" class="form-control" value="${escapeHtml(customer?.address || '')}" /></div>
        <div class="form-group"><label class="form-label">Notes</label><textarea name="notes" class="form-control" rows="2">${escapeHtml(customer?.notes || '')}</textarea></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
      <button type="button" class="btn btn-primary" id="save-cust-btn">${isEdit ? 'Save Changes' : 'Create Customer'}</button>
    `,
    onMount(overlay, close) {
      overlay.querySelector('#save-cust-btn').addEventListener('click', async () => {
        const fd = new FormData(overlay.querySelector('#cust-form'));
        const payload = {
          full_name: fd.get('full_name'),
          phone: fd.get('phone') || null,
          email: fd.get('email') || null,
          address: fd.get('address') || null,
          notes: fd.get('notes') || null,
        };
        try {
          if (isEdit) await api.updateCustomer(customer.id, payload);
          else await api.createCustomer(payload);
          showToast(isEdit ? 'Customer updated' : 'Customer created');
          close();
          onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// ------------------------------------------------------------------
// 6. SALES HISTORY
// ------------------------------------------------------------------
async function renderSales(state = { page: 1, search: '', status: '' }) {
  const res = await api.listSaleItems({ page: state.page, limit: 30, search: state.search, status: state.status });
  const items = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="sale-search" class="form-control" style="width:240px" placeholder="Search receipt, product, customer..." value="${escapeHtml(state.search)}" />
          <select id="sale-status" class="form-control" style="width:160px">
            <option value="">All Statuses</option>
            <option value="COMPLETED" ${state.status === 'COMPLETED' ? 'selected' : ''}>Completed</option>
            <option value="CANCELLED" ${state.status === 'CANCELLED' ? 'selected' : ''}>Cancelled</option>
          </select>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Transaction</th><th>Product</th><th>Product ID</th><th class="text-right">Qty</th><th class="text-right">Price</th><th class="text-right">Subtotal</th><th>Customer</th><th>Mode</th><th>Date</th><th>Status</th><th class="text-right">Actions</th></tr></thead>
          <tbody>
            ${
              items.length
                ? items
                    .map((i, idx) => {
                      const isFirstInSale = idx === 0 || items[idx - 1].sale_id !== i.sale_id;
                      return `
                  <tr style="${isFirstInSale ? 'border-top:2px solid var(--border-strong)' : ''}">
                    <td class="mono font-semibold">${escapeHtml(i.receipt_number)}</td>
                    <td class="font-semibold">${escapeHtml(i.product_name)}</td>
                    <td class="mono text-sm">${escapeHtml(i.product_sku || '—')}</td>
                    <td class="text-right mono">${i.quantity}</td>
                    <td class="text-right mono">${formatETB(i.unit_price)}</td>
                    <td class="text-right mono font-bold">${formatETB(i.subtotal)}</td>
                    <td>${escapeHtml(i.customer_name || 'Walk-in')}</td>
                    <td>${statusBadge(i.payment_mode)}</td>
                    <td class="mono text-sm">${formatDateTime(i.sale_date)}</td>
                    <td>${statusBadge(i.sale_status)}</td>
                    <td class="text-right">
                      ${
                        isFirstInSale
                          ? `<button type="button" class="btn btn-secondary btn-sm" data-view-sale="${i.sale_id}">Receipt</button>`
                          : '<span class="text-sm text-muted">Same tx</span>'
                      }
                    </td>
                  </tr>`;
                    })
                    .join('')
                : `<tr><td colspan="11" class="empty-state">No sales found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  bindLiveSearch('sale-search', (q) => renderSales({ ...state, page: 1, search: q }));
  document.getElementById('sale-status').addEventListener('change', (e) => renderSales({ ...state, page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderSales({ ...state, page: Number(b.dataset.page) })));
  viewEl.querySelectorAll('[data-view-sale]').forEach((b) => b.addEventListener('click', () => openSaleDetailsModal(Number(b.dataset.viewSale))));
}

async function openSaleDetailsModal(id) {
  const res = await api.getSale(id);
  const s = res.data;
  const itemsHtml = (s.items || [])
    .map((i) => `<tr><td>${escapeHtml(i.product_name)}</td><td class="mono text-right">${i.quantity}</td><td class="mono text-right">${formatETB(i.unit_price)}</td><td class="mono text-right">${formatETB(i.subtotal)}</td></tr>`)
    .join('');
  const allocsHtml = (s.payment?.allocations || [])
    .map((a) => `<tr><td>${statusBadge(a.method)}</td><td>${escapeHtml(a.customer_name || a.reference_code || '—')}</td><td class="mono text-right">${formatETB(a.amount)}</td><td>${statusBadge(a.status)}</td></tr>`)
    .join('');

  openModal({
    title: `Sale Receipt — ${s.receipt_number}`,
    size: 'modal-lg',
    bodyHtml: `
      <div class="flex justify-between flex-wrap gap-2 mb-4">
        <div><span class="text-muted text-sm">Cashier:</span> <strong>${escapeHtml(s.cashier_name)}</strong></div>
        <div><span class="text-muted text-sm">Status:</span> ${statusBadge(s.status)}</div>
        <div><span class="text-muted text-sm">Total:</span> <strong class="mono">${formatETB(s.total_amount)}</strong></div>
      </div>
      ${s.cancellation_reason ? `<div class="status-banner error">Cancellation reason: ${escapeHtml(s.cancellation_reason)}</div>` : ''}
      <h4 class="mb-2">Items</h4>
      <table class="data-table mb-4"><thead><tr><th>Product</th><th class="text-right">Qty</th><th class="text-right">Price</th><th class="text-right">Subtotal</th></tr></thead><tbody>${itemsHtml}</tbody></table>
      <h4 class="mb-2">Payment Allocations</h4>
      <table class="data-table"><thead><tr><th>Method</th><th>Customer / Ref</th><th class="text-right">Amount</th><th>Status</th></tr></thead><tbody>${allocsHtml}</tbody></table>
    `,
    footerHtml: `<button type="button" class="btn btn-primary" data-modal-close>Close</button>`,
  });
}

function openCancelSaleModal(id, onCancelled) {
  openModal({
    title: 'Cancel Sale',
    bodyHtml: `
      <p class="text-sm text-muted mb-4">Cancelling restores product stock, reverses payment allocations, and cancels any linked Borrow debts. This cannot be undone.</p>
      <div class="form-group">
        <label class="form-label">Mandatory Cancellation Reason *</label>
        <textarea id="cancel-reason" class="form-control" rows="3" placeholder="Explain why this sale is cancelled..."></textarea>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Back</button>
      <button type="button" class="btn btn-danger" id="confirm-cancel-sale">Confirm Cancel Sale</button>
    `,
    onMount(overlay, close) {
      overlay.querySelector('#confirm-cancel-sale').addEventListener('click', async () => {
        const reason = overlay.querySelector('#cancel-reason').value.trim();
        if (!reason) {
          showToast('Cancellation reason is required', 'warning');
          return;
        }
        try {
          await api.cancelSale(id, reason);
          showToast('Sale cancelled and stock restored');
          close();
          onCancelled();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// ------------------------------------------------------------------
// 7. DEBT MANAGEMENT
// ------------------------------------------------------------------
async function renderDebts(state = { page: 1, status: '' }) {
  const res = await api.listDebts({ page: state.page, limit: 15, status: state.status });
  const debts = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <h2 class="card-title">Customer Debts &amp; Credit IDs</h2>
        <select id="debt-status" class="form-control" style="width:160px">
          <option value="">All Statuses</option>
          <option value="OPEN" ${state.status === 'OPEN' ? 'selected' : ''}>Open</option>
          <option value="PARTIAL" ${state.status === 'PARTIAL' ? 'selected' : ''}>Partial</option>
          <option value="PAID" ${state.status === 'PAID' ? 'selected' : ''}>Paid</option>
          <option value="CANCELLED" ${state.status === 'CANCELLED' ? 'selected' : ''}>Cancelled</option>
        </select>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Credit ID</th><th>Customer</th><th class="text-right">Principal</th><th class="text-right">Paid</th><th class="text-right">Outstanding</th><th>Due Date</th><th>Status</th><th class="text-right">Action</th></tr></thead>
          <tbody>
            ${
              debts.length
                ? debts
                    .map(
                      (d) => `
                  <tr>
                    <td class="mono font-semibold">${escapeHtml(d.borrow_id)}</td>
                    <td>${escapeHtml(d.customer_name)}</td>
                    <td class="text-right mono tabular">${formatETB(d.principal_amount)}</td>
                    <td class="text-right mono tabular text-success">${formatETB(d.amount_paid)}</td>
                    <td class="text-right mono tabular text-warning font-bold">${formatETB(d.outstanding_balance)}</td>
                    <td class="mono text-sm">${formatDate(d.due_date)}</td>
                    <td>${statusBadge(d.status)}</td>
                    <td class="text-right">
                      ${d.status === 'OPEN' || d.status === 'PARTIAL' ? `<button type="button" class="btn btn-primary btn-sm" data-repay="${d.id}">Repay</button>` : ''}
                    </td>
                  </tr>`
                    )
                    .join('')
                : `<tr><td colspan="8" class="empty-state">No debt records found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  document.getElementById('debt-status').addEventListener('change', (e) => renderDebts({ page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderDebts({ ...state, page: Number(b.dataset.page) })));
  viewEl.querySelectorAll('[data-repay]').forEach((b) => {
    const debt = debts.find((d) => d.id === Number(b.dataset.repay));
    b.addEventListener('click', () => openRepaymentModal(debt, () => renderDebts(state)));
  });
}

function openRepaymentModal(debt, onSaved) {
  openModal({
    title: `Record Repayment — ${debt.borrow_id}`,
    bodyHtml: `
      <p class="text-sm text-muted mb-4">Customer: <strong>${escapeHtml(debt.customer_name)}</strong> &bull; Outstanding: <strong class="mono">${formatETB(debt.outstanding_balance)}</strong></p>
      <form id="repay-form">
        <div class="form-row">
          <div class="form-group"><label class="form-label">Amount (ETB) *</label><input name="amount" type="number" step="0.01" min="0.01" max="${debt.outstanding_balance}" class="form-control" required value="${debt.outstanding_balance}" /></div>
          <div class="form-group"><label class="form-label">Method *</label><select name="method" class="form-control"><option value="CASH">CASH</option><option value="BANK">BANK</option></select></div>
        </div>
        <div class="form-group"><label class="form-label">Reference Code</label><input name="reference_code" class="form-control" placeholder="Bank / transfer ref (optional)" /></div>
        <div class="form-group"><label class="form-label">Notes</label><input name="notes" class="form-control" /></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
      <button type="button" class="btn btn-primary" id="save-repay-btn">Record Repayment</button>
    `,
    onMount(overlay, close) {
      overlay.querySelector('#save-repay-btn').addEventListener('click', async () => {
        const fd = new FormData(overlay.querySelector('#repay-form'));
        try {
          await api.addRepayment(debt.id, {
            amount: Number(fd.get('amount')),
            method: fd.get('method'),
            reference_code: fd.get('reference_code') || null,
            notes: fd.get('notes') || null,
          });
          showToast('Repayment recorded');
          close();
          onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// ------------------------------------------------------------------
// 8. EXPENSES
// ------------------------------------------------------------------
async function renderExpenses(state = { page: 1, category: '', startDate: '', endDate: '' }) {
  const res = await api.listExpenses({
    page: state.page,
    limit: 15,
    category: state.category,
    startDate: state.startDate,
    endDate: state.endDate,
  });
  const expenses = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <select id="exp-cat" class="form-control" style="width:150px">
            <option value="">All Categories</option>
            ${EXPENSE_CATEGORIES.map((c) => `<option value="${c}" ${state.category === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
          <input id="exp-start" type="date" class="form-control" value="${escapeHtml(state.startDate)}" />
          <input id="exp-end" type="date" class="form-control" value="${escapeHtml(state.endDate)}" />
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-expense"><span class="material-symbols-outlined">add</span>Add Expense</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Category</th><th>Title</th><th>Method</th><th class="text-right">Amount</th><th>Recorded By</th></tr></thead>
          <tbody>
            ${
              expenses.length
                ? expenses
                    .map(
                      (e) => `
                  <tr>
                    <td class="mono text-sm">${formatDate(e.expense_date)}</td>
                    <td><span class="badge badge-neutral">${escapeHtml(e.category)}</span></td>
                    <td class="font-semibold">${escapeHtml(e.title)}</td>
                    <td>${escapeHtml(e.payment_method)}</td>
                    <td class="text-right mono tabular text-error">${formatETB(e.amount)}</td>
                    <td class="text-sm">${escapeHtml(e.recorded_by_name)}</td>
                  </tr>`
                    )
                    .join('')
                : `<tr><td colspan="6" class="empty-state">No expenses recorded.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  document.getElementById('exp-cat').addEventListener('change', (e) => renderExpenses({ ...state, page: 1, category: e.target.value }));
  document.getElementById('exp-start').addEventListener('change', (e) => renderExpenses({ ...state, page: 1, startDate: e.target.value }));
  document.getElementById('exp-end').addEventListener('change', (e) => renderExpenses({ ...state, page: 1, endDate: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderExpenses({ ...state, page: Number(b.dataset.page) })));

  document.getElementById('btn-add-expense').addEventListener('click', () => {
    openModal({
      title: 'Record Expense',
      bodyHtml: `
        <form id="exp-form">
          <div class="form-row">
            <div class="form-group"><label class="form-label">Category *</label><select name="category" class="form-control">${EXPENSE_CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join('')}</select></div>
            <div class="form-group"><label class="form-label">Date</label><input name="expense_date" type="date" class="form-control" value="${new Date().toISOString().slice(0, 10)}" /></div>
          </div>
          <div class="form-group"><label class="form-label">Title *</label><input name="title" class="form-control" required placeholder="e.g. Monthly shop rent" /></div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Amount (ETB) *</label><input name="amount" type="number" step="0.01" min="0.01" class="form-control" required /></div>
            <div class="form-group"><label class="form-label">Payment Method</label><select name="payment_method" class="form-control"><option value="CASH">CASH</option><option value="BANK">BANK</option></select></div>
          </div>
          <div class="form-group"><label class="form-label">Notes</label><textarea name="notes" class="form-control" rows="2"></textarea></div>
        </form>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="save-exp-btn">Save Expense</button>`,
      onMount(overlay, close) {
        overlay.querySelector('#save-exp-btn').addEventListener('click', async () => {
          const fd = new FormData(overlay.querySelector('#exp-form'));
          try {
            await api.createExpense({
              category: fd.get('category'),
              title: fd.get('title'),
              amount: Number(fd.get('amount')),
              payment_method: fd.get('payment_method'),
              expense_date: fd.get('expense_date') || undefined,
              notes: fd.get('notes') || null,
            });
            showToast('Expense recorded');
            close();
            renderExpenses(state);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });
}

// ------------------------------------------------------------------
// 9. PRODUCT REQUESTS
// ------------------------------------------------------------------
async function renderRequests(state = { page: 1 }) {
  const res = await api.listProductRequests({ page: state.page, limit: 15 });
  const items = res.data || [];
  viewEl.innerHTML = `
    <div class="card">
      <div class="card-header"><h2 class="card-title">Unavailable Product Requests</h2></div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Product</th><th>Qty</th><th>Requested By</th><th>Status</th><th class="text-right">Action</th></tr></thead>
          <tbody>
            ${
              items.length
                ? items
                    .map(
                      (r) => `
                  <tr>
                    <td class="mono text-sm">${formatDate(r.created_at)}</td>
                    <td class="font-semibold">${escapeHtml(r.product_name)}</td>
                    <td class="mono">${r.requested_quantity} ${escapeHtml(r.unit)}</td>
                    <td>${escapeHtml(r.requested_by_name)}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td class="text-right">
                      ${
                        r.status === 'PENDING'
                          ? `<button type="button" class="btn btn-primary btn-sm" data-req-status="APPROVED" data-req-id="${r.id}">Approve</button>
                             <button type="button" class="btn btn-danger btn-sm" data-req-status="REJECTED" data-req-id="${r.id}">Reject</button>`
                          : `<span class="text-sm text-muted">${escapeHtml(r.handled_by_name || '—')}</span>`
                      }
                    </td>
                  </tr>`
                    )
                    .join('')
                : `<tr><td colspan="6" class="empty-state">No product requests yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  viewEl.querySelectorAll('[data-req-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api.updateProductRequestStatus(Number(btn.dataset.reqId), { status: btn.dataset.reqStatus });
        showToast(`Request ${btn.dataset.reqStatus.toLowerCase()}`);
        refreshPendingRequestsBadge();
        renderRequests(state);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// ------------------------------------------------------------------
// 10. BUSINESS REPORTS + ANNUAL TAX SAVINGS RESERVE
// ------------------------------------------------------------------
async function renderReports(state = { startDate: '', endDate: '' }) {
  const [finRes, salesRes, taxRes] = await Promise.all([
    api.financialReport({ startDate: state.startDate, endDate: state.endDate }),
    api.salesReport({ startDate: state.startDate, endDate: state.endDate, limit: 10 }),
    api.getTaxSettings(),
  ]);
  const f = finRes.data;
  const best = salesRes.data.best_selling_products || [];
  const tax = taxRes.data || { annual_tax: 0, monthly_tax_savings: 0, accumulated_reserve: 0, months_added: 0, max_months: 12 };
  const monthsAdded = Number(tax.months_added || 0);
  const maxMonths = Number(tax.max_months || 12);
  const allMonthsDone = monthsAdded >= maxMonths;
  const mb = f.expenses?.monthly_breakdown || {};
  const resultStatus = f.profitability?.result_status || (f.profitability.net_profit > 0 ? 'PROFIT' : f.profitability.net_profit < 0 ? 'LOSS' : 'NEUTRAL');
  const statusPillClass = resultStatus === 'PROFIT' ? 'badge-success' : resultStatus === 'LOSS' ? 'badge-danger' : 'badge-neutral';
  const statusPillLabel = resultStatus === 'PROFIT' ? 'PROFIT' : resultStatus === 'LOSS' ? 'LOSS' : 'BREAK-EVEN / NEUTRAL';

  viewEl.innerHTML = `
    <div class="card mb-4">
      <div class="toolbar" style="margin-bottom:0">
        <div><h2 class="card-title">Profit Report</h2><p class="card-subtitle">Active sales only &mdash; cancelled sales &amp; credit repayments excluded from revenue</p></div>
        <div class="toolbar-filters">
          <input id="rep-start" type="date" class="form-control" value="${escapeHtml(state.startDate)}" />
          <input id="rep-end" type="date" class="form-control" value="${escapeHtml(state.endDate)}" />
          <button type="button" class="btn btn-primary btn-sm" id="btn-apply-rep">Apply</button>
        </div>
      </div>
    </div>

    <div class="kpi-grid-4 mb-4">
      <div class="kpi-card"><span class="kpi-label">Total Sales (Revenue)</span><div class="kpi-value">${formatETB(f.sales.total_sales)}</div><span class="kpi-hint">${f.sales.total_transactions} completed / ${f.sales.cancelled_transactions} cancelled</span></div>
      <div class="kpi-card"><span class="kpi-label">Cash Collected</span><div class="kpi-value green">${formatETB(f.collections.cash_collected)}</div><span class="kpi-hint">Sales + Credit repayments</span></div>
      <div class="kpi-card"><span class="kpi-label">Bank Collected</span><div class="kpi-value green">${formatETB(f.collections.bank_collected)}</div><span class="kpi-hint">Sales + Credit repayments</span></div>
      <div class="kpi-card"><span class="kpi-label">Outstanding Debt</span><div class="kpi-value amber">${formatETB(f.outstanding_debt)}</div><span class="kpi-hint">Active unpaid credit balances</span></div>
    </div>

    <div class="kpi-grid-3 mb-4">
      <div class="kpi-card"><span class="kpi-label">Credit Sales (Gross)</span><div class="kpi-value">${formatETB(f.sales.credit_sales_gross ?? 0)}</div><span class="kpi-hint">Total sold on credit</span></div>
      <div class="kpi-card"><span class="kpi-label">Credit Repaid</span><div class="kpi-value green">${formatETB(f.sales.credit_repaid ?? f.collections.total_repaid ?? 0)}</div><span class="kpi-hint">Excluded from new revenue</span></div>
      <div class="kpi-card"><span class="kpi-label">Net Credit Outstanding</span><div class="kpi-value amber">${formatETB(f.sales.credit_outstanding ?? f.outstanding_debt)}</div><span class="kpi-hint">Remaining to collect</span></div>
    </div>

    <div class="kpi-grid-4 mb-4">
      <div class="kpi-card"><span class="kpi-label">Item Cost (COGS)</span><div class="kpi-value">${formatETB(f.profitability.cost_of_goods_sold)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Gross Profit</span><div class="kpi-value green">${formatETB(f.profitability.gross_profit)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Total Expenses</span><div class="kpi-value red">${formatETB(f.expenses.total_expenses)}</div></div>
      <div class="kpi-card">
        <div class="flex justify-between items-center">
          <span class="kpi-label">Net Profit / Loss</span>
          <span class="badge ${statusPillClass}">${statusPillLabel}</span>
        </div>
        <div class="kpi-value ${resultStatus === 'PROFIT' ? 'green' : resultStatus === 'LOSS' ? 'red' : ''}">${formatETB(f.profitability.net_profit)}</div>
      </div>
    </div>

    <div class="card mb-4">
      <div class="card-header">
        <div>
          <h2 class="card-title">Monthly Expense Breakdown</h2>
          <p class="card-subtitle">Each category is counted once &mdash; no double-counting of procurement costs.</p>
        </div>
        <strong class="mono text-error" style="font-size:18px">${formatETB(mb.total_monthly_expense ?? (f.profitability.cost_of_goods_sold + f.expenses.total_expenses))}</strong>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Expense Category</th><th class="text-right">Amount (ETB)</th></tr></thead>
          <tbody>
            <tr><td>Total Product Cost (COGS)</td><td class="text-right mono">${formatETB(mb.product_cost ?? f.profitability.cost_of_goods_sold)}</td></tr>
            <tr><td>Transport Cost</td><td class="text-right mono">${formatETB(mb.transport ?? 0)}</td></tr>
            <tr><td>Loading / Unloading Cost</td><td class="text-right mono">${formatETB(mb.loading ?? 0)}</td></tr>
            <tr><td>Utility Cost</td><td class="text-right mono">${formatETB(mb.utilities ?? 0)}</td></tr>
            <tr><td>Rent</td><td class="text-right mono">${formatETB(mb.rent ?? 0)}</td></tr>
            <tr><td>Salary</td><td class="text-right mono">${formatETB(mb.salary ?? 0)}</td></tr>
            <tr><td>Other Cost</td><td class="text-right mono">${formatETB(mb.other ?? 0)}</td></tr>
            <tr style="border-top:2px solid var(--border-strong)">
              <td><strong>Total Monthly Expense</strong></td>
              <td class="text-right mono font-bold text-error">${formatETB(mb.total_monthly_expense ?? (f.profitability.cost_of_goods_sold + f.expenses.total_expenses))}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="card mb-4" style="border:1px solid var(--warning-border)">
      <div class="card-header">
        <div>
          <h2 class="card-title">Annual Tax Savings Reserve</h2>
          <p class="card-subtitle">Money recommended to save for future tax. <strong>NOT deducted from Net Profit</strong> and NOT counted as an expense.</p>
        </div>
        <span class="badge ${allMonthsDone ? 'badge-success' : 'badge-warning'}">${monthsAdded} / ${maxMonths} Months Added</span>
      </div>
      <div class="kpi-grid-3 mb-4">
        <div class="kpi-card"><span class="kpi-label">Annual Tax Estimate</span><div class="kpi-value">${formatETB(tax.annual_tax)}</div></div>
        <div class="kpi-card"><span class="kpi-label">Monthly Tax Savings (Annual &divide; 12)</span><div class="kpi-value amber">${formatETB(tax.monthly_tax_savings)}</div><span class="kpi-hint">Suggested monthly reserve</span></div>
        <div class="kpi-card"><span class="kpi-label">Accumulated Tax Reserve</span><div class="kpi-value green">${formatETB(tax.accumulated_reserve)}</div></div>
      </div>
      ${allMonthsDone ? `<div class="status-banner success mb-3" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><span>All 12 months have been added for this tax year. You cannot add a 13th month.</span><button type="button" class="btn btn-primary btn-sm" id="btn-start-new-tax-year">Start New Year</button></div>` : ''}
      <form id="tax-form" class="form-row-3">
        <div class="form-group">
          <label class="form-label">Expected Annual Tax (ETB)</label>
          <input id="tax-annual-input" name="annual_tax" type="number" step="0.01" min="0" class="form-control" value="${tax.annual_tax}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Accumulated Reserve Saved (ETB)</label>
          <input id="tax-acc-input" name="accumulated_reserve" type="number" step="0.01" min="0" class="form-control" value="${tax.accumulated_reserve}" />
        </div>
        <div class="form-group" style="display:flex;align-items:flex-end;gap:8px">
          <button type="submit" class="btn btn-primary">Save Tax Plan</button>
          <button type="button" class="btn btn-secondary ${allMonthsDone ? 'hidden' : ''}" id="btn-add-monthly-reserve" ${allMonthsDone ? 'disabled' : ''}>+ Add 1 Month</button>
        </div>
      </form>
      <div id="tax-live-preview" class="text-sm text-muted mt-2">Suggested monthly reserve: <strong class="mono">${formatETB(tax.annual_tax / 12)}</strong> per month</div>
    </div>

    <div class="card">
      <div class="card-header"><h2 class="card-title">Best-Selling Products</h2></div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Product</th><th class="text-right">Qty Sold</th><th class="text-right">Revenue</th><th class="text-right">Estimated Profit</th></tr></thead>
          <tbody>
            ${
              best.length
                ? best.map((p) => `<tr><td class="font-semibold">${escapeHtml(p.product_name)}</td><td class="text-right mono">${p.total_quantity_sold}</td><td class="text-right mono">${formatETB(p.total_revenue)}</td><td class="text-right mono text-success">${formatETB(p.total_profit)}</td></tr>`).join('')
                : `<tr><td colspan="4" class="empty-state">No sales data yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-apply-rep').addEventListener('click', () => {
    renderReports({
      startDate: document.getElementById('rep-start').value,
      endDate: document.getElementById('rep-end').value,
    });
  });

  const annualInput = document.getElementById('tax-annual-input');
  annualInput.addEventListener('input', () => {
    const m = Math.max(0, Number(annualInput.value || 0)) / 12;
    document.getElementById('tax-live-preview').innerHTML = `Suggested monthly reserve: <strong class="mono">${formatETB(m)}</strong> per month (NOT deducted from profit)`;
  });

  document.getElementById('tax-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api.saveTaxSettings({
        annual_tax: Number(annualInput.value || 0),
        accumulated_reserve: Number(document.getElementById('tax-acc-input').value || 0),
      });
      showToast('Tax savings plan saved (Net Profit unchanged)');
      renderReports(state);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-start-new-tax-year')?.addEventListener('click', () => {
    openModal({
      title: 'Start New Tax Year?',
      bodyHtml: `<p class="mb-2">This will reset the Annual Tax Savings Reserve progress back to <strong>0 / 12 months</strong> so you can start again from <strong>Month 1</strong>.</p>
        <p class="text-sm text-muted">Your Expected Annual Tax amount stays saved (you can edit it anytime).</p>`,
      footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="confirm-new-tax-year">Yes, Start New Year</button>`,
      onMount(overlay, close) {
        overlay.querySelector('#confirm-new-tax-year').addEventListener('click', async () => {
          try {
            await api.startNewTaxYear();
            showToast('New tax year started! You can now add Month 1.');
            close();
            renderReports(state);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  document.getElementById('btn-add-monthly-reserve')?.addEventListener('click', async () => {
    if (allMonthsDone) return showToast('All 12 months have already been added.', 'warning');
    const annual = Number(annualInput.value || 0);
    if (annual <= 0) return showToast('Enter Annual Tax first', 'warning');
    try {
      const nextMonth = `Month ${monthsAdded + 1}`;
      await api.saveTaxSettings({ annual_tax: annual, add_to_reserve: annual / 12, month_key: nextMonth });
      showToast(`Added ${nextMonth} reserve (${monthsAdded + 1}/${maxMonths})`);
      renderReports(state);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ------------------------------------------------------------------
// 11. AUDIT LOGS
// ------------------------------------------------------------------
async function renderAuditLogs(state = { page: 1 }) {
  const res = await api.listAuditLogs({ page: state.page, limit: 25 });
  const logs = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="card-header"><h2 class="card-title">System Audit Logs (Immutable)</h2></div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Timestamp</th><th>User</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
          <tbody>
            ${
              logs.length
                ? logs
                    .map(
                      (l) => `
                  <tr>
                    <td class="mono text-sm">${formatDateTime(l.created_at)}</td>
                    <td>${escapeHtml(l.user_name || l.user_username || 'System')}</td>
                    <td><span class="badge badge-neutral mono">${escapeHtml(l.action)}</span></td>
                    <td class="text-sm">${escapeHtml(l.entity_type)} #${escapeHtml(l.entity_id || '—')}</td>
                    <td class="mono text-sm text-muted">${escapeHtml(l.metadata ? JSON.stringify(l.metadata) : '—')}</td>
                  </tr>`
                    )
                    .join('')
                : `<tr><td colspan="5" class="empty-state">No audit logs yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderAuditLogs({ page: Number(b.dataset.page) })));
}

// ------------------------------------------------------------------
// 12. BUY STOCK / PURCHASE REQUESTS (Owner -> Store Keeper)
// ------------------------------------------------------------------
async function renderProcurements(state = { page: 1, status: '' }) {
  const [res, prodRes, catRes] = await Promise.all([
    api.listProcurements({ page: state.page, limit: 15, status: state.status }),
    api.listProducts({ limit: 100 }),
    api.listCategories().catch(() => ({ data: [] })),
  ]);
  const rows = res.data || [];
  const products = prodRes.data || [];
  const categories = (catRes.data || []).map((c) => (typeof c === 'string' ? c : c.name));

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <select id="prc-status" class="form-control" style="width:180px">
          <option value="">All Statuses</option>
          <option value="PENDING" ${state.status === 'PENDING' ? 'selected' : ''}>Waiting</option>
          <option value="MISMATCH" ${state.status === 'MISMATCH' ? 'selected' : ''}>Problem</option>
          <option value="CONFIRMED" ${state.status === 'CONFIRMED' ? 'selected' : ''}>Added to Stock</option>
        </select>
        <button type="button" class="btn btn-primary" id="btn-new-prc"><span class="material-symbols-outlined">add</span>New Buy Request</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Code</th><th>Item</th><th>Supplier Name</th><th class="text-right">Qty</th><th class="text-right">Total Cost</th><th>Date</th><th>Status</th><th>Problem Note</th><th class="text-right">Action</th></tr></thead>
          <tbody>
            ${
              rows.length
                ? rows.map((r) => `<tr>
                    <td class="mono font-semibold">${escapeHtml(r.request_code)}</td>
                    <td><strong>${escapeHtml(r.product_name)}</strong>${r.package_label ? ` <span class="badge badge-info" style="margin-left:4px">${escapeHtml(r.package_label)}</span>` : ''}${r.product_sku ? `<div class="mono text-sm text-muted">${escapeHtml(r.product_sku)}</div>` : '<div class="text-sm text-warning">New Item</div>'}</td>
                    <td>${escapeHtml(r.supplier_name || '—')}</td>
                    <td class="text-right mono">${r.quantity} ${escapeHtml(r.unit)}</td>
                    <td class="text-right mono">${formatETB(r.total_acquisition_cost)}</td>
                    <td class="mono text-sm">${formatDate(r.purchase_date)}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td class="text-sm text-error">${escapeHtml(r.mismatch_reason || '—')}</td>
                    <td class="text-right">
                      ${r.status === 'MISMATCH' || r.status === 'PENDING' ? `<button type="button" class="btn btn-secondary btn-sm" data-edit-prc="${r.id}">Edit &amp; Resend</button>` : '—'}
                    </td>
                  </tr>`).join('')
                : `<tr><td colspan="9" class="empty-state">No buy requests yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  document.getElementById('prc-status').addEventListener('change', (e) => renderProcurements({ page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderProcurements({ ...state, page: Number(b.dataset.page) })));

  document.getElementById('btn-new-prc').addEventListener('click', () => openProcurementModal(null, products, categories, () => renderProcurements(state)));
  viewEl.querySelectorAll('[data-edit-prc]').forEach((b) => {
    const rec = rows.find((r) => r.id === Number(b.dataset.editPrc));
    b.addEventListener('click', () => openProcurementModal(rec, products, categories, () => renderProcurements(state)));
  });
}

function packageOptionsHtml(unit, productName = '', selectedSize = '') {
  const isWater = /water/i.test(productName || '');
  const list = isWater
    ? PACKAGE_OPTIONS.Water
    : PACKAGE_OPTIONS[unit] || [];
  if (!list.length) {
    return `<option value="1">1 ${escapeHtml(unit || 'unit')}</option>`;
  }
  return (
    `<option value="1">Standard (1 ${escapeHtml(unit)})</option>` +
    list
      .map(
        (opt) =>
          `<option value="${opt.size}" ${String(opt.size) === String(selectedSize) ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`
      )
      .join('')
  );
}

function unitOptionsHtml(category, selected = '') {
  const units = CATEGORY_UNITS[category] || CATEGORY_UNITS.Other;
  return units.map((u) => `<option value="${escapeHtml(u)}" ${u === selected ? 'selected' : ''}>${escapeHtml(u)}</option>`).join('');
}

function buildProcurementRowHtml(index, existing = null, products = [], categories = []) {
  const cat = existing?.category && CATEGORY_UNITS[existing.category] ? existing.category : 'Solid';
  const unit = existing?.unit || (CATEGORY_UNITS[cat] || [])[0];
  const datalistOpts = categories.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('');
  return `
    <div class="card mb-3 prc-item-card" data-prc-idx="${index}" style="padding:14px;border:1px solid var(--border-strong);background:var(--bg)">
      <div class="flex justify-between items-center mb-2">
        <strong class="text-sm">Item #${index + 1}</strong>
        <button type="button" class="btn btn-ghost btn-sm text-error prc-remove-row ${index === 0 ? 'hidden' : ''}">Remove</button>
      </div>
      ${
        existing
          ? ''
          : `<div class="form-row">
              <div class="form-group">
                <label class="form-label">Pick Existing Item (optional)</label>
                <select class="form-control prc-product-select">
                  <option value="">— New Item —</option>
                  ${products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${escapeHtml(p.sku)})</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Product Category (searchable / custom)</label>
                <div class="flex gap-1">
                  <input list="prc-cat-datalist-${index}" class="form-control prc-prod-category" placeholder="e.g. Biscuit, Oil, Water..." value="${escapeHtml(existing?.product_category || '')}" />
                  <datalist id="prc-cat-datalist-${index}">${datalistOpts}</datalist>
                  <button type="button" class="btn btn-secondary btn-sm prc-add-cat-btn" title="Save custom category">+ Save</button>
                </div>
              </div>
            </div>`
      }
      <div class="form-row">
        <div class="form-group"><label class="form-label">Product Name *</label><input class="form-control prc-name" required value="${escapeHtml(existing?.product_name || '')}" /></div>
        <div class="form-group"><label class="form-label">Company Name *</label><input class="form-control prc-company" required placeholder="Type supplier company name..." value="${escapeHtml(existing?.company_name || existing?.supplier_name || '')}" /></div>
      </div>
      <div class="form-row-3">
        <div class="form-group">
          <label class="form-label">Category *</label>
          <select class="form-control prc-category">
            <option value="Solid" ${cat === 'Solid' ? 'selected' : ''}>Solid</option>
            <option value="Liquid" ${cat === 'Liquid' ? 'selected' : ''}>Liquid</option>
            <option value="Other" ${cat === 'Other' ? 'selected' : ''}>Other</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Unit *</label>
          <select class="form-control prc-unit">${unitOptionsHtml(cat, unit)}</select>
        </div>
        <div class="form-group">
          <label class="form-label">Package Size</label>
          <select class="form-control prc-package-size">${packageOptionsHtml(unit, existing?.product_name || '', existing?.package_size || '')}</select>
        </div>
      </div>
      <div class="form-group prc-liter-group ${cat === 'Liquid' && (unit === 'Dozen' || unit === 'Carton') ? '' : 'hidden'}">
        <label class="form-label">Bottle Liter Size (for Liquid Dozen / Carton)</label>
        <select class="form-control prc-liter-size">
          <option value="">Select liter size...</option>
          ${(PACKAGE_OPTIONS.Liter || []).map((opt) => `<option value="${opt.size}">${escapeHtml(opt.label)}</option>`).join('')}
        </select>
      </div>
      <div class="form-row">
        <div class="form-group"><label class="form-label">Packages Purchased (Qty) *</label><input class="form-control prc-qty" type="number" step="0.01" min="0.01" required value="${existing?.quantity ?? ''}" /></div>
        <div class="form-group"><label class="form-label">Package Variant</label><input class="form-control prc-base-qty mono" readonly value="${escapeHtml(existing?.package_label || '')}" placeholder="e.g. 6 units (10 pieces)" /></div>
      </div>
      <div class="form-group"><label class="form-label">Buy Cost (Total for all units, ETB) *</label><input class="form-control prc-buy-total" type="number" step="0.01" min="0" required value="${existing?.buy_cost_total ?? (existing ? Number(existing.quantity) * Number(existing.purchase_cost) : '')}" /></div>
      <div class="prc-item-costs">
        <div class="form-row-3">
          <div class="form-group"><label class="form-label">Transport Cost (ETB)</label><input class="form-control prc-transport" type="number" step="0.01" min="0" value="${existing?.transport_expense ?? 0}" /></div>
          <div class="form-group"><label class="form-label">Loading Cost (ETB)</label><input class="form-control prc-loading" type="number" step="0.01" min="0" value="${existing?.loading_expense ?? 0}" /></div>
          <div class="form-group"><label class="form-label">Other Cost (ETB)</label><input class="form-control prc-other" type="number" step="0.01" min="0" value="${existing?.other_expense ?? 0}" /></div>
        </div>
      </div>
      <div class="form-row-3" style="align-items:end;padding:10px;border-radius:8px;background:var(--surface);border:1px solid var(--border)">
        <div>
          <div class="text-sm text-muted">Total Cost</div>
          <div class="mono font-bold prc-total-display">ETB 0.00</div>
        </div>
        <div>
          <div class="text-sm text-muted">Cost Per Unit</div>
          <div class="mono font-bold text-warning prc-cpu-display">ETB 0.00</div>
        </div>
        <div class="form-group" style="margin-bottom:0">
          <label class="form-label">Selling Price / Unit (ETB) *</label>
          <input class="form-control prc-sell" type="number" step="0.01" min="0" required value="${existing?.selling_price ?? ''}" />
        </div>
      </div>
      <div class="text-sm mt-2 prc-margin-display text-muted">Profit per unit: —</div>
    </div>
  `;
}

function openProcurementModal(existing, products, categories, onSaved) {
  const isEdit = Boolean(existing);
  let mode = 'single';

  openModal({
    title: isEdit ? `Edit & Resend — ${existing.request_code}` : 'New Buy Request',
    size: 'modal-lg',
    bodyHtml: `
      ${
        isEdit
          ? ''
          : `<div class="flex gap-2 mb-3">
              <button type="button" class="btn btn-primary btn-sm" id="prc-mode-single">Single Item Request</button>
              <button type="button" class="btn btn-secondary btn-sm" id="prc-mode-multi">Multiple Item Request</button>
            </div>`
      }
      <div class="form-group">
        <label class="form-label">Purchase Date</label>
        <input id="prc-date" type="date" class="form-control" value="${escapeHtml(existing?.purchase_date ? formatDate(existing.purchase_date) : new Date().toISOString().slice(0, 10))}" />
      </div>
      <div id="prc-rows-container">${buildProcurementRowHtml(0, existing, products, categories)}</div>
      ${
        isEdit
          ? ''
          : `<button type="button" class="btn btn-secondary btn-sm hidden" id="prc-add-row">+ Add Another Product</button>
             <div id="prc-shared-costs-box" class="card hidden mt-3" style="padding:14px;border:1px solid var(--primary);background:var(--surface-alt)">
               <div class="font-semibold text-sm mb-2">Shared Costs (entered once — divided equally across all added products)</div>
               <div class="form-row-3">
                 <div class="form-group" style="margin-bottom:6px">
                   <label class="form-label">Transport Cost (ETB)</label>
                   <input id="prc-shared-transport" type="number" step="0.01" min="0" class="form-control" value="0" />
                 </div>
                 <div class="form-group" style="margin-bottom:6px">
                   <label class="form-label">Loading Cost (ETB)</label>
                   <input id="prc-shared-loading" type="number" step="0.01" min="0" class="form-control" value="0" />
                 </div>
                 <div class="form-group" style="margin-bottom:6px">
                   <label class="form-label">Other Cost (ETB)</label>
                   <input id="prc-shared-other" type="number" step="0.01" min="0" class="form-control" value="0" />
                 </div>
               </div>
               <div id="prc-shared-summary" class="text-sm mono text-muted">Share per product: ETB 0.00</div>
             </div>`
      }
    `,
    footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="save-prc-btn">${isEdit ? 'Resend to Stock Manager' : 'Send to Stock Manager'}</button>`,
    onMount(overlay, close) {
      const container = overlay.querySelector('#prc-rows-container');
      const addRowBtn = overlay.querySelector('#prc-add-row');
      const singleBtn = overlay.querySelector('#prc-mode-single');
      const multiBtn = overlay.querySelector('#prc-mode-multi');
      const sharedBox = overlay.querySelector('#prc-shared-costs-box');
      const sharedTrInput = overlay.querySelector('#prc-shared-transport');
      const sharedLdInput = overlay.querySelector('#prc-shared-loading');
      const sharedOtInput = overlay.querySelector('#prc-shared-other');
      const sharedSummary = overlay.querySelector('#prc-shared-summary');

      function getSharedTotals() {
        const cards = container.querySelectorAll('.prc-item-card');
        const count = Math.max(1, cards.length);
        const tr = Number(sharedTrInput?.value || 0);
        const ld = Number(sharedLdInput?.value || 0);
        const ot = Number(sharedOtInput?.value || 0);
        const totalShared = tr + ld + ot;
        return { count, tr, ld, ot, totalShared, sharePerItem: totalShared / count };
      }

      function syncModeVisibility() {
        const isMulti = mode === 'multi';
        container.querySelectorAll('.prc-item-costs').forEach((el) => {
          el.classList.toggle('hidden', isMulti);
        });
        if (sharedBox) sharedBox.classList.toggle('hidden', !isMulti);
        if (addRowBtn) addRowBtn.classList.toggle('hidden', !isMulti);
      }

      function calcAllRows() {
        const shared = getSharedTotals();
        if (sharedSummary) {
          sharedSummary.textContent =
            mode === 'multi'
              ? `Total shared: ${formatETB(shared.totalShared)} ÷ ${shared.count} product(s) = ${formatETB(shared.sharePerItem)} added to each product's Total Cost`
              : '';
        }
        container.querySelectorAll('.prc-item-card').forEach((c) => calcRow(c, shared.sharePerItem));
      }

      function buildRowVariantLabel(card) {
        const catVal = card.querySelector('.prc-category')?.value || '';
        const unitVal = card.querySelector('.prc-unit')?.value || 'Unit';
        const pkgSel = card.querySelector('.prc-package-size');
        const pkgLabelText = pkgSel?.options[pkgSel.selectedIndex]?.text || '';
        const pkgSize = Number(pkgSel?.value || 1);
        const literSel = card.querySelector('.prc-liter-size');
        const literVal = literSel?.value || '';

        if (catVal === 'Liquid' && (unitVal === 'Dozen' || unitVal === 'Carton') && literVal) {
          const basePart = pkgSize !== 1 && pkgLabelText ? pkgLabelText : (unitVal === 'Dozen' ? 'Dozen (12 units)' : unitVal);
          return `${unitVal} — ${literVal} L (${basePart})`;
        }
        if (pkgSize !== 1 && pkgLabelText) {
          return `${unitVal} — ${pkgLabelText}`;
        }
        return `${unitVal} — Standard`;
      }

      function calcRow(card, sharedShare = null) {
        const qty = Number(card.querySelector('.prc-qty').value || 0);
        const pkgSel = card.querySelector('.prc-package-size');
        const pkgText = pkgSel?.options[pkgSel.selectedIndex]?.text || '';
        const pkgSizeNum = Number(pkgSel?.value || 1);
        const baseEl = card.querySelector('.prc-base-qty');
        if (baseEl) {
          baseEl.value = qty > 0
            ? `${pkgText || pkgSizeNum} (${qty} pieces)`
            : `${pkgText || pkgSizeNum} (0 pieces)`;
        }

        const buy = Number(card.querySelector('.prc-buy-total').value || 0);
        let tr = 0;
        let ld = 0;
        let ot = 0;
        let shareAdd = 0;
        if (mode === 'multi') {
          shareAdd = sharedShare !== null ? sharedShare : getSharedTotals().sharePerItem;
        } else {
          tr = Number(card.querySelector('.prc-transport').value || 0);
          ld = Number(card.querySelector('.prc-loading').value || 0);
          ot = Number(card.querySelector('.prc-other').value || 0);
        }
        const sell = Number(card.querySelector('.prc-sell').value || 0);

        const total = buy + tr + ld + ot + shareAdd;
        const cpu = qty > 0 ? total / qty : 0;

        card.querySelector('.prc-total-display').textContent = formatETB(total);
        card.querySelector('.prc-cpu-display').textContent = formatETB(cpu);

        const marginEl = card.querySelector('.prc-margin-display');
        if (sell > 0 && qty > 0) {
          const margin = sell - cpu;
          if (margin <= 0) {
            marginEl.innerHTML = `<span class="text-error font-semibold">Selling price (${formatETB(sell)}) must be greater than Cost Per Package (${formatETB(cpu)})!</span>`;
          } else {
            marginEl.innerHTML = `<span class="text-success font-semibold">Expected profit per package: ${formatETB(margin)}</span>`;
          }
        } else {
          marginEl.textContent = 'Enter Quantity, Buy Cost, and Selling Price to see profit per package.';
        }
      }

      function bindRow(card) {
        const catSel = card.querySelector('.prc-category');
        const unitSel = card.querySelector('.prc-unit');
        const pkgSel = card.querySelector('.prc-package-size');
        const nameInput = card.querySelector('.prc-name');
        const prodSel = card.querySelector('.prc-product-select');
        const addCatBtn = card.querySelector('.prc-add-cat-btn');
        const prodCatInput = card.querySelector('.prc-prod-category');

        function refreshPackages() {
          if (pkgSel) {
            pkgSel.innerHTML = packageOptionsHtml(unitSel.value, nameInput?.value || '');
          }
          const literGroup = card.querySelector('.prc-liter-group');
          if (literGroup) {
            const showLiter = catSel.value === 'Liquid' && (unitSel.value === 'Dozen' || unitSel.value === 'Carton');
            literGroup.classList.toggle('hidden', !showLiter);
            if (!showLiter) {
              const literSel = card.querySelector('.prc-liter-size');
              if (literSel) literSel.value = '';
            }
          }
        }

        catSel.addEventListener('change', () => {
          unitSel.innerHTML = unitOptionsHtml(catSel.value);
          refreshPackages();
          calcRow(card);
        });
        unitSel.addEventListener('change', () => {
          refreshPackages();
          calcRow(card);
        });
        nameInput?.addEventListener('input', () => {
          if (/water/i.test(nameInput.value)) {
            refreshPackages();
            calcRow(card);
          }
        });
        pkgSel?.addEventListener('change', () => calcRow(card));
        card.querySelector('.prc-liter-size')?.addEventListener('change', () => calcRow(card));

        addCatBtn?.addEventListener('click', async () => {
          const val = (prodCatInput?.value || '').trim();
          if (!val) return showToast('Type a category name first', 'warning');
          try {
            await api.createCategory(val);
            if (!categories.includes(val)) categories.push(val);
            showToast(`Category "${val}" saved`);
            const dl = card.querySelector('datalist');
            if (dl) dl.innerHTML = categories.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        prodSel?.addEventListener('change', () => {
          const p = products.find((x) => x.id === Number(prodSel.value));
          if (p) {
            card.querySelector('.prc-name').value = p.name;
            if (prodCatInput) prodCatInput.value = p.category || '';
            const mappedCat = CATEGORY_UNITS[p.category] ? p.category : 'Solid';
            catSel.value = mappedCat;
            unitSel.innerHTML = unitOptionsHtml(mappedCat, p.unit);
            refreshPackages();
            card.querySelector('.prc-sell').value = p.selling_price;
            calcRow(card);
          }
        });

        card.addEventListener('input', () => calcAllRows());
        card.querySelector('.prc-remove-row')?.addEventListener('click', () => {
          card.remove();
          calcAllRows();
        });
        calcRow(card);
      }

      container.querySelectorAll('.prc-item-card').forEach(bindRow);
      [sharedTrInput, sharedLdInput, sharedOtInput].forEach((inp) => {
        inp?.addEventListener('input', () => calcAllRows());
      });
      syncModeVisibility();
      calcAllRows();

      singleBtn?.addEventListener('click', () => {
        mode = 'single';
        singleBtn.className = 'btn btn-primary btn-sm';
        multiBtn.className = 'btn btn-secondary btn-sm';
        const cards = container.querySelectorAll('.prc-item-card');
        cards.forEach((c, i) => { if (i > 0) c.remove(); });
        syncModeVisibility();
        calcAllRows();
      });

      multiBtn?.addEventListener('click', () => {
        mode = 'multi';
        multiBtn.className = 'btn btn-primary btn-sm';
        singleBtn.className = 'btn btn-secondary btn-sm';
        syncModeVisibility();
        calcAllRows();
      });

      addRowBtn?.addEventListener('click', () => {
        const idx = container.querySelectorAll('.prc-item-card').length;
        const temp = document.createElement('div');
        temp.innerHTML = buildProcurementRowHtml(idx, null, products, categories);
        const newCard = temp.firstElementChild;
        container.appendChild(newCard);
        bindRow(newCard);
        syncModeVisibility();
        calcAllRows();
      });

      overlay.querySelector('#save-prc-btn').addEventListener('click', async () => {
        const purchaseDate = overlay.querySelector('#prc-date').value;
        const cards = Array.from(container.querySelectorAll('.prc-item-card'));
        const items = [];
        const isMulti = mode === 'multi' && cards.length > 0;
        const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
        const sharedTr = isMulti ? Number(sharedTrInput?.value || 0) : 0;
        const sharedLd = isMulti ? Number(sharedLdInput?.value || 0) : 0;
        const sharedOt = isMulti ? Number(sharedOtInput?.value || 0) : 0;
        let remTr = sharedTr;
        let remLd = sharedLd;
        let remOt = sharedOt;

        for (let idx = 0; idx < cards.length; idx++) {
          const card = cards[idx];
          const isLast = idx === cards.length - 1;
          const name = card.querySelector('.prc-name').value.trim();
          const company = card.querySelector('.prc-company').value.trim();
          const qty = Number(card.querySelector('.prc-qty').value);
          const pkgSel = card.querySelector('.prc-package-size');
          const pkgSize = Number(pkgSel?.value || 1);
          const pkgLabelText = pkgSel?.options[pkgSel.selectedIndex]?.text || '';
          const unitVal = card.querySelector('.prc-unit').value;
          const variantLabel = pkgSize !== 1 && pkgLabelText ? `${unitVal} — ${pkgLabelText}` : `${unitVal} — Standard`;
          const buyTotal = Number(card.querySelector('.prc-buy-total').value);
          let transport = 0;
          let loading = 0;
          let other = 0;
          if (isMulti) {
            transport = isLast ? round2(remTr) : round2(sharedTr / cards.length);
            loading = isLast ? round2(remLd) : round2(sharedLd / cards.length);
            other = isLast ? round2(remOt) : round2(sharedOt / cards.length);
            remTr = round2(remTr - transport);
            remLd = round2(remLd - loading);
            remOt = round2(remOt - other);
          } else {
            transport = Number(card.querySelector('.prc-transport').value || 0);
            loading = Number(card.querySelector('.prc-loading').value || 0);
            other = Number(card.querySelector('.prc-other').value || 0);
          }
          const sell = Number(card.querySelector('.prc-sell').value);
          const cpu = qty > 0 ? (buyTotal + transport + loading + other) / qty : 0;

          if (!name || !company || !(qty > 0)) {
            return showToast('Product Name, Company Name, and Quantity > 0 are required', 'warning');
          }
          if (sell > 0 && sell <= cpu) {
            return showToast(`Selling price must be greater than Cost Per Package (${formatETB(cpu)}) for ${name}`, 'warning');
          }

          const catVal = card.querySelector('.prc-category').value;
          const literVal = card.querySelector('.prc-liter-size')?.value || '';
          const hasLiquidDozenLiter = catVal === 'Liquid' && (unitVal === 'Dozen' || unitVal === 'Carton') && Boolean(literVal);

          const obj = {
            product_name: name,
            company_name: company,
            category: card.querySelector('.prc-prod-category')?.value.trim() || catVal,
            unit: unitVal,
            package_type: unitVal,
            package_label: variantLabel,
            package_size_value: hasLiquidDozenLiter ? Number(literVal) : pkgSize,
            package_size_unit: hasLiquidDozenLiter || /liter/i.test(unitVal) ? 'L' : /kilo|kg/i.test(unitVal) ? 'kg' : 'units',
            units_per_package: pkgSize,
            quantity: qty,
            buy_cost_total: buyTotal,
            transport_expense: transport,
            loading_expense: loading,
            other_expense: other,
            selling_price: sell,
            purchase_date: purchaseDate,
          };
          const pid = card.querySelector('.prc-product-select')?.value;
          if (!isEdit && pid) obj.product_id = Number(pid);
          items.push(obj);
        }

        try {
          if (isEdit) {
            await api.updateProcurement(existing.id, items[0]);
            showToast('Buy request resent to Stock Manager');
          } else if (mode === 'multi' && items.length > 1) {
            await api.createProcurement({ items, purchase_date: purchaseDate });
            showToast(`Sent ${items.length} items to Stock Manager`);
          } else {
            await api.createProcurement(items[0]);
            showToast('Buy request sent to Stock Manager');
          }
          close();
          onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// ------------------------------------------------------------------
// 13. OWNER-ISSUED CREDIT IDs + PURCHASE-HISTORY PREDICTION
// ------------------------------------------------------------------
async function renderBorrowIds(state = { page: 1, search: '', status: '' }) {
  const [res, custRes, predRes] = await Promise.all([
    api.listBorrowIds({ page: state.page, limit: 15, search: state.search, status: state.status }),
    api.listCustomers({ limit: 100 }),
    api.predictBorrowEligibility(),
  ]);
  const rows = res.data || [];
  const customers = custRes.data || [];
  const candidates = (predRes.data?.candidates || []).filter((c) => c.completed_purchases > 0 || c.qualifies);

  viewEl.innerHTML = `
    <div class="card mb-4">
      <div class="card-header">
        <div>
          <h2 class="card-title">Customer Credit Eligibility Prediction</h2>
          <p class="card-subtitle">Calculated from real completed sales history (cancelled sales excluded).</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-auto-issue-bids">Auto-Issue Eligible IDs</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Customer</th><th class="text-right">Sales</th><th class="text-right">Total Spent</th><th class="text-right">Score</th><th>Why They Qualify</th><th class="text-right">Suggested Limit</th><th>Status</th></tr></thead>
          <tbody>
            ${
              candidates.length
                ? candidates
                    .map(
                      (c) => `<tr>
                        <td class="font-semibold">${escapeHtml(c.customer_name)}</td>
                        <td class="text-right mono">${c.completed_purchases}</td>
                        <td class="text-right mono">${formatETB(c.total_spent)}</td>
                        <td class="text-right mono font-bold">${c.eligibility_score}/100</td>
                        <td class="text-sm text-muted">${escapeHtml(c.reason)}</td>
                        <td class="text-right mono">${formatETB(c.suggested_credit_limit)}</td>
                        <td>${c.already_has_active_id ? `<span class="badge badge-info">${escapeHtml(c.active_borrow_id)}</span>` : c.qualifies ? '<span class="badge badge-success">ELIGIBLE</span>' : '<span class="badge badge-neutral">NOT YET</span>'}</td>
                      </tr>`
                    )
                    .join('')
                : `<tr><td colspan="7" class="empty-state">No completed customer sales history yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="bid-search" class="form-control" style="width:220px" placeholder="Search Credit ID or customer..." value="${escapeHtml(state.search)}" />
          <select id="bid-status" class="form-control" style="width:160px">
            <option value="">All Statuses</option>
            <option value="ACTIVE" ${state.status === 'ACTIVE' ? 'selected' : ''}>Active</option>
            <option value="INACTIVE" ${state.status === 'INACTIVE' ? 'selected' : ''}>Inactive</option>
            <option value="REVOKED" ${state.status === 'REVOKED' ? 'selected' : ''}>Revoked</option>
          </select>
        </div>
        <button type="button" class="btn btn-primary" id="btn-issue-bid"><span class="material-symbols-outlined">badge</span>Issue Credit ID</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Credit ID</th><th>Customer</th><th class="text-right">Credit Limit</th><th class="text-right">Outstanding Debt</th><th>Issued At</th><th>Status</th><th class="text-right">Actions</th></tr></thead>
          <tbody>
            ${
              rows.length
                ? rows.map((b) => `<tr>
                    <td class="mono font-bold">${escapeHtml(b.borrow_id)}</td>
                    <td class="font-semibold">${escapeHtml(b.customer_name)}${b.eligibility_reason ? `<div class="text-sm text-muted">${escapeHtml(b.eligibility_reason)}</div>` : ''}</td>
                    <td class="text-right mono">${formatETB(b.credit_limit ?? 5000)}</td>
                    <td class="text-right mono text-warning">${formatETB(b.outstanding_debt)}</td>
                    <td class="mono text-sm">${formatDate(b.issued_at)}</td>
                    <td>${statusBadge(b.status)}</td>
                    <td class="text-right">
                      ${
                        b.status === 'REVOKED'
                          ? `<span class="text-sm text-muted">Permanently revoked</span>`
                          : `<div class="flex gap-2" style="justify-content:flex-end;align-items:center">
                               ${b.status === 'INACTIVE' ? `<button type="button" class="btn btn-primary btn-sm" data-bid-st="ACTIVE" data-bid-id="${b.id}">Activate</button>` : ''}
                               ${b.status === 'ACTIVE' ? `<button type="button" class="btn btn-secondary btn-sm" data-bid-st="INACTIVE" data-bid-id="${b.id}">Deactivate</button>` : ''}
                               <button type="button" class="btn btn-danger btn-sm" title="Permanently blocks future credit purchases. Existing debt records remain unchanged." data-bid-st="REVOKED" data-bid-id="${b.id}">Revoke</button>
                             </div>`
                      }
                    </td>
                  </tr>`).join('')
                : `<tr><td colspan="7" class="empty-state">No Credit IDs issued yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  document.getElementById('btn-auto-issue-bids').addEventListener('click', async () => {
    try {
      const out = await api.autoEvaluateBorrowIds({});
      showToast(`Auto-issued ${out.data.issued_count} new Credit ID(s)`, 'success', 5000);
      refreshNotificationBadge();
      renderBorrowIds(state);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  bindLiveSearch('bid-search', (q) => renderBorrowIds({ ...state, page: 1, search: q }));
  document.getElementById('bid-status').addEventListener('change', (e) => renderBorrowIds({ ...state, page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderBorrowIds({ ...state, page: Number(b.dataset.page) })));

  document.getElementById('btn-issue-bid').addEventListener('click', () => {
    openModal({
      title: 'Issue Customer Credit ID',
      bodyHtml: `<form id="bid-form">
        <div class="form-group">
          <label class="form-label">Eligible Customer *</label>
          <select name="customer_id" class="form-control" required>
            <option value="">Select customer...</option>
            ${customers.map((c) => `<option value="${c.id}">${escapeHtml(c.full_name)} ${c.phone ? `(${escapeHtml(c.phone)})` : ''}</option>`).join('')}
          </select>
        </div>
        <div class="form-group"><label class="form-label">Credit Limit (ETB)</label><input name="credit_limit" type="number" step="0.01" min="0" class="form-control" value="5000" /></div>
        <div class="form-group"><label class="form-label">Notes</label><textarea name="notes" class="form-control" rows="2" placeholder="Credit terms or notes..."></textarea></div>
      </form>`,
      footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="do-issue-bid">Issue Credit ID</button>`,
      onMount(overlay, close) {
        overlay.querySelector('#do-issue-bid').addEventListener('click', async () => {
          const fd = new FormData(overlay.querySelector('#bid-form'));
          try {
            const out = await api.issueBorrowId({
              customer_id: Number(fd.get('customer_id')),
              credit_limit: Number(fd.get('credit_limit') || 5000),
              notes: fd.get('notes') || null,
            });
            showToast(`Issued Credit ID: ${out.data.borrow_id}`, 'success', 6000);
            close();
            renderBorrowIds(state);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  viewEl.querySelectorAll('[data-bid-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.bidId);
      const status = btn.dataset.bidSt;
      if (status === 'REVOKED') {
        openModal({
          title: 'Revoke Credit ID?',
          bodyHtml: `
            <p class="mb-2">Revoking this Credit ID <strong>permanently blocks future credit purchases</strong> for this customer.</p>
            <div class="status-banner warning text-sm">Existing debt records and repayment history remain completely unchanged.</div>`,
          footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-danger" id="confirm-revoke-bid">Yes, Revoke Credit ID</button>`,
          onMount(overlay, close) {
            overlay.querySelector('#confirm-revoke-bid').addEventListener('click', async () => {
              try {
                await api.updateBorrowIdStatus(id, { status: 'REVOKED' });
                showToast('Credit ID revoked. Existing debt records remain unchanged.');
                close();
                renderBorrowIds(state);
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          },
        });
        return;
      }
      try {
        await api.updateBorrowIdStatus(id, { status });
        showToast(`Credit ID marked ${status}`);
        renderBorrowIds(state);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// ------------------------------------------------------------------
// 14. SUBMITTED DAILY CLOSING REPORTS
// ------------------------------------------------------------------
async function renderDailyClosings(state = { page: 1, role: '' }) {
  const res = await api.listDailyClosings({ page: state.page, limit: 20, role: state.role });
  const rows = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <h2 class="card-title">Submitted Daily Closing Reports</h2>
        <select id="cls-role" class="form-control" style="width:180px">
          <option value="">All Roles</option>
          <option value="CASHIER" ${state.role === 'CASHIER' ? 'selected' : ''}>Cashier</option>
          <option value="SUPPLIER_MANAGER" ${state.role === 'SUPPLIER_MANAGER' ? 'selected' : ''}>Stock Manager</option>
        </select>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Code</th><th>Date</th><th>Submitted By</th><th>Role</th><th>Submitted At</th><th>Status</th><th class="text-right">Report</th></tr></thead>
          <tbody>
            ${
              rows.length
                ? rows.map((r) => `<tr>
                    <td class="mono font-semibold">${escapeHtml(r.closing_code)}</td>
                    <td class="mono">${formatDate(r.closing_date)}</td>
                    <td class="font-semibold">${escapeHtml(r.user_name)}</td>
                    <td><span class="badge badge-info">${escapeHtml(roleLabel(r.role))}</span></td>
                    <td class="mono text-sm">${formatDateTime(r.submitted_at)}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td class="text-right">
                      <button type="button" class="btn btn-secondary btn-sm" data-view-cls="${r.id}">View</button>
                      <button type="button" class="btn btn-primary btn-sm" data-dl-cls="${r.id}" data-fn="${escapeHtml(r.report_filename)}">Download CSV</button>
                    </td>
                  </tr>`).join('')
                : `<tr><td colspan="7" class="empty-state">No daily closing reports submitted yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  document.getElementById('cls-role').addEventListener('change', (e) => renderDailyClosings({ page: 1, role: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderDailyClosings({ ...state, page: Number(b.dataset.page) })));
  viewEl.querySelectorAll('[data-view-cls]').forEach((b) => {
    const rec = rows.find((r) => r.id === Number(b.dataset.viewCls));
    b.addEventListener('click', () => {
      const totals = Object.entries(rec.summary?.totals || {})
        .map(([k, v]) => `<tr><td>${escapeHtml(k.replace(/_/g, ' '))}</td><td class="mono text-right font-bold">${escapeHtml(v)}</td></tr>`)
        .join('');
      openModal({
        title: `Closing Report — ${rec.closing_code}`,
        bodyHtml: `<p class="text-sm text-muted mb-3">${escapeHtml(rec.user_name)} (${escapeHtml(rec.role)}) &bull; Date: <strong>${formatDate(rec.closing_date)}</strong></p><table class="data-table"><tbody>${totals}</tbody></table>`,
        footerHtml: `<button type="button" class="btn btn-primary" data-modal-close>Close</button>`,
      });
    });
  });
  viewEl.querySelectorAll('[data-dl-cls]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        const resDl = await fetch(api.downloadDailyClosingUrl(Number(b.dataset.dlCls)), {
          headers: { Authorization: `Bearer ${localStorage.getItem('suqflow_token')}` },
        });
        if (!resDl.ok) throw new Error('Download failed');
        const blob = await resDl.blob();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = b.dataset.fn;
        a.click();
        URL.revokeObjectURL(a.href);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// Bootstrap
(async function init() {
  currentUser = await requireRole([ROLES.OWNER]);
  if (!currentUser) return;
  userMetaEl.textContent = `Owner • ${currentUser.full_name} (${currentUser.username})`;
  refreshNotificationBadge();
  refreshPendingRequestsBadge();
  const initialView = initDashboardHistory(OWNER_VALID_VIEWS, 'overview', (v, opts) => navigate(v, opts));
  await navigate(initialView, { fromHistory: true });
})();
