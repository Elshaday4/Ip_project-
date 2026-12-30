import { api } from '../../services/api.js';
import { CATEGORY_UNITS, EXPENSE_CATEGORIES, PACKAGE_OPTIONS, ROLES, roleLabel } from '../../config/config.js';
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
} from '../../components/ui.js';
import { currentUser, navigate, profitPillEl, refreshPendingRequestsBadge, viewEl } from './shared.js';
import { openPrintableReceipt } from '../../components/receipt.js';

// ------------------------------------------------------------------
// 5. CUSTOMERS
// ------------------------------------------------------------------
export async function renderCustomers(state = { page: 1, search: '' }) {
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
                    <td class="mono">${escapeHtml(c.phone || 'â€”')}</td>
                    <td>${escapeHtml(c.email || 'â€”')}</td>
                    <td class="text-sm text-muted">${escapeHtml(c.address || 'â€”')}</td>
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
    title: isEdit ? `Edit Customer â€” ${customer.full_name}` : 'Add Customer',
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
export async function renderSales(state = { page: 1, search: '', status: '' }) {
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
                    <td class="mono text-sm">${escapeHtml(i.product_sku || 'â€”')}</td>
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
    .map((a) => `<tr><td>${statusBadge(a.method)}</td><td>${escapeHtml(a.customer_name || a.reference_code || 'â€”')}</td><td class="mono text-right">${formatETB(a.amount)}</td><td>${statusBadge(a.status)}</td></tr>`)
    .join('');

  openModal({
    title: `Sale Receipt â€” ${s.receipt_number}`,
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
    footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Close</button><button type="button" class="btn btn-primary" id="btn-owner-print-rcpt">Print Receipt</button>`,
    onMount(overlay) {
      overlay.querySelector('#btn-owner-print-rcpt')?.addEventListener('click', () => {
        openPrintableReceipt(s);
      });
    },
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
export async function renderDebts(state = { page: 1, status: '' }) {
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
    title: `Record Repayment â€” ${debt.borrow_id}`,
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
// 13. CREDIT PURCHASE DISPLAY PAGE (Read-Only, National ID FAN)
// ------------------------------------------------------------------
export async function renderBorrowIds(state = { page: 1, search: '', status: '' }) {
  const res = await api.listCreditPurchases({
    page: state.page,
    limit: 25,
    search: state.search,
    status: state.status,
  });
  const rows = res.data || [];
  const totalOwed = rows.reduce((sum, r) => sum + Number(r.amount_owed || 0), 0);

  viewEl.innerHTML = `
    <div class="kpi-grid-3 mb-4">
      <div class="kpi-card">
        <span class="kpi-label">Credit Purchases</span>
        <div class="kpi-value">${res.meta?.pagination?.total ?? rows.length}</div>
        <span class="kpi-hint">Recorded by Cashier with National ID FAN</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Total Money Owed (Page)</span>
        <div class="kpi-value amber">${formatETB(totalOwed)}</div>
        <span class="kpi-hint">Pending unpaid credit balance</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Open / Partial</span>
        <div class="kpi-value">${rows.filter((r) => r.status === 'OPEN' || r.status === 'PARTIAL').length}</div>
        <span class="kpi-hint">View-only Owner display</span>
      </div>
    </div>

    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="cp-search" class="form-control" style="width:260px" placeholder="Search buyer, FAN, product, code..." value="${escapeHtml(state.search)}" />
          <select id="cp-status" class="form-control" style="width:155px">
            <option value="">All Statuses</option>
            <option value="OPEN" ${state.status === 'OPEN' ? 'selected' : ''}>Open</option>
            <option value="PARTIAL" ${state.status === 'PARTIAL' ? 'selected' : ''}>Partial</option>
            <option value="PAID" ${state.status === 'PAID' ? 'selected' : ''}>Paid</option>
            <option value="CLOSED" ${state.status === 'CLOSED' ? 'selected' : ''}>Closed</option>
          </select>
        </div>
        <span class="badge badge-info">Read-Only Display</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Buyer Name</th>
              <th>Buyer FAN (National ID)</th>
              <th>Product Bought</th>
              <th class="text-right">Qty</th>
              <th class="text-right">Unit Price</th>
              <th class="text-right">Money Owed</th>
              <th>Status</th>
              <th>Date</th>
              <th>Recorded By</th>
            </tr>
          </thead>
          <tbody>
            ${
              rows.length
                ? rows.map((r) => `<tr>
                    <td class="mono text-sm">${escapeHtml(r.credit_code)}</td>
                    <td class="font-semibold">${escapeHtml(r.buyer_name)}</td>
                    <td class="mono font-bold">${escapeHtml(r.buyer_fan)}</td>
                    <td>${escapeHtml(r.product_name)}${r.notes ? `<div class="text-sm text-muted">${escapeHtml(r.notes)}</div>` : ''}</td>
                    <td class="text-right mono">${r.quantity}</td>
                    <td class="text-right mono">${formatETB(r.unit_price)}</td>
                    <td class="text-right mono text-warning font-bold">${formatETB(r.amount_owed)}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td class="mono text-sm">${formatDate(r.created_at)}</td>
                    <td class="text-sm">${escapeHtml(r.recorded_by_name || 'â€”')}</td>
                  </tr>`).join('')
                : `<tr><td colspan="10" class="empty-state">No credit purchases recorded by the Cashier yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  bindLiveSearch('cp-search', (q) => renderBorrowIds({ ...state, page: 1, search: q }));
  document.getElementById('cp-status').addEventListener('change', (e) => renderBorrowIds({ ...state, page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderBorrowIds({ ...state, page: Number(b.dataset.page) })));
}

