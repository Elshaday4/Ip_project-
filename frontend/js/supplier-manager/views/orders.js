import { api } from '../../services/api.js';
import { refreshNotificationBadge } from '../../components/notifications.js';
import {
  escapeHtml,
  formatDate,
  formatETB,
  openModal,
  renderPaginationHtml,
  showToast,
  statusBadge,
} from '../../components/ui.js';

export async function renderProcurements({ viewEl }, state = { page: 1, status: '' }) {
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

  document.getElementById('sm-prc-status').addEventListener('change', (e) => renderProcurements({ viewEl }, { page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderProcurements({ viewEl }, { ...state, page: Number(b.dataset.page) })));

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
              renderProcurements({ viewEl }, state);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
}

export async function renderDeliveries({ viewEl }, state = { page: 1, status: '' }) {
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

  document.getElementById('sm-dlv-status').addEventListener('change', (e) => renderDeliveries({ viewEl }, { page: 1, status: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderDeliveries({ viewEl }, { ...state, page: Number(b.dataset.page) })));
  viewEl.querySelectorAll('[data-dlv-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await api.updateDeliveryStatus(Number(btn.dataset.dlvId), { status: 'DELIVERED' });
        showToast('Confirmed: customer received the items');
        renderDeliveries({ viewEl }, state);
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
  });
}

export async function renderClosing({ viewEl }) {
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
      renderClosing({ viewEl });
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
