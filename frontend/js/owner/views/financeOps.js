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

// ------------------------------------------------------------------
// 8. EXPENSES
// ------------------------------------------------------------------
export async function renderExpenses(state = { page: 1, category: '', startDate: '', endDate: '' }) {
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
export async function renderRequests(state = { page: 1 }) {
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
                          : `<span class="text-sm text-muted">${escapeHtml(r.handled_by_name || 'â€”')}</span>`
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
export async function renderReports(state = { startDate: '', endDate: '' }) {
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
export async function renderAuditLogs(state = { page: 1 }) {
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
                    <td class="text-sm">${escapeHtml(l.entity_type)} #${escapeHtml(l.entity_id || 'â€”')}</td>
                    <td class="mono text-sm text-muted">${escapeHtml(l.metadata ? JSON.stringify(l.metadata) : 'â€”')}</td>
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
// 14. SUBMITTED DAILY CLOSING REPORTS
// ------------------------------------------------------------------
export async function renderDailyClosings(state = { page: 1, role: '' }) {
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
        title: `Closing Report â€” ${rec.closing_code}`,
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
