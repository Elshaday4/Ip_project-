import { api } from '../services/api.js';
import { initDashboardHistory, performLogout, pushDashboardView, requireRole } from '../auth/auth.js';
import { ROLES, roleLabel } from '../config/config.js';
import { initTheme } from '../components/theme.js';
import { openNotificationsModal, refreshNotificationBadge } from '../components/notifications.js';
import {
  escapeHtml,
  formatDate,
  formatETB,
  openModal,
  renderPaginationHtml,
  showToast,
  statusBadge,
} from '../components/ui.js';

initTheme();

const VALID_VIEWS = ['overview', 'procurements', 'deliveries', 'product-out', 'all-stocks', 'movements', 'alerts', 'closing'];
const VIEW_TITLES = {
  overview: 'Stock Manager Home',
  procurements: 'Buy Requests',
  deliveries: 'Sold Orders',
  'product-out': 'Stock Out',
  'all-stocks': 'All Stocks',
  movements: 'Stock History',
  alerts: 'Low Stock',
  closing: 'Daily Report',
};

let currentUser = null;
const viewEl = document.getElementById('manager-view');
const titleEl = document.getElementById('page-title');
const metaEl = document.getElementById('manager-meta');
const alertPillEl = document.getElementById('alert-summary-pill');
const sidebarEl = document.getElementById('sidebar');
const backdropEl = document.getElementById('sidebar-backdrop');

document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
  sidebarEl?.classList.add('open');
  backdropEl?.classList.add('open');
});
backdropEl?.addEventListener('click', () => {
  sidebarEl?.classList.remove('open');
  backdropEl?.classList.remove('open');
});

document.getElementById('logout-btn')?.addEventListener('click', performLogout);
document.getElementById('notif-btn')?.addEventListener('click', () => openNotificationsModal());

function setActiveNav(view) {
  document.querySelectorAll('#manager-nav .nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === view);
  });
  if (titleEl) titleEl.textContent = VIEW_TITLES[view] || 'Stock Manager';
}

document.querySelectorAll('#manager-nav .nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    if (!view) return;
    sidebarEl?.classList.remove('open');
    backdropEl?.classList.remove('open');
    navigate(view);
  });
});

async function navigate(view, { fromHistory = false } = {}) {
  const safeView = VALID_VIEWS.includes(view) ? view : 'overview';
  setActiveNav(safeView);
  if (!fromHistory) pushDashboardView(safeView);
  viewEl.innerHTML = `<div class="empty-state"><p>Loading...</p></div>`;
  try {
    if (safeView === 'overview') await renderOverview();
    else if (safeView === 'procurements') await renderProcurements();
    else if (safeView === 'deliveries') await renderDeliveries();
    else if (safeView === 'product-out') await renderProductOut();
    else if (safeView === 'all-stocks') await renderAllStocks();
    else if (safeView === 'movements') await renderMovements();
    else if (safeView === 'alerts') await renderAlerts();
    else if (safeView === 'closing') await renderClosing();
  } catch (err) {
    viewEl.innerHTML = `<div class="status-banner error">${escapeHtml(err.message)}</div>`;
  }
}

