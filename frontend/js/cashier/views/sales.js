import { api } from '../../services/api.js';
import {
  bindLiveSearch,
  escapeHtml,
  formatDateTime,
  formatETB,
  openModal,
  renderPaginationHtml,
  showToast,
  statusBadge,
} from '../../components/ui.js';
import { openPrintableReceipt } from '../../components/receipt.js';

export async function renderHistory(ctx, state = { page: 1, search: '' }) {
  const { viewEl, navigate, refreshSummaryStrip } = ctx;
  const res = await api.listSaleItems({ page: state.page, limit: 30, search: state.search });
  const items = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <h2 class="card-title">My Sales History (Per-Product Records)</h2>
        <input id="his-search" class="form-control" style="width:240px" placeholder="Search receipt, product, customer..." value="${escapeHtml(state.search)}" />
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Transaction</th><th>Product</th><th>Product ID</th><th class="text-right">Qty</th><th class="text-right">Unit Price</th><th class="text-right">Subtotal</th><th>Customer</th><th>Mode</th><th>Date</th><th>Status</th><th class="text-right">Action</th></tr></thead>
          <tbody>
            ${
              items.length
                ? items
                    .map((i, idx) => {
                      const isFirst = idx === 0 || items[idx - 1].sale_id !== i.sale_id;
                      const displayStatus =
                        i.sale_status === 'CANCELLED'
                          ? 'CANCELLED'
                          : i.delivery_status === 'DELIVERED' || i.delivery_status === 'CONFIRMED'
                            ? 'COMPLETED'
                            : 'PENDING';
                      const cancelItemId = i.item_id || i.sale_item_id || i.id;
                      return `
                  <tr style="${isFirst ? 'border-top:2px solid var(--border-strong)' : ''}">
                    <td class="mono font-semibold">${escapeHtml(i.receipt_number)}</td>
                    <td class="font-semibold">${escapeHtml(i.product_name)}${i.variant_label ? ` <span class="badge badge-neutral" style="margin-left:4px">${escapeHtml(i.variant_label)}</span>` : ''}</td>
                    <td class="mono text-sm">${escapeHtml(i.product_sku || '—')}</td>
                    <td class="text-right mono">${i.quantity}</td>
                    <td class="text-right mono">${formatETB(i.unit_price)}</td>
                    <td class="text-right mono font-bold">${formatETB(i.subtotal)}</td>
                    <td>${escapeHtml(i.customer_name || 'Walk-in')}</td>
                    <td>${statusBadge(i.payment_mode)}</td>
                    <td class="mono text-sm">${formatDateTime(i.sale_date)}</td>
                    <td>${displayStatus === 'PENDING' ? `<span class="clickable-card" data-go-deliveries title="Open Sold Orders">${statusBadge(displayStatus)}</span>` : statusBadge(displayStatus)}</td>
                    <td class="text-right">
                      <div class="flex gap-1" style="justify-content:flex-end">
                        <button type="button" class="btn btn-secondary btn-sm" data-print-sale="${i.sale_id}">Receipt</button>
                        ${
                          i.sale_status === 'COMPLETED'
                            ? `<button type="button" class="btn btn-danger btn-sm" data-cancel-item="${cancelItemId}" data-sale-id="${i.sale_id}" data-prod-name="${escapeHtml(i.product_name)}" data-item-qty="${i.quantity}">Cancel Item</button>`
                            : ''
                        }
                      </div>
                    </td>
                  </tr>`;
                    })
                    .join('')
                : `<tr><td colspan="11" class="empty-state">No sales recorded yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  viewEl.querySelectorAll('[data-go-deliveries]').forEach((el) => {
    el.addEventListener('click', () => navigate('deliveries'));
  });
  viewEl.querySelectorAll('[data-print-sale]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const saleRes = await api.getSale(Number(btn.dataset.printSale));
        openPrintableReceipt(saleRes.data);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  bindLiveSearch('his-search', (q) => renderHistory(ctx, { page: 1, search: q }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderHistory(ctx, { ...state, page: Number(b.dataset.page) })));
  viewEl.querySelectorAll('[data-cancel-item]').forEach((b) => {
    b.addEventListener('click', () => {
      const saleId = Number(b.dataset.saleId);
      const itemId = Number(b.dataset.cancelItem);
      const prodName = b.dataset.prodName;
      const maxQty = Number(b.dataset.itemQty);
      openModal({
        title: `Cancel Item — ${prodName}`,
        bodyHtml: `
          <p class="text-sm text-muted mb-3">Sold quantity: <strong class="mono">${maxQty}</strong>. Stock is restored and revenue/payments are recalculated automatically.</p>
          <div class="form-group">
            <label class="form-label">Cancellation Mode</label>
            <div class="flex gap-3 mt-1">
              <label class="flex items-center gap-2 text-sm" style="cursor:pointer">
                <input type="radio" name="cancel-mode" value="all" checked /> <strong>Option A:</strong> Cancel All (${maxQty})
              </label>
              <label class="flex items-center gap-2 text-sm" style="cursor:pointer">
                <input type="radio" name="cancel-mode" value="partial" /> <strong>Option B:</strong> Cancel Specific Quantity
              </label>
            </div>
          </div>
          <div class="form-group hidden" id="partial-qty-group">
            <label class="form-label">Quantity to Cancel (max ${maxQty}) *</label>
            <input id="cancel-qty-input" type="number" step="any" min="0.01" max="${maxQty}" class="form-control mono" value="${maxQty > 1 ? 1 : maxQty}" />
          </div>
          <div class="form-group">
            <label class="form-label">Reason for Cancellation *</label>
            <textarea id="cashier-cancel-reason" class="form-control" rows="3" placeholder="Mandatory reason..."></textarea>
          </div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Back</button><button type="button" class="btn btn-danger" id="do-cancel">Confirm Cancel</button>`,
        onMount(overlay, close) {
          const qtyGroup = overlay.querySelector('#partial-qty-group');
          const qtyInput = overlay.querySelector('#cancel-qty-input');
          overlay.querySelectorAll('input[name="cancel-mode"]').forEach((r) => {
            r.addEventListener('change', () => {
              qtyGroup.classList.toggle('hidden', r.value !== 'partial' || !r.checked);
            });
          });
          overlay.querySelector('#do-cancel').addEventListener('click', async () => {
            const reason = overlay.querySelector('#cashier-cancel-reason').value.trim();
            if (!reason) return showToast('Reason is required', 'warning');
            const isPartial = overlay.querySelector('input[name="cancel-mode"]:checked')?.value === 'partial';
            const cancelQty = isPartial ? Number(qtyInput.value) : null;
            if (isPartial && (!Number.isFinite(cancelQty) || cancelQty <= 0 || cancelQty > maxQty)) {
              return showToast(`Quantity must be between 0.01 and ${maxQty}`, 'warning');
            }
            try {
              await api.cancelSaleItem(saleId, itemId, reason, cancelQty);
              showToast(isPartial ? `Cancelled ${cancelQty} of ${prodName} and restored stock` : `Cancelled all ${prodName} and restored stock`);
              close();
              refreshSummaryStrip();
              renderHistory(ctx, state);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
}

export async function renderDeliveries(ctx, state = { page: 1 }) {
  const { viewEl } = ctx;
  const res = await api.listDeliveries({ page: state.page, limit: 20 });
  const rows = res.data || [];
  viewEl.innerHTML = `
    <div class="card">
      <div class="card-header"><h2 class="card-title">Sold Orders — Customer Got Items?</h2></div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Customer</th><th>Transaction</th><th>Items</th><th>Status</th><th>Updated</th></tr></thead>
          <tbody>
            ${
              rows.length
                ? rows.map((d) => `<tr>
                    <td class="font-bold">${escapeHtml(d.customer_name)}</td>
                    <td class="mono text-sm">${escapeHtml(d.receipt_number)}</td>
                    <td class="text-sm">${(d.items || []).map((it) => `${escapeHtml(it.product_name)} × ${it.quantity}`).join(', ')}</td>
                    <td>${statusBadge(d.status)}</td>
                    <td class="mono text-sm">${formatDateTime(d.updated_at || d.created_at)}</td>
                  </tr>`).join('')
                : `<tr><td colspan="5" class="empty-state">No delivery requests yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderDeliveries(ctx, { page: Number(b.dataset.page) })));
}
