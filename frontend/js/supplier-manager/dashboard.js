import { api } from '../services/api.js';
import { performLogout, requireRole } from '../auth/auth.js';
import { ROLES } from '../config/config.js';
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

let currentUser = null;
const viewEl = document.getElementById('manager-view');
const metaEl = document.getElementById('manager-meta');
const alertPillEl = document.getElementById('alert-summary-pill');

document.getElementById('logout-btn')?.addEventListener('click', performLogout);
document.getElementById('notif-btn')?.addEventListener('click', () => openNotificationsModal());

document.querySelectorAll('#manager-nav .role-nav-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#manager-nav .role-nav-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    navigate(btn.dataset.view);
  });
});

async function navigate(view) {
  viewEl.innerHTML = `<div class="empty-state"><p>Loading...</p></div>`;
  try {
    if (view === 'overview') await renderOverview();
    else if (view === 'procurements') await renderProcurements();
    else if (view === 'deliveries') await renderDeliveries();
    else if (view === 'product-in') await renderProductIn();
    else if (view === 'product-out') await renderProductOut();
    else if (view === 'suppliers') await renderSuppliers();
    else if (view === 'movements') await renderMovements();
    else if (view === 'requests') await renderRequests();
    else if (view === 'alerts') await renderAlerts();
    else if (view === 'closing') await renderClosing();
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
      <div class="card-header"><h2 class="card-title">Recent Product IN &amp; OUT Movements</h2></div>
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
                        <td class="font-semibold">${escapeHtml(m.product_name)}</td>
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

// 2. PRODUCT IN (Restock with Supplier & Acquisition Expenses)
async function renderProductIn() {
  const [prodRes, supRes] = await Promise.all([
    api.listProducts({ is_active: 'true', limit: 100 }),
    api.listSuppliers({ is_active: 'true', limit: 100 }),
  ]);
  const products = prodRes.data || [];
  const suppliers = supRes.data || [];

  viewEl.innerHTML = `
    <div class="card" style="max-width:760px">
      <div class="card-header">
        <div>
          <h2 class="card-title">Record Product IN (Restock)</h2>
          <p class="card-subtitle">Tracks purchase cost, supplier, transport/loading/other expenses, and total acquisition cost.</p>
        </div>
      </div>
      <form id="pin-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Product *</label>
            <select name="product_id" class="form-control" required>
              <option value="">Select product...</option>
              ${products.map((p) => `<option value="${p.id}" data-cost="${p.cost_price}">${escapeHtml(p.name)} (Stock: ${p.stock_quantity} ${escapeHtml(p.unit)})</option>`).join('')}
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

  form.product_id.addEventListener('change', (e) => {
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
      await api.productIn({
        product_id: Number(fd.get('product_id')),
        supplier_id: fd.get('supplier_id') ? Number(fd.get('supplier_id')) : null,
        quantity: Number(fd.get('quantity')),
        purchase_cost: Number(fd.get('purchase_cost')),
        transport_expense: Number(fd.get('transport_expense') || 0),
        loading_expense: Number(fd.get('loading_expense') || 0),
        other_expense: Number(fd.get('other_expense') || 0),
        movement_date: fd.get('movement_date') || undefined,
        reason: fd.get('reason') || null,
      });
      showToast('Product IN recorded and stock increased');
      refreshNotificationBadge();
      renderProductIn();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

// 3. PRODUCT OUT (Damage / Expiry / Removal)
async function renderProductOut() {
  const prodRes = await api.listProducts({ is_active: 'true', limit: 100 });
  const products = prodRes.data || [];

  viewEl.innerHTML = `
    <div class="card" style="max-width:720px">
      <div class="card-header">
        <div>
          <h2 class="card-title">Record Product OUT</h2>
          <p class="card-subtitle">Deduct damaged, expired, or removed stock with a mandatory reason.</p>
        </div>
      </div>
      <form id="pout-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Product *</label>
            <select name="product_id" class="form-control" required>
              <option value="">Select product...</option>
              ${products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (Stock: ${p.stock_quantity} ${escapeHtml(p.unit)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label class="form-label">Quantity Removed *</label><input name="quantity" type="number" step="0.01" min="0.01" class="form-control" required /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Reason *</label><input name="reason" class="form-control" required placeholder="e.g. Expired, Damaged packaging" /></div>
          <div class="form-group"><label class="form-label">Date</label><input name="movement_date" type="date" class="form-control" value="${new Date().toISOString().slice(0, 10)}" /></div>
        </div>
        <div class="form-group"><label class="form-label">Damage or Expiry Details</label><textarea name="damage_or_expiry_details" class="form-control" rows="2"></textarea></div>
        <button type="submit" class="btn btn-danger" id="pout-submit">Record Product OUT</button>
      </form>
    </div>
  `;

  document.getElementById('pout-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('pout-submit');
    btn.disabled = true;
    try {
      const fd = new FormData(e.target);
      await api.productOut({
        product_id: Number(fd.get('product_id')),
        quantity: Number(fd.get('quantity')),
        reason: fd.get('reason'),
        damage_or_expiry_details: fd.get('damage_or_expiry_details') || null,
        movement_date: fd.get('movement_date') || undefined,
      });
      showToast('Product OUT recorded and stock deducted');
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
        <h2 class="card-title">Stock Movement History</h2>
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
                    <td class="font-semibold">${escapeHtml(m.product_name)}</td>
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

// 7. INVENTORY & LOW-STOCK ALERTS
async function renderAlerts() {
  const res = await api.lowStockInventory();
  const items = res.data || [];
  viewEl.innerHTML = `
    <div class="card">
      <div class="card-header"><h2 class="card-title">Low Stock &amp; Out of Stock Alerts (${items.length})</h2></div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>SKU</th><th>Product</th><th>Category</th><th class="text-right">Stock</th><th class="text-right">Reorder Level</th><th>Status</th></tr></thead>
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
                      <td class="text-right mono">${p.reorder_level}</td>
                      <td><span class="badge ${out ? 'badge-danger' : 'badge-warning'}">${out ? 'OUT OF STOCK' : 'LOW STOCK'}</span></td>
                    </tr>`;
                  }).join('')
                : `<tr><td colspan="6" class="empty-state">All products are sufficiently stocked.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// 8. OWNER PROCUREMENT REQUESTS (Confirm Product IN / Report Mismatch)
async function renderProcurements(state = { page: 1, status: '' }) {
  const res = await api.listProcurements({ page: state.page, limit: 20, status: state.status });
  const rows = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <h2 class="card-title">Owner Purchase / Procurement Requests</h2>
        <select id="sm-prc-status" class="form-control" style="width:180px">
          <option value="">All Statuses</option>
          <option value="PENDING" ${state.status === 'PENDING' ? 'selected' : ''}>Pending</option>
          <option value="MISMATCH" ${state.status === 'MISMATCH' ? 'selected' : ''}>Mismatch</option>
          <option value="CONFIRMED" ${state.status === 'CONFIRMED' ? 'selected' : ''}>Confirmed</option>
        </select>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Code</th><th>Product</th><th>Supplier</th><th class="text-right">Qty</th><th class="text-right">Total Cost</th><th>Date</th><th>Status</th><th class="text-right">Actions</th></tr></thead>
          <tbody>
            ${
              rows.length
                ? rows.map((r) => `<tr>
                    <td class="mono font-semibold">${escapeHtml(r.request_code)}</td>
                    <td><strong>${escapeHtml(r.product_name)}</strong>${r.product_sku ? `<div class="mono text-sm text-muted">${escapeHtml(r.product_sku)}</div>` : '<div class="text-sm text-warning">New Product</div>'}${r.mismatch_reason ? `<div class="text-sm text-error">Mismatch: ${escapeHtml(r.mismatch_reason)}</div>` : ''}</td>
                    <td>${escapeHtml(r.supplier_name || '—')}</td>
                    <td class="text-right mono">${r.quantity} ${escapeHtml(r.unit)}</td>
                    <td class="text-right mono">${formatETB(r.total_acquisition_cost)}</td>
                    <td class="mono text-sm">${formatDate(r.purchase_date)}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td class="text-right">
                      ${
                        r.status === 'PENDING' || r.status === 'MISMATCH'
                          ? `<button type="button" class="btn btn-primary btn-sm" data-confirm-prc="${r.id}">Confirm Product IN</button>
                             <button type="button" class="btn btn-danger btn-sm" data-mismatch-prc="${r.id}">Mismatch</button>`
                          : '—'
                      }
                    </td>
                  </tr>`).join('')
                : `<tr><td colspan="8" class="empty-state">No procurement requests yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  document.getElementById('sm-prc-status').addEventListener('change', (e) => renderProcurements({ page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderProcurements({ ...state, page: Number(b.dataset.page) })));

  viewEl.querySelectorAll('[data-confirm-prc]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await api.confirmProcurement(Number(btn.dataset.confirmPrc));
        showToast('Product IN confirmed and inventory updated');
        refreshNotificationBadge();
        renderProcurements(state);
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
  });

  viewEl.querySelectorAll('[data-mismatch-prc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.mismatchPrc);
      openModal({
        title: 'Report Procurement Mismatch',
        bodyHtml: `<p class="text-sm text-muted mb-3">Stock will NOT be updated. The Owner will be notified to review or correct this request.</p>
          <div class="form-group"><label class="form-label">Mismatch Reason *</label><textarea id="sm-mismatch-reason" class="form-control" rows="3" placeholder="e.g. Received 8 instead of 10, wrong brand..."></textarea></div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-danger" id="do-mismatch">Send Mismatch Alert</button>`,
        onMount(overlay, close) {
          overlay.querySelector('#do-mismatch').addEventListener('click', async () => {
            const reason = overlay.querySelector('#sm-mismatch-reason').value.trim();
            if (!reason) return showToast('Mismatch reason is required', 'warning');
            try {
              await api.reportProcurementMismatch(id, reason);
              showToast('Mismatch reported to Owner');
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

// 9. CUSTOMER DELIVERY REQUESTS (From Cashier Sales)
async function renderDeliveries(state = { page: 1, status: '' }) {
  const res = await api.listDeliveries({ page: state.page, limit: 20, status: state.status });
  const rows = res.data || [];

  viewEl.innerHTML = `
    <div class="toolbar">
      <h2 class="card-title">Customer Order Deliveries</h2>
      <select id="sm-dlv-status" class="form-control" style="width:200px">
        <option value="">All Statuses</option>
        <option value="PENDING" ${state.status === 'PENDING' ? 'selected' : ''}>Pending</option>
        <option value="PREPARING" ${state.status === 'PREPARING' ? 'selected' : ''}>Preparing</option>
        <option value="READY_FOR_CUSTOMER" ${state.status === 'READY_FOR_CUSTOMER' ? 'selected' : ''}>Ready for Customer</option>
        <option value="DELIVERED" ${state.status === 'DELIVERED' ? 'selected' : ''}>Delivered</option>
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
                  ${statusBadge(d.status)}
                </div>
                <div class="mono text-sm text-muted mb-3">Tx: ${escapeHtml(d.receipt_number)} &bull; ${escapeHtml(d.delivery_code)}</div>
                <div class="mb-3">
                  ${(d.items || []).map((it) => `<div class="flex justify-between text-sm" style="padding:4px 0;border-bottom:1px solid var(--border)"><span>${escapeHtml(it.product_name)} <span class="mono text-muted">(${escapeHtml(it.product_sku || '')})</span></span><strong class="mono">&times; ${it.quantity}</strong></div>`).join('')}
                </div>
                <div class="flex gap-2 flex-wrap">
                  ${d.status === 'PENDING' ? `<button type="button" class="btn btn-secondary btn-sm" data-dlv-id="${d.id}" data-dlv-st="PREPARING">Preparing</button>` : ''}
                  ${d.status === 'PENDING' || d.status === 'PREPARING' ? `<button type="button" class="btn btn-secondary btn-sm" data-dlv-id="${d.id}" data-dlv-st="READY_FOR_CUSTOMER">Ready</button>` : ''}
                  ${d.status !== 'DELIVERED' && d.status !== 'CANCELLED' ? `<button type="button" class="btn btn-primary btn-sm" data-dlv-id="${d.id}" data-dlv-st="DELIVERED">Confirm Delivery / Send to Customer</button>` : ''}
                </div>
              </div>`
              )
              .join('')}
          </div>`
        : `<div class="card"><div class="empty-state"><p>No delivery requests found.</p></div></div>`
    }
    ${renderPaginationHtml(res.meta)}
  `;

  document.getElementById('sm-dlv-status').addEventListener('change', (e) => renderDeliveries({ page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderDeliveries({ ...state, page: Number(b.dataset.page) })));
  viewEl.querySelectorAll('[data-dlv-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await api.updateDeliveryStatus(Number(btn.dataset.dlvId), { status: btn.dataset.dlvSt });
        showToast(`Order marked ${btn.dataset.dlvSt.replace(/_/g, ' ')}`);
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
          <h2 class="card-title">Daily Inventory Closing — ${escapeHtml(closing_date)}</h2>
          <p class="card-subtitle">${already_submitted ? `Already submitted as ${escapeHtml(existing_submission.closing_code)}` : 'Review today’s stock movements, procurements, and fulfilled requests.'}</p>
        </div>
        ${
          already_submitted
            ? `<button type="button" class="btn btn-secondary" id="btn-sm-dl-closing">Download CSV</button>`
            : `<button type="button" class="btn btn-primary" id="btn-sm-submit-closing">Submit to Owner</button>`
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
  metaEl.textContent = `${currentUser.role} • ${currentUser.full_name} (${currentUser.username})`;
  refreshNotificationBadge();
  await renderOverview();
})();