// 1. OVERVIEW
async function renderOverview() {
  const [invRes, movRes] = await Promise.all([
    api.inventoryReport(),
    api.listMovements({ limit: 10 }),
  ]);
  const v = invRes.data.valuation;
  const movements = movRes.data || [];

  alertPillEl.textContent = `${v.low_stock_count} Low Stock • ${v.out_of_stock_count} Out`;
  alertPillEl.classList.toggle('hidden', v.low_stock_count === 0 && v.out_of_stock_count === 0);

  viewEl.innerHTML = `
    <div class="kpi-grid-3 mb-4">
      <div class="kpi-card kpi-card-row">
        <div><span class="kpi-label">Total Products</span><div class="kpi-value mt-1">${v.total_products} SKUs</div></div>
        <span class="kpi-icon"><span class="material-symbols-outlined">inventory_2</span></span>
      </div>
      <div class="kpi-card kpi-card-row">
        <div><span class="kpi-label">Low-Stock Products</span><div class="kpi-value amber mt-1">${v.low_stock_count} Items</div></div>
        <span class="kpi-icon amber"><span class="material-symbols-outlined">warning</span></span>
      </div>
      <div class="kpi-card kpi-card-row">
        <div><span class="kpi-label">Out of Stock</span><div class="kpi-value red mt-1">${v.out_of_stock_count} Items</div></div>
        <span class="kpi-icon red"><span class="material-symbols-outlined">error</span></span>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2 class="card-title">Recent Stock History</h2></div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Type</th><th>Product</th><th>Reason / Supplier</th><th class="text-right">Quantity</th></tr></thead>
          <tbody>
            ${
              movements.length
                ? movements
                    .map((m) => {
                      const isIn = m.movement_type === 'PRODUCT_IN' || m.movement_type === 'SALE_CANCELLATION';
                      return `<tr>
                        <td class="mono text-sm">${formatDate(m.movement_date)}</td>
                        <td>${statusBadge(m.movement_type)}</td>
                        <td class="font-semibold">${escapeHtml(m.product_name)}${m.variant_label ? ` <span class="badge badge-neutral" style="margin-left:4px">${escapeHtml(m.variant_label)}</span>` : ''}</td>
                        <td class="text-sm text-muted">${escapeHtml(m.supplier_name || m.reason || '—')}</td>
                        <td class="text-right mono font-bold ${isIn ? 'text-success' : 'text-error'}">${isIn ? '+' : '-'}${m.quantity}</td>
                      </tr>`;
                    })
                    .join('')
                : `<tr><td colspan="5" class="empty-state">No stock movements recorded yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// 2. PRODUCT IN (Restock by Package Variant with Supplier & Acquisition Expenses)
async function renderProductIn() {
  const [varRes, prodRes, supRes] = await Promise.all([
    api.listVariants({ is_active: 'true', limit: 500 }).catch(() => ({ data: [] })),
    api.listProducts({ is_active: 'true', limit: 100 }),
    api.listSuppliers({ is_active: 'true', limit: 100 }),
  ]);
  const variants = varRes.data || [];
  const products = prodRes.data || [];
  const suppliers = supRes.data || [];

  viewEl.innerHTML = `
    <div class="card" style="max-width:760px">
      <div class="card-header">
        <div>
          <h2 class="card-title">Record Product IN (Restock by Package Variant)</h2>
          <p class="card-subtitle">Select the exact package variant — only that variant&apos;s stock will increase.</p>
        </div>
      </div>
      <form id="pin-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Product / Package Variant *</label>
            <select name="item_key" class="form-control" required>
              <option value="">Select package variant...</option>
              ${
                variants.length
                  ? variants.map((v) => `<option value="v:${v.id}" data-pid="${v.product_id}" data-vid="${v.id}" data-cost="${v.purchase_price}">${escapeHtml(v.product_name)} — ${escapeHtml(v.package_label)} (Stock: ${v.stock_quantity} ${escapeHtml(v.package_type)})</option>`).join('')
                  : products.map((p) => `<option value="p:${p.id}" data-pid="${p.id}" data-cost="${p.cost_price}">${escapeHtml(p.name)} (Stock: ${p.stock_quantity} ${escapeHtml(p.unit)})</option>`).join('')
              }
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Supplier</label>
            <select name="supplier_id" class="form-control">
              <option value="">Select supplier (optional)...</option>
              ${suppliers.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label class="form-label">Quantity Received *</label><input name="quantity" type="number" step="0.01" min="0.01" class="form-control" required /></div>
          <div class="form-group"><label class="form-label">Unit Purchase Cost (ETB) *</label><input name="purchase_cost" type="number" step="0.01" min="0" class="form-control" required /></div>
          <div class="form-group"><label class="form-label">Date</label><input name="movement_date" type="date" class="form-control" value="${new Date().toISOString().slice(0, 10)}" /></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label class="form-label">Transport Expense</label><input name="transport_expense" type="number" step="0.01" min="0" class="form-control" value="0" /></div>
          <div class="form-group"><label class="form-label">Loading Expense</label><input name="loading_expense" type="number" step="0.01" min="0" class="form-control" value="0" /></div>
          <div class="form-group"><label class="form-label">Other Expenses</label><input name="other_expense" type="number" step="0.01" min="0" class="form-control" value="0" /></div>
        </div>
        <div class="form-group"><label class="form-label">Notes / Reason</label><input name="reason" class="form-control" placeholder="e.g. Weekly wholesale delivery" /></div>

        <div class="flex justify-between items-center mt-4" style="padding:12px;border-radius:8px;background:var(--bg);border:1px solid var(--border)">
          <span class="font-semibold">Total Acquisition Cost:</span>
          <strong id="pin-total-cost" class="mono" style="font-size:18px;color:var(--success)">ETB 0.00</strong>
        </div>

        <div class="mt-4">
          <button type="submit" class="btn btn-primary" id="pin-submit">Save Product IN &amp; Update Stock</button>
        </div>
      </form>
    </div>
  `;

  const form = document.getElementById('pin-form');
  const calc = () => {
    const q = Number(form.quantity.value || 0);
    const c = Number(form.purchase_cost.value || 0);
    const t = Number(form.transport_expense.value || 0);
    const l = Number(form.loading_expense.value || 0);
    const o = Number(form.other_expense.value || 0);
    document.getElementById('pin-total-cost').textContent = formatETB(q * c + t + l + o);
  };
  form.addEventListener('input', calc);

  form.item_key.addEventListener('change', (e) => {
    const opt = e.target.selectedOptions[0];
    if (opt?.dataset.cost && !form.purchase_cost.value) {
      form.purchase_cost.value = opt.dataset.cost;
      calc();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('pin-submit');
    btn.disabled = true;
    try {
      const fd = new FormData(form);
      const selOpt = form.item_key.selectedOptions[0];
      const product_id = Number(selOpt?.dataset.pid || 0);
      const variant_id = selOpt?.dataset.vid ? Number(selOpt.dataset.vid) : null;
      await api.productIn({
        product_id,
        ...(variant_id ? { variant_id } : {}),
        supplier_id: fd.get('supplier_id') ? Number(fd.get('supplier_id')) : null,
        quantity: Number(fd.get('quantity')),
        purchase_cost: Number(fd.get('purchase_cost')),
        transport_expense: Number(fd.get('transport_expense') || 0),
        loading_expense: Number(fd.get('loading_expense') || 0),
        other_expense: Number(fd.get('other_expense') || 0),
        movement_date: fd.get('movement_date') || undefined,
        reason: fd.get('reason') || null,
      });
      showToast('Product IN recorded and variant stock increased');
      refreshNotificationBadge();
      renderProductIn();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

// 3. PRODUCT OUT (Damage / Expiry / Removal by Package Variant)
async function renderProductOut() {
  const [varRes, prodRes] = await Promise.all([
    api.listVariants({ is_active: 'true', limit: 500 }).catch(() => ({ data: [] })),
    api.listProducts({ is_active: 'true', limit: 100 }),
  ]);
  const variants = varRes.data || [];
  const products = prodRes.data || [];

  viewEl.innerHTML = `
    <div class="card" style="max-width:720px">
      <div class="card-header">
        <div>
          <h2 class="card-title">Stock Out (Damaged / Expired)</h2>
          <p class="card-subtitle">Select the exact package variant — only that variant&apos;s stock will decrease.</p>
        </div>
      </div>
      <form id="pout-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Product / Package Variant *</label>
            <select name="item_key" class="form-control" required>
              <option value="">Select package variant...</option>
              ${
                variants.length
                  ? variants.map((v) => `<option value="v:${v.id}" data-pid="${v.product_id}" data-vid="${v.id}">${escapeHtml(v.product_name)} — ${escapeHtml(v.package_label)} (Stock: ${v.stock_quantity} ${escapeHtml(v.package_type)})</option>`).join('')
                  : products.map((p) => `<option value="p:${p.id}" data-pid="${p.id}">${escapeHtml(p.name)} (Stock: ${p.stock_quantity} ${escapeHtml(p.unit)})</option>`).join('')
              }
            </select>
          </div>
          <div class="form-group"><label class="form-label">Quantity Removed *</label><input name="quantity" type="number" step="0.01" min="0.01" class="form-control" required /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Reason *</label><input name="reason" class="form-control" required placeholder="e.g. Expired, Damaged packaging" /></div>
          <div class="form-group"><label class="form-label">Date</label><input name="movement_date" type="date" class="form-control" value="${new Date().toISOString().slice(0, 10)}" /></div>
        </div>
        <div class="form-group"><label class="form-label">Damage or Expiry Details</label><textarea name="damage_or_expiry_details" class="form-control" rows="2"></textarea></div>
        <button type="submit" class="btn btn-danger" id="pout-submit">Save Stock Out</button>
      </form>
    </div>
  `;

  document.getElementById('pout-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('pout-submit');
    btn.disabled = true;
    try {
      const form = e.target;
      const fd = new FormData(form);
      const selOpt = form.item_key.selectedOptions[0];
      const product_id = Number(selOpt?.dataset.pid || 0);
      const variant_id = selOpt?.dataset.vid ? Number(selOpt.dataset.vid) : null;
      await api.productOut({
        product_id,
        ...(variant_id ? { variant_id } : {}),
        quantity: Number(fd.get('quantity')),
        reason: fd.get('reason'),
        damage_or_expiry_details: fd.get('damage_or_expiry_details') || null,
        movement_date: fd.get('movement_date') || undefined,
      });
      showToast('Product OUT recorded and variant stock deducted');
      renderProductOut();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

// 4. SUPPLIERS
async function renderSuppliers(state = { page: 1, search: '' }) {
  const res = await api.listSuppliers({ page: state.page, limit: 15, search: state.search });
  const suppliers = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input id="sup-search" class="form-control" style="width:260px" placeholder="Search suppliers..." value="${escapeHtml(state.search)}" />
        <button type="button" class="btn btn-primary" id="btn-add-sup">+ Add Supplier</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Supplier Name</th><th>Contact Person</th><th>Phone</th><th>Address</th><th class="text-right">Action</th></tr></thead>
          <tbody>
            ${
              suppliers.length
                ? suppliers.map((s) => `<tr>
                    <td class="font-semibold">${escapeHtml(s.name)}</td>
                    <td>${escapeHtml(s.contact_person || '—')}</td>
                    <td class="mono">${escapeHtml(s.phone || '—')}</td>
                    <td class="text-sm text-muted">${escapeHtml(s.address || '—')}</td>
                    <td class="text-right"><button type="button" class="btn btn-secondary btn-sm" data-edit-sup="${s.id}">Edit</button></td>
                  </tr>`).join('')
                : `<tr><td colspan="5" class="empty-state">No suppliers found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  document.getElementById('sup-search').addEventListener('change', (e) => renderSuppliers({ page: 1, search: e.target.value.trim() }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderSuppliers({ ...state, page: Number(b.dataset.page) })));
  document.getElementById('btn-add-sup').addEventListener('click', () => openSupplierModal(null, () => renderSuppliers(state)));
  viewEl.querySelectorAll('[data-edit-sup]').forEach((b) => {
    const sup = suppliers.find((s) => s.id === Number(b.dataset.editSup));
    b.addEventListener('click', () => openSupplierModal(sup, () => renderSuppliers(state)));
  });
}

function openSupplierModal(supplier, onSaved) {
  const isEdit = Boolean(supplier);
  openModal({
    title: isEdit ? `Edit Supplier — ${supplier.name}` : 'Add Supplier',
    bodyHtml: `<form id="sup-form">
      <div class="form-group"><label class="form-label">Supplier Name *</label><input name="name" class="form-control" required value="${escapeHtml(supplier?.name || '')}" /></div>
      <div class="form-row">
        <div class="form-group"><label class="form-label">Contact Person</label><input name="contact_person" class="form-control" value="${escapeHtml(supplier?.contact_person || '')}" /></div>
        <div class="form-group"><label class="form-label">Phone</label><input name="phone" class="form-control" value="${escapeHtml(supplier?.phone || '')}" /></div>
      </div>
      <div class="form-group"><label class="form-label">Email</label><input name="email" type="email" class="form-control" value="${escapeHtml(supplier?.email || '')}" /></div>
      <div class="form-group"><label class="form-label">Address</label><input name="address" class="form-control" value="${escapeHtml(supplier?.address || '')}" /></div>
    </form>`,
    footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="save-sup">${isEdit ? 'Save' : 'Create'}</button>`,
    onMount(overlay, close) {
      overlay.querySelector('#save-sup').addEventListener('click', async () => {
        const fd = new FormData(overlay.querySelector('#sup-form'));
        const payload = {
          name: fd.get('name'),
          contact_person: fd.get('contact_person') || null,
          phone: fd.get('phone') || null,
          email: fd.get('email') || null,
          address: fd.get('address') || null,
        };
        try {
          if (isEdit) await api.updateSupplier(supplier.id, payload);
          else await api.createSupplier(payload);
          showToast(isEdit ? 'Supplier updated' : 'Supplier created');
          close();
          onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

// 5. STOCK MOVEMENTS
async function renderMovements(state = { page: 1, movementType: '' }) {
  const res = await api.listMovements({ page: state.page, limit: 20, movement_type: state.movementType });
  const movements = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <h2 class="card-title">Stock History</h2>
        <select id="mv-type" class="form-control" style="width:200px">
          <option value="">All Types</option>
          <option value="PRODUCT_IN" ${state.movementType === 'PRODUCT_IN' ? 'selected' : ''}>Product IN</option>
          <option value="PRODUCT_OUT" ${state.movementType === 'PRODUCT_OUT' ? 'selected' : ''}>Product OUT</option>
          <option value="SALE" ${state.movementType === 'SALE' ? 'selected' : ''}>Sale</option>
          <option value="SALE_CANCELLATION" ${state.movementType === 'SALE_CANCELLATION' ? 'selected' : ''}>Sale Cancellation</option>
        </select>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Type</th><th>Product</th><th class="text-right">Qty</th><th>Before &rarr; After</th><th class="text-right">Total Cost</th><th>Reason / Supplier</th></tr></thead>
          <tbody>
            ${
              movements.length
                ? movements.map((m) => `<tr>
                    <td class="mono text-sm">${formatDate(m.movement_date)}</td>
                    <td>${statusBadge(m.movement_type)}</td>
                    <td class="font-semibold">${escapeHtml(m.product_name)}${m.variant_label ? ` <span class="badge badge-neutral" style="margin-left:4px">${escapeHtml(m.variant_label)}</span>` : ''}</td>
                    <td class="text-right mono">${m.quantity}</td>
                    <td class="mono text-sm">${m.quantity_before} &rarr; ${m.quantity_after}</td>
                    <td class="text-right mono">${Number(m.total_acquisition_cost) > 0 ? formatETB(m.total_acquisition_cost) : '—'}</td>
                    <td class="text-sm text-muted">${escapeHtml(m.supplier_name || m.reason || '—')}</td>
                  </tr>`).join('')
                : `<tr><td colspan="7" class="empty-state">No movements found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  document.getElementById('mv-type').addEventListener('change', (e) => renderMovements({ page: 1, movementType: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderMovements({ ...state, page: Number(b.dataset.page) })));
}

// 6. PRODUCT REQUESTS
async function renderRequests() {
  const res = await api.listProductRequests({ limit: 30 });
  const items = res.data || [];
  viewEl.innerHTML = `
    <div class="card">
      <div class="card-header"><h2 class="card-title">Cashier Product Requests</h2></div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Product</th><th>Qty</th><th>Requested By</th><th>Status</th><th class="text-right">Action</th></tr></thead>
          <tbody>
            ${
              items.length
                ? items.map((r) => `<tr>
                    <td class="mono text-sm">${formatDate(r.created_at)}</td>
                    <td class="font-semibold">${escapeHtml(r.product_name)}</td>
                    <td class="mono">${r.requested_quantity} ${escapeHtml(r.unit)}</td>
                    <td>${escapeHtml(r.requested_by_name)}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td class="text-right">
                      ${
                        r.status === 'PENDING'
                          ? `<button type="button" class="btn btn-primary btn-sm" data-id="${r.id}" data-st="FULFILLED">Fulfill</button>
                             <button type="button" class="btn btn-danger btn-sm" data-id="${r.id}" data-st="REJECTED">Reject</button>`
                          : '—'
                      }
                    </td>
                  </tr>`).join('')
                : `<tr><td colspan="6" class="empty-state">No product requests yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  viewEl.querySelectorAll('[data-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api.updateProductRequestStatus(Number(btn.dataset.id), { status: btn.dataset.st });
        showToast(`Request marked ${btn.dataset.st}`);
        renderRequests();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// 7a. ALL STOCKS PAGE (Package-Size-Based Inventory Variants)
async function renderAllStocks(state = { search: '', category: '', packageSize: '', status: '', sortBy: 'product_name', sortOrder: 'ASC' }) {
  const [varRes, catRes] = await Promise.all([
    api.listVariants({
      limit: 500,
      search: state.search,
      category: state.category,
      package_size: state.packageSize,
      sortBy: state.sortBy,
      sortOrder: state.sortOrder,
    }),
    api.listCategories(),
  ]);
  let rows = varRes.data || [];
  const categories = catRes.data || [];

  if (state.status === 'LOW') rows = rows.filter((v) => v.is_low_stock);
  else if (state.status === 'OUT') rows = rows.filter((v) => v.is_out_of_stock);
  else if (state.status === 'NORMAL') rows = rows.filter((v) => v.is_active && !v.is_low_stock && !v.is_out_of_stock);
  else if (state.status === 'INACTIVE') rows = rows.filter((v) => !v.is_active);

  const totalStockValue = rows.reduce((sum, v) => sum + Number(v.stock_value || 0), 0);

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="as-search" class="form-control" style="width:210px" placeholder="Search product, variant, barcode..." value="${escapeHtml(state.search)}" />
          <select id="as-cat" class="form-control" style="width:155px">
            <option value="">All Categories</option>
            ${categories.map((c) => `<option value="${escapeHtml(c.name)}" ${state.category === c.name ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
          </select>
          <input id="as-pkg" class="form-control" style="width:140px" placeholder="Package size..." value="${escapeHtml(state.packageSize)}" />
          <select id="as-status" class="form-control" style="width:150px">
            <option value="">All Statuses</option>
            <option value="NORMAL" ${state.status === 'NORMAL' ? 'selected' : ''}>Normal</option>
            <option value="LOW" ${state.status === 'LOW' ? 'selected' : ''}>Low Stock (&ge;75% sold)</option>
            <option value="OUT" ${state.status === 'OUT' ? 'selected' : ''}>Out of Stock</option>
            <option value="INACTIVE" ${state.status === 'INACTIVE' ? 'selected' : ''}>Inactive</option>
          </select>
          <select id="as-sort" class="form-control" style="width:175px">
            <option value="product_name:ASC" ${state.sortBy === 'product_name' ? 'selected' : ''}>Sort: Name A–Z</option>
            <option value="quantity:ASC" ${state.sortBy === 'quantity' && state.sortOrder === 'ASC' ? 'selected' : ''}>Sort: Qty Low–High</option>
            <option value="quantity:DESC" ${state.sortBy === 'quantity' && state.sortOrder === 'DESC' ? 'selected' : ''}>Sort: Qty High–Low</option>
            <option value="stock_value:DESC" ${state.sortBy === 'stock_value' ? 'selected' : ''}>Sort: Value High–Low</option>
            <option value="purchase_price:DESC" ${state.sortBy === 'purchase_price' ? 'selected' : ''}>Sort: Buy Price High–Low</option>
            <option value="selling_price:DESC" ${state.sortBy === 'selling_price' ? 'selected' : ''}>Sort: Sell Price High–Low</option>
          </select>
        </div>
        <div class="flex gap-2 items-center">
          <span class="badge badge-info">${rows.length} Variants</span>
          <span class="badge badge-success mono">Value: ${formatETB(totalStockValue)}</span>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Product</th><th>Package Variant</th><th>Barcode</th><th class="text-right">Quantity</th><th class="text-right">Purchase Price</th><th class="text-right">Selling Price</th><th class="text-right">Stock Value</th><th class="text-right">% Sold</th><th>Status</th></tr></thead>
          <tbody>
            ${
              rows.length
                ? rows.map((v) => `<tr>
                    <td class="font-semibold">${escapeHtml(v.product_name)}<div class="text-sm text-muted">${escapeHtml(v.category || '—')}</div></td>
                    <td><span class="badge badge-neutral">${escapeHtml(v.package_label)}</span></td>
                    <td class="mono text-sm">${escapeHtml(v.barcode || '—')}</td>
                    <td class="text-right mono font-bold ${v.is_out_of_stock ? 'text-error' : v.is_low_stock ? 'text-warning' : ''}">${v.stock_quantity} ${escapeHtml(v.package_type || 'units')}</td>
                    <td class="text-right mono">${formatETB(v.purchase_price)}</td>
                    <td class="text-right mono">${formatETB(v.selling_price)}</td>
                    <td class="text-right mono font-semibold">${formatETB(v.stock_value)}</td>
                    <td class="text-right mono">${Number(v.percentage_sold || 0).toFixed(0)}%</td>
                    <td>${!v.is_active ? statusBadge('INACTIVE') : statusBadge(v.stock_status || 'NORMAL')}</td>
                  </tr>`).join('')
                : `<tr><td colspan="9" class="empty-state">No package variants match your filter.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('as-search').addEventListener('change', (e) => renderAllStocks({ ...state, search: e.target.value.trim() }));
  document.getElementById('as-cat').addEventListener('change', (e) => renderAllStocks({ ...state, category: e.target.value }));
  document.getElementById('as-pkg').addEventListener('change', (e) => renderAllStocks({ ...state, packageSize: e.target.value.trim() }));
  document.getElementById('as-status').addEventListener('change', (e) => renderAllStocks({ ...state, status: e.target.value }));
  document.getElementById('as-sort').addEventListener('change', (e) => {
    const [sortBy, sortOrder] = e.target.value.split(':');
    renderAllStocks({ ...state, sortBy, sortOrder });
  });
}

// 7. INVENTORY & LOW-STOCK ALERTS (75% Sold Rule #17)
async function renderAlerts() {
  const res = await api.lowStockInventory();
  const items = res.data || [];
  viewEl.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Low Stock &amp; Out of Stock Alerts (${items.length})</h2>
          <p class="card-subtitle">Products automatically trigger Low Stock when &ge; 75% of starting/restock quantity is sold.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>SKU</th><th>Product</th><th>Category</th><th class="text-right">Stock</th><th class="text-right">Starting</th><th class="text-right">% Sold</th><th>Status</th></tr></thead>
          <tbody>
            ${
              items.length
                ? items.map((p) => {
                    const out = Number(p.stock_quantity) <= 0;
                    return `<tr>
                      <td class="mono">${escapeHtml(p.sku)}</td>
                      <td class="font-semibold">${escapeHtml(p.name)}</td>
                      <td>${escapeHtml(p.category)}</td>
                      <td class="text-right mono font-bold ${out ? 'text-error' : 'text-warning'}">${p.stock_quantity} ${escapeHtml(p.unit)}</td>
                      <td class="text-right mono">${p.starting_stock ?? p.stock_quantity}</td>
                      <td class="text-right mono font-bold">${Number(p.percentage_sold || 0).toFixed(0)}%</td>
                      <td><span class="badge ${out ? 'badge-danger' : 'badge-warning'}">${out ? 'OUT OF STOCK' : 'LOW STOCK'}</span></td>
                    </tr>`;
                  }).join('')
                : `<tr><td colspan="7" class="empty-state">All products are sufficiently stocked (&lt; 75% sold).</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// 8. OWNER BUY REQUESTS (Confirm Stock In / Report Problem)
async function renderProcurements(state = { page: 1, status: '' }) {
  const res = await api.listProcurements({ page: state.page, limit: 20, status: state.status });
  const rows = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <h2 class="card-title">Buy Requests from Owner</h2>
        <select id="sm-prc-status" class="form-control" style="width:180px">
          <option value="">All Statuses</option>
          <option value="PENDING" ${state.status === 'PENDING' ? 'selected' : ''}>Waiting</option>
          <option value="MISMATCH" ${state.status === 'MISMATCH' ? 'selected' : ''}>Problem</option>
          <option value="CONFIRMED" ${state.status === 'CONFIRMED' ? 'selected' : ''}>Added to Stock</option>
        </select>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Code</th><th>Item</th><th>Company Name</th><th class="text-right">Qty</th><th class="text-right">Cost/Unit</th><th class="text-right">Total Cost</th><th>Date</th><th>Status</th><th class="text-right">Action</th></tr></thead>
          <tbody>
            ${
              rows.length
                ? rows.map((r) => `<tr>
                    <td class="mono font-semibold">${escapeHtml(r.request_code)}${r.batch_code ? `<div class="mono text-sm text-muted">${escapeHtml(r.batch_code)}</div>` : ''}</td>
                    <td><strong>${escapeHtml(r.product_name)}</strong>${r.product_sku ? `<div class="mono text-sm text-muted">${escapeHtml(r.product_sku)}</div>` : '<div class="text-sm text-warning">New Item</div>'}${r.mismatch_reason ? `<div class="text-sm text-error">Problem: ${escapeHtml(r.mismatch_reason)}</div>` : ''}</td>
                    <td>${escapeHtml(r.company_name || r.supplier_name || '—')}</td>
                    <td class="text-right mono">${r.quantity} ${escapeHtml(r.unit)}</td>
                    <td class="text-right mono">${formatETB(r.cost_per_unit > 0 ? r.cost_per_unit : r.purchase_cost)}</td>
                    <td class="text-right mono">${formatETB(r.total_acquisition_cost)}</td>
                    <td class="mono text-sm">${formatDate(r.purchase_date)}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td class="text-right">
                      ${
                        r.status !== 'CONFIRMED' && r.status !== 'CANCELLED'
                          ? `<button type="button" class="btn btn-primary btn-sm" data-receive-prc="${r.id}">Receive / Problem</button>`
                          : '—'
                      }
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

  document.getElementById('sm-prc-status').addEventListener('change', (e) => renderProcurements({ page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderProcurements({ ...state, page: Number(b.dataset.page) })));

  viewEl.querySelectorAll('[data-receive-prc]').forEach((btn) => {
    const r = rows.find((x) => x.id === Number(btn.dataset.receivePrc));
    if (!r) return;
    btn.addEventListener('click', () => {
      const expected = Number(r.base_quantity || r.quantity);
      const delivered = Number(r.delivered_quantity || 0);
      const remaining = Math.max(0, expected - delivered);
      openModal({
        title: `Receive Item — ${r.product_name}`,
        bodyHtml: `
          <p class="text-sm text-muted mb-3">Request: <strong class="mono">${escapeHtml(r.request_code)}</strong> &bull; Requested: <strong>${expected} ${escapeHtml(r.unit)}</strong> &bull; Already delivered: <strong>${delivered}</strong> &bull; Remaining: <strong>${remaining}</strong></p>
          <div class="form-group">
            <label class="form-label">Receiving Result *</label>
            <select id="sm-rcv-status" class="form-control">
              <option value="DELIVERED">Fully Delivered (Add remaining ${remaining})</option>
              <option value="PARTIALLY_DELIVERED">Partially Delivered (Enter delivered qty)</option>
              <option value="NOT_DELIVERED">Not Delivered (Do NOT add stock)</option>
              <option value="WRONG_ITEM">Wrong Item (Do NOT add stock)</option>
            </select>
          </div>
          <div class="form-group hidden" id="sm-rcv-qty-wrap">
            <label class="form-label">Actual Delivered Quantity (max ${remaining}) *</label>
            <input id="sm-rcv-qty" type="number" step="0.01" min="0.01" max="${remaining}" class="form-control" value="${remaining}" />
          </div>
          <div class="form-group">
            <label class="form-label">Notes / Issue Details</label>
            <textarea id="sm-rcv-notes" class="form-control" rows="2" placeholder="Describe any discrepancy or issue..."></textarea>
          </div>
        `,
        footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="do-sm-receive">Save Receiving Result</button>`,
        onMount(overlay, close) {
          const stSel = overlay.querySelector('#sm-rcv-status');
          const qtyWrap = overlay.querySelector('#sm-rcv-qty-wrap');
          stSel.addEventListener('change', () => {
            qtyWrap.classList.toggle('hidden', stSel.value !== 'PARTIALLY_DELIVERED');
          });
          overlay.querySelector('#do-sm-receive').addEventListener('click', async () => {
            const payload = {
              receiving_status: stSel.value,
              notes: overlay.querySelector('#sm-rcv-notes').value.trim() || null,
            };
            if (stSel.value === 'PARTIALLY_DELIVERED') {
              payload.delivered_quantity = Number(overlay.querySelector('#sm-rcv-qty').value);
            }
            try {
              const out = await api.receiveProcurement(r.id, payload);
              showToast(out.message || 'Receiving result saved');
              refreshNotificationBadge();
              close();
              renderProcurements(state);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
}

// 9. SOLD ORDERS (Simple 1-click confirmation that customer received items sent by Cashier)
async function renderDeliveries(state = { page: 1, status: '' }) {
  const res = await api.listDeliveries({ page: state.page, limit: 20, status: state.status });
  const rows = res.data || [];

  viewEl.innerHTML = `
    <div class="toolbar">
      <h2 class="card-title">Sold Orders — Customer Handover</h2>
      <select id="sm-dlv-status" class="form-control" style="width:200px">
        <option value="">All Orders</option>
        <option value="PENDING" ${state.status === 'PENDING' ? 'selected' : ''}>Waiting</option>
        <option value="DELIVERED" ${state.status === 'DELIVERED' ? 'selected' : ''}>Customer Got Items</option>
        <option value="CANCELLED" ${state.status === 'CANCELLED' ? 'selected' : ''}>Cancelled</option>
      </select>
    </div>
    ${
      rows.length
        ? `<div class="kpi-grid-3">
            ${rows
              .map(
                (d) => `
              <div class="card">
                <div class="flex justify-between items-center mb-2">
                  <h3 style="font-size:16px">${escapeHtml(d.customer_name)}</h3>
                  <span class="badge ${d.status === 'DELIVERED' ? 'badge-success' : d.status === 'CANCELLED' ? 'badge-danger' : 'badge-warning'}">${d.status === 'DELIVERED' ? 'CONFIRMED' : d.status === 'CANCELLED' ? 'CANCELLED' : 'WAITING'}</span>
                </div>
                <div class="mono text-sm text-muted mb-3">Bill: ${escapeHtml(d.receipt_number)}</div>
                <div class="mb-3">
                  ${(d.items || []).map((it) => `<div class="flex justify-between text-sm" style="padding:4px 0;border-bottom:1px solid var(--border)"><span>${escapeHtml(it.product_name)} <span class="mono text-muted">(${escapeHtml(it.product_sku || '')})</span></span><strong class="mono">&times; ${it.quantity}</strong></div>`).join('')}
                </div>
                <div class="flex gap-2 flex-wrap">
                  ${d.status !== 'DELIVERED' && d.status !== 'CANCELLED' ? `<button type="button" class="btn btn-primary btn-sm" data-dlv-id="${d.id}" data-dlv-st="DELIVERED">Confirm Customer Got Items</button>` : ''}
                </div>
              </div>`
              )
              .join('')}
          </div>`
        : `<div class="card"><div class="empty-state"><p>No sold orders waiting right now.</p></div></div>`
    }
    ${renderPaginationHtml(res.meta)}
  `;

  document.getElementById('sm-dlv-status').addEventListener('change', (e) => renderDeliveries({ page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderDeliveries({ ...state, page: Number(b.dataset.page) })));
  viewEl.querySelectorAll('[data-dlv-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await api.updateDeliveryStatus(Number(btn.dataset.dlvId), { status: 'DELIVERED' });
        showToast('Confirmed: customer received the items');
        renderDeliveries(state);
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
  });
}

// 10. SUPPLIER MANAGER DAILY CLOSING
async function renderClosing() {
  const res = await api.previewDailyClosing();
  const { closing_date, already_submitted, existing_submission, summary } = res.data;
  const t = summary.totals;

  viewEl.innerHTML = `
    <div class="card mb-4">
      <div class="toolbar" style="margin-bottom:0">
        <div>
          <h2 class="card-title">Daily Report — ${escapeHtml(closing_date)}</h2>
          <p class="card-subtitle">${already_submitted ? `Already sent as ${escapeHtml(existing_submission.closing_code)}` : 'Check today’s stock actions and send them to the Owner.'}</p>
        </div>
        ${
          already_submitted
            ? `<button type="button" class="btn btn-secondary" id="btn-sm-dl-closing">Download CSV</button>`
            : `<button type="button" class="btn btn-primary" id="btn-sm-submit-closing">Send to Owner</button>`
        }
      </div>
    </div>
    <div class="kpi-grid-4">
      <div class="kpi-card"><span class="kpi-label">Product IN Count</span><div class="kpi-value green">${t.product_in_count}</div><span class="kpi-hint">Qty: ${t.product_in_quantity} &bull; ${formatETB(t.product_in_cost)}</span></div>
      <div class="kpi-card"><span class="kpi-label">Product OUT Count</span><div class="kpi-value red">${t.product_out_count}</div><span class="kpi-hint">Qty: ${t.product_out_quantity}</span></div>
      <div class="kpi-card"><span class="kpi-label">Procurements Confirmed</span><div class="kpi-value green">${t.procurement_confirmed_count}</div><span class="kpi-hint">Mismatches: ${t.procurement_mismatch_count}</span></div>
      <div class="kpi-card"><span class="kpi-label">Requests Fulfilled</span><div class="kpi-value">${t.requests_fulfilled_count}</div></div>
    </div>
  `;

  document.getElementById('btn-sm-submit-closing')?.addEventListener('click', async () => {
    try {
      await api.submitDailyClosing({ closing_date });
      showToast('Daily inventory closing submitted to Owner');
      renderClosing();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-sm-dl-closing')?.addEventListener('click', async () => {
    const r = await fetch(api.downloadDailyClosingUrl(existing_submission.id), {
      headers: { Authorization: `Bearer ${localStorage.getItem('suqflow_token')}` },
    });
    const blob = await r.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = existing_submission.report_filename;
    a.click();
    URL.revokeObjectURL(a.href);
  });
}

// Bootstrap
(async function init() {
  currentUser = await requireRole([ROLES.SUPPLIER_MANAGER, ROLES.OWNER]);
  if (!currentUser) return;
  metaEl.textContent = `${roleLabel(currentUser.role)} • ${currentUser.full_name} (${currentUser.username})`;
  refreshNotificationBadge();
  const initialView = initDashboardHistory(VALID_VIEWS, 'overview', (v, opts) => navigate(v, opts));
  await navigate(initialView, { fromHistory: true });
})();
