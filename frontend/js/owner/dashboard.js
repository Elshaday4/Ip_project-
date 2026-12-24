import { api } from '../services/api.js';
import { performLogout, requireRole } from '../auth/auth.js';
import { EXPENSE_CATEGORIES, ROLES } from '../config/config.js';
import { initTheme } from '../components/theme.js';
import { openNotificationsModal, refreshNotificationBadge } from '../components/notifications.js';
import {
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
  overview: 'Business Overview',
  users: 'User Management',
  products: 'Products',
  procurements: 'Product Procurement',
  inventory: 'Inventory Monitoring',
  customers: 'Customers',
  'borrow-ids': 'Borrow ID Management',
  sales: 'Sales History',
  debts: 'Debt Management',
  expenses: 'Expenses',
  requests: 'Product Requests',
  closings: 'Daily Closing Reports',
  reports: 'Business Reports',
  audit: 'Audit Logs',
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

async function navigate(view) {
  currentView = view;
  titleEl.textContent = VIEW_TITLES[view] || 'Owner Dashboard';
  setLoading();
  try {
    if (view === 'overview') await renderOverview();
    else if (view === 'users') await renderUsers();
    else if (view === 'products') await renderProducts();
    else if (view === 'procurements') await renderProcurements();
    else if (view === 'inventory') await renderInventory();
    else if (view === 'customers') await renderCustomers();
    else if (view === 'borrow-ids') await renderBorrowIds();
    else if (view === 'sales') await renderSales();
    else if (view === 'debts') await renderDebts();
    else if (view === 'expenses') await renderExpenses();
    else if (view === 'requests') await renderRequests();
    else if (view === 'closings') await renderDailyClosings();
    else if (view === 'reports') await renderReports();
    else if (view === 'audit') await renderAuditLogs();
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
        <span class="kpi-hint">Active Borrow balances</span>
      </div>
    </div>

    <div class="kpi-grid-3 mt-4">
      <div class="kpi-card kpi-card-row">
        <div>
          <span class="kpi-label">Total Expenses</span>
          <div class="kpi-value red mt-1">${formatETB(d.expenses?.total_expenses)}</div>
        </div>
        <span class="kpi-icon red"><span class="material-symbols-outlined">receipt</span></span>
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
            <option value="SUPPLIER_MANAGER" ${state.role === 'SUPPLIER_MANAGER' ? 'selected' : ''}>Supplier Manager</option>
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
                          : `<button type="button" class="btn btn-secondary btn-sm" data-edit-user="${u.id}">Edit</button>
                             ${u.is_active ? `<button type="button" class="btn btn-danger btn-sm" data-deactivate-user="${u.id}">Deactivate</button>` : ''}`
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

  document.getElementById('usr-search').addEventListener('change', (e) => renderUsers({ ...state, page: 1, search: e.target.value.trim() }));
  document.getElementById('usr-role').addEventListener('change', (e) => renderUsers({ ...state, page: 1, role: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderUsers({ ...state, page: Number(b.dataset.page) })));

  document.getElementById('btn-add-user').addEventListener('click', () => openUserModal(null, () => renderUsers(state)));
  viewEl.querySelectorAll('[data-edit-user]').forEach((b) => {
    const user = users.find((u) => u.id === Number(b.dataset.editUser));
    b.addEventListener('click', () => openUserModal(user, () => renderUsers(state)));
  });
  viewEl.querySelectorAll('[data-deactivate-user]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        await api.deactivateUser(Number(b.dataset.deactivateUser));
        showToast('User deactivated');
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
                <label class="form-label">Username *</label>
                <input name="username" class="form-control" required minlength="3" />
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
        if (!isEdit) payload.username = fd.get('username');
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
// 3. PRODUCTS
// ------------------------------------------------------------------
async function renderProducts(state = { page: 1, search: '', category: '', lowStock: false }) {
  const res = await api.listProducts({
    page: state.page,
    limit: 15,
    search: state.search,
    category: state.category,
    low_stock: state.lowStock ? 'true' : '',
  });
  const products = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="prod-search" class="form-control" style="width:220px" placeholder="Search name, SKU, barcode..." value="${escapeHtml(state.search)}" />
          <input id="prod-cat" class="form-control" style="width:160px" placeholder="Category..." value="${escapeHtml(state.category)}" />
          <label class="flex items-center gap-2 text-sm" style="cursor:pointer">
            <input type="checkbox" id="prod-low" ${state.lowStock ? 'checked' : ''} /> Low stock only
          </label>
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-product">
          <span class="material-symbols-outlined">add</span>Add Product
        </button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>SKU</th><th>Name</th><th>Category</th><th class="text-right">Cost</th><th class="text-right">Price</th><th class="text-right">Stock</th><th>Status</th><th class="text-right">Actions</th></tr></thead>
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
                      <td class="text-right mono tabular ${isLow ? 'text-warning font-bold' : ''}">${p.stock_quantity} ${escapeHtml(p.unit)}</td>
                      <td>${p.is_active ? (isLow ? '<span class="badge badge-warning">LOW STOCK</span>' : statusBadge('ACTIVE')) : statusBadge('INACTIVE')}</td>
                      <td class="text-right">
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-prod="${p.id}">Edit</button>
                        ${p.is_active ? `<button type="button" class="btn btn-danger btn-sm" data-del-prod="${p.id}">Deactivate</button>` : ''}
                      </td>
                    </tr>`;
                    })
                    .join('')
                : `<tr><td colspan="8" class="empty-state">No products found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  document.getElementById('prod-search').addEventListener('change', (e) => renderProducts({ ...state, page: 1, search: e.target.value.trim() }));
  document.getElementById('prod-cat').addEventListener('change', (e) => renderProducts({ ...state, page: 1, category: e.target.value.trim() }));
  document.getElementById('prod-low').addEventListener('change', (e) => renderProducts({ ...state, page: 1, lowStock: e.target.checked }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderProducts({ ...state, page: Number(b.dataset.page) })));

  document.getElementById('btn-add-product').addEventListener('click', () => openProductModal(null, () => renderProducts(state)));
  viewEl.querySelectorAll('[data-edit-prod]').forEach((b) => {
    const product = products.find((p) => p.id === Number(b.dataset.editProd));
    b.addEventListener('click', () => openProductModal(product, () => renderProducts(state)));
  });
  viewEl.querySelectorAll('[data-del-prod]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        await api.deactivateProduct(Number(b.dataset.delProd));
        showToast('Product deactivated');
        renderProducts(state);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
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
        <div class="form-row-3">
          <div class="form-group"><label class="form-label">Purchase Cost (ETB) *</label><input name="cost_price" type="number" step="0.01" min="0" class="form-control" required value="${product?.cost_price ?? ''}" /></div>
          <div class="form-group"><label class="form-label">Selling Price (ETB) *</label><input name="selling_price" type="number" step="0.01" min="0" class="form-control" required value="${product?.selling_price ?? ''}" /></div>
          <div class="form-group"><label class="form-label">Reorder Level</label><input name="reorder_level" type="number" step="0.01" min="0" class="form-control" value="${product?.reorder_level ?? 5}" /></div>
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
          reorder_level: Number(fd.get('reorder_level') || 5),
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

  document.getElementById('cust-search').addEventListener('change', (e) => renderCustomers({ page: 1, search: e.target.value.trim() }));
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
                          ? `<button type="button" class="btn btn-secondary btn-sm" data-view-sale="${i.sale_id}">Receipt</button>
                             ${i.sale_status === 'COMPLETED' ? `<button type="button" class="btn btn-danger btn-sm" data-cancel-sale="${i.sale_id}">Cancel</button>` : ''}`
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

  document.getElementById('sale-search').addEventListener('change', (e) => renderSales({ ...state, page: 1, search: e.target.value.trim() }));
  document.getElementById('sale-status').addEventListener('change', (e) => renderSales({ ...state, page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderSales({ ...state, page: Number(b.dataset.page) })));
  viewEl.querySelectorAll('[data-view-sale]').forEach((b) => b.addEventListener('click', () => openSaleDetailsModal(Number(b.dataset.viewSale))));
  viewEl.querySelectorAll('[data-cancel-sale]').forEach((b) => b.addEventListener('click', () => openCancelSaleModal(Number(b.dataset.cancelSale), () => renderSales(state))));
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
        <h2 class="card-title">Customer Debts &amp; Borrow IDs</h2>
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
          <thead><tr><th>Borrow ID</th><th>Customer</th><th class="text-right">Principal</th><th class="text-right">Paid</th><th class="text-right">Outstanding</th><th>Due Date</th><th>Status</th><th class="text-right">Action</th></tr></thead>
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
// 10. BUSINESS REPORTS
// ------------------------------------------------------------------
async function renderReports(state = { startDate: '', endDate: '' }) {
  const [finRes, salesRes] = await Promise.all([
    api.financialReport({ startDate: state.startDate, endDate: state.endDate }),
    api.salesReport({ startDate: state.startDate, endDate: state.endDate, limit: 10 }),
  ]);
  const f = finRes.data;
  const best = salesRes.data.best_selling_products || [];

  viewEl.innerHTML = `
    <div class="card mb-4">
      <div class="toolbar" style="margin-bottom:0">
        <div><h2 class="card-title">Financial Report</h2><p class="card-subtitle">Active sales only &mdash; cancelled sales excluded</p></div>
        <div class="toolbar-filters">
          <input id="rep-start" type="date" class="form-control" value="${escapeHtml(state.startDate)}" />
          <input id="rep-end" type="date" class="form-control" value="${escapeHtml(state.endDate)}" />
          <button type="button" class="btn btn-primary btn-sm" id="btn-apply-rep">Apply</button>
        </div>
      </div>
    </div>

    <div class="kpi-grid-4 mb-4">
      <div class="kpi-card"><span class="kpi-label">Total Sales (Revenue)</span><div class="kpi-value">${formatETB(f.sales.total_sales)}</div><span class="kpi-hint">${f.sales.total_transactions} completed / ${f.sales.cancelled_transactions} cancelled</span></div>
      <div class="kpi-card"><span class="kpi-label">Cash Collected</span><div class="kpi-value green">${formatETB(f.collections.cash_collected)}</div><span class="kpi-hint">Sales + Debt repayments</span></div>
      <div class="kpi-card"><span class="kpi-label">Bank Collected</span><div class="kpi-value green">${formatETB(f.collections.bank_collected)}</div><span class="kpi-hint">Sales + Debt repayments</span></div>
      <div class="kpi-card"><span class="kpi-label">Outstanding Debt</span><div class="kpi-value amber">${formatETB(f.outstanding_debt)}</div></div>
    </div>

    <div class="kpi-grid-4 mb-4">
      <div class="kpi-card"><span class="kpi-label">Cost of Goods Sold</span><div class="kpi-value">${formatETB(f.profitability.cost_of_goods_sold)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Gross Profit</span><div class="kpi-value green">${formatETB(f.profitability.gross_profit)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Total Expenses</span><div class="kpi-value red">${formatETB(f.expenses.total_expenses)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Net Profit</span><div class="kpi-value ${f.profitability.net_profit >= 0 ? 'green' : 'red'}">${formatETB(f.profitability.net_profit)}</div></div>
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
// 12. PRODUCT PROCUREMENT (Owner -> Supplier Manager)
// ------------------------------------------------------------------
async function renderProcurements(state = { page: 1, status: '' }) {
  const [res, prodRes, supRes] = await Promise.all([
    api.listProcurements({ page: state.page, limit: 15, status: state.status }),
    api.listProducts({ limit: 100 }),
    api.listSuppliers({ limit: 100 }),
  ]);
  const rows = res.data || [];
  const products = prodRes.data || [];
  const suppliers = supRes.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <select id="prc-status" class="form-control" style="width:180px">
          <option value="">All Statuses</option>
          <option value="PENDING" ${state.status === 'PENDING' ? 'selected' : ''}>Pending</option>
          <option value="MISMATCH" ${state.status === 'MISMATCH' ? 'selected' : ''}>Mismatch</option>
          <option value="CONFIRMED" ${state.status === 'CONFIRMED' ? 'selected' : ''}>Confirmed</option>
        </select>
        <button type="button" class="btn btn-primary" id="btn-new-prc"><span class="material-symbols-outlined">add</span>New Purchase Request</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Code</th><th>Product</th><th>Supplier</th><th class="text-right">Qty</th><th class="text-right">Total Cost</th><th>Date</th><th>Status</th><th>Mismatch / Notes</th><th class="text-right">Action</th></tr></thead>
          <tbody>
            ${
              rows.length
                ? rows.map((r) => `<tr>
                    <td class="mono font-semibold">${escapeHtml(r.request_code)}</td>
                    <td><strong>${escapeHtml(r.product_name)}</strong>${r.product_sku ? `<div class="mono text-sm text-muted">${escapeHtml(r.product_sku)}</div>` : '<div class="text-sm text-warning">New Product</div>'}</td>
                    <td>${escapeHtml(r.supplier_name || '—')}</td>
                    <td class="text-right mono">${r.quantity} ${escapeHtml(r.unit)}</td>
                    <td class="text-right mono">${formatETB(r.total_acquisition_cost)}</td>
                    <td class="mono text-sm">${formatDate(r.purchase_date)}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td class="text-sm text-error">${escapeHtml(r.mismatch_reason || '—')}</td>
                    <td class="text-right">
                      ${r.status === 'MISMATCH' || r.status === 'PENDING' ? `<button type="button" class="btn btn-secondary btn-sm" data-edit-prc="${r.id}">Edit / Resubmit</button>` : '—'}
                    </td>
                  </tr>`).join('')
                : `<tr><td colspan="9" class="empty-state">No procurement requests yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  document.getElementById('prc-status').addEventListener('change', (e) => renderProcurements({ page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderProcurements({ ...state, page: Number(b.dataset.page) })));

  document.getElementById('btn-new-prc').addEventListener('click', () => openProcurementModal(null, products, suppliers, () => renderProcurements(state)));
  viewEl.querySelectorAll('[data-edit-prc]').forEach((b) => {
    const rec = rows.find((r) => r.id === Number(b.dataset.editPrc));
    b.addEventListener('click', () => openProcurementModal(rec, products, suppliers, () => renderProcurements(state)));
  });
}

function openProcurementModal(existing, products, suppliers, onSaved) {
  const isEdit = Boolean(existing);
  openModal({
    title: isEdit ? `Edit & Resubmit — ${existing.request_code}` : 'New Purchase / Procurement Request',
    size: 'modal-lg',
    bodyHtml: `
      <form id="prc-form">
        ${
          isEdit
            ? ''
            : `<div class="form-group">
                <label class="form-label">Select Existing Product (leave blank to procure a new product)</label>
                <select name="product_id" id="prc-product-select" class="form-control">
                  <option value="">— Brand New Product —</option>
                  ${products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${escapeHtml(p.sku)})</option>`).join('')}
                </select>
              </div>`
        }
        <div class="form-row">
          <div class="form-group"><label class="form-label">Product Name *</label><input name="product_name" class="form-control" required value="${escapeHtml(existing?.product_name || '')}" /></div>
          <div class="form-group"><label class="form-label">Supplier</label><select name="supplier_id" class="form-control"><option value="">Optional...</option>${suppliers.map((s) => `<option value="${s.id}" ${existing?.supplier_id === s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label class="form-label">Category</label><input name="category" class="form-control" value="${escapeHtml(existing?.category || 'General')}" /></div>
          <div class="form-group"><label class="form-label">Unit</label><input name="unit" class="form-control" value="${escapeHtml(existing?.unit || 'pcs')}" /></div>
          <div class="form-group"><label class="form-label">Selling Price (new product)</label><input name="selling_price" type="number" step="0.01" min="0" class="form-control" value="${existing?.selling_price ?? 0}" /></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label class="form-label">Quantity *</label><input name="quantity" type="number" step="0.01" min="0.01" class="form-control" required value="${existing?.quantity ?? ''}" /></div>
          <div class="form-group"><label class="form-label">Unit Purchase Cost *</label><input name="purchase_cost" type="number" step="0.01" min="0" class="form-control" required value="${existing?.purchase_cost ?? ''}" /></div>
          <div class="form-group"><label class="form-label">Purchase Date</label><input name="purchase_date" type="date" class="form-control" value="${escapeHtml(existing?.purchase_date ? formatDate(existing.purchase_date) : new Date().toISOString().slice(0, 10))}" /></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label class="form-label">Transport Cost</label><input name="transport_expense" type="number" step="0.01" min="0" class="form-control" value="${existing?.transport_expense ?? 0}" /></div>
          <div class="form-group"><label class="form-label">Loading Cost</label><input name="loading_expense" type="number" step="0.01" min="0" class="form-control" value="${existing?.loading_expense ?? 0}" /></div>
          <div class="form-group"><label class="form-label">Other Cost</label><input name="other_expense" type="number" step="0.01" min="0" class="form-control" value="${existing?.other_expense ?? 0}" /></div>
        </div>
      </form>
    `,
    footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="save-prc-btn">${isEdit ? 'Resubmit Request' : 'Send to Supplier Manager'}</button>`,
    onMount(overlay, close) {
      const sel = overlay.querySelector('#prc-product-select');
      const form = overlay.querySelector('#prc-form');
      sel?.addEventListener('change', () => {
        const p = products.find((x) => x.id === Number(sel.value));
        if (p) {
          form.product_name.value = p.name;
          form.category.value = p.category;
          form.unit.value = p.unit;
          form.selling_price.value = p.selling_price;
          form.purchase_cost.value = p.cost_price;
        }
      });

      overlay.querySelector('#save-prc-btn').addEventListener('click', async () => {
        const fd = new FormData(form);
        const payload = {
          product_name: fd.get('product_name'),
          supplier_id: fd.get('supplier_id') ? Number(fd.get('supplier_id')) : null,
          category: fd.get('category'),
          unit: fd.get('unit'),
          selling_price: Number(fd.get('selling_price') || 0),
          quantity: Number(fd.get('quantity')),
          purchase_cost: Number(fd.get('purchase_cost')),
          purchase_date: fd.get('purchase_date'),
          transport_expense: Number(fd.get('transport_expense') || 0),
          loading_expense: Number(fd.get('loading_expense') || 0),
          other_expense: Number(fd.get('other_expense') || 0),
        };
        if (!isEdit && fd.get('product_id')) payload.product_id = Number(fd.get('product_id'));
        try {
          if (isEdit) await api.updateProcurement(existing.id, payload);
          else await api.createProcurement(payload);
          showToast(isEdit ? 'Procurement resubmitted' : 'Procurement sent to Supplier Manager');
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
// 13. OWNER-ISSUED BORROW IDs
// ------------------------------------------------------------------
async function renderBorrowIds(state = { page: 1, search: '', status: '' }) {
  const [res, custRes] = await Promise.all([
    api.listBorrowIds({ page: state.page, limit: 15, search: state.search, status: state.status }),
    api.listCustomers({ limit: 100 }),
  ]);
  const rows = res.data || [];
  const customers = custRes.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="bid-search" class="form-control" style="width:220px" placeholder="Search Borrow ID or customer..." value="${escapeHtml(state.search)}" />
          <select id="bid-status" class="form-control" style="width:160px">
            <option value="">All Statuses</option>
            <option value="ACTIVE" ${state.status === 'ACTIVE' ? 'selected' : ''}>Active</option>
            <option value="INACTIVE" ${state.status === 'INACTIVE' ? 'selected' : ''}>Inactive</option>
            <option value="REVOKED" ${state.status === 'REVOKED' ? 'selected' : ''}>Revoked</option>
          </select>
        </div>
        <button type="button" class="btn btn-primary" id="btn-issue-bid"><span class="material-symbols-outlined">badge</span>Issue Borrow ID</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Borrow ID</th><th>Customer</th><th>Phone</th><th class="text-right">Outstanding Debt</th><th>Issued At</th><th>Status</th><th class="text-right">Actions</th></tr></thead>
          <tbody>
            ${
              rows.length
                ? rows.map((b) => `<tr>
                    <td class="mono font-bold">${escapeHtml(b.borrow_id)}</td>
                    <td class="font-semibold">${escapeHtml(b.customer_name)}</td>
                    <td class="mono text-sm">${escapeHtml(b.customer_phone || '—')}</td>
                    <td class="text-right mono text-warning">${formatETB(b.outstanding_debt)}</td>
                    <td class="mono text-sm">${formatDate(b.issued_at)}</td>
                    <td>${statusBadge(b.status)}</td>
                    <td class="text-right">
                      ${b.status !== 'ACTIVE' ? `<button type="button" class="btn btn-primary btn-sm" data-bid-st="ACTIVE" data-bid-id="${b.id}">Activate</button>` : ''}
                      ${b.status === 'ACTIVE' ? `<button type="button" class="btn btn-secondary btn-sm" data-bid-st="INACTIVE" data-bid-id="${b.id}">Deactivate</button>` : ''}
                      ${b.status !== 'REVOKED' ? `<button type="button" class="btn btn-danger btn-sm" data-bid-st="REVOKED" data-bid-id="${b.id}">Revoke</button>` : ''}
                    </td>
                  </tr>`).join('')
                : `<tr><td colspan="7" class="empty-state">No Borrow IDs issued yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  document.getElementById('bid-search').addEventListener('change', (e) => renderBorrowIds({ ...state, page: 1, search: e.target.value.trim() }));
  document.getElementById('bid-status').addEventListener('change', (e) => renderBorrowIds({ ...state, page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderBorrowIds({ ...state, page: Number(b.dataset.page) })));

  document.getElementById('btn-issue-bid').addEventListener('click', () => {
    openModal({
      title: 'Issue Customer Borrow ID',
      bodyHtml: `<form id="bid-form">
        <div class="form-group">
          <label class="form-label">Eligible Customer *</label>
          <select name="customer_id" class="form-control" required>
            <option value="">Select customer...</option>
            ${customers.map((c) => `<option value="${c.id}">${escapeHtml(c.full_name)} ${c.phone ? `(${escapeHtml(c.phone)})` : ''}</option>`).join('')}
          </select>
        </div>
        <div class="form-group"><label class="form-label">Notes</label><textarea name="notes" class="form-control" rows="2" placeholder="Credit terms or notes..."></textarea></div>
      </form>`,
      footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="do-issue-bid">Issue Borrow ID</button>`,
      onMount(overlay, close) {
        overlay.querySelector('#do-issue-bid').addEventListener('click', async () => {
          const fd = new FormData(overlay.querySelector('#bid-form'));
          try {
            const out = await api.issueBorrowId({ customer_id: Number(fd.get('customer_id')), notes: fd.get('notes') || null });
            showToast(`Issued Borrow ID: ${out.data.borrow_id}`, 'success', 6000);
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
      try {
        await api.updateBorrowIdStatus(Number(btn.dataset.bidId), { status: btn.dataset.bidSt });
        showToast(`Borrow ID marked ${btn.dataset.bidSt}`);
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
          <option value="SUPPLIER_MANAGER" ${state.role === 'SUPPLIER_MANAGER' ? 'selected' : ''}>Supplier Manager</option>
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
                    <td><span class="badge badge-info">${escapeHtml(r.role)}</span></td>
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
  await navigate(currentView);
})();
