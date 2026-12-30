import { api } from '../../services/api.js';
import { escapeHtml, formatDate, statusBadge } from '../../components/ui.js';

export async function renderOverview({ viewEl, alertPillEl, navigate }) {
  const [invRes, movRes] = await Promise.all([
    api.inventoryReport(),
    api.listMovements({ limit: 10 }),
  ]);
  const v = invRes.data.valuation;
  const movements = movRes.data || [];

  alertPillEl.textContent = `${v.low_stock_count} Low Stock • ${v.out_of_stock_count} Out`;
  alertPillEl.classList.toggle('hidden', v.low_stock_count === 0 && v.out_of_stock_count === 0);
  alertPillEl.style.cursor = 'pointer';
  alertPillEl.title = 'Open Low Stock Alerts';
  alertPillEl.onclick = () => navigate('alerts');

  viewEl.innerHTML = `
    <div class="kpi-grid-3 mb-4">
      <div class="kpi-card kpi-card-row clickable-card" data-sm-nav="all-stocks" title="Open All Stocks">
        <div><span class="kpi-label">Total Products</span><div class="kpi-value mt-1">${v.total_products} SKUs</div></div>
        <span class="kpi-icon"><span class="material-symbols-outlined">inventory_2</span></span>
      </div>
      <div class="kpi-card kpi-card-row clickable-card" data-sm-nav="alerts" title="Open Low Stock">
        <div><span class="kpi-label">Low-Stock Products</span><div class="kpi-value amber mt-1">${v.low_stock_count} Items</div></div>
        <span class="kpi-icon amber"><span class="material-symbols-outlined">warning</span></span>
      </div>
      <div class="kpi-card kpi-card-row clickable-card" data-sm-nav="all-stocks" data-sm-status="OUT" title="View Out of Stock Items">
        <div><span class="kpi-label">Out of Stock</span><div class="kpi-value red mt-1">${v.out_of_stock_count} Items</div></div>
        <span class="kpi-icon red"><span class="material-symbols-outlined">error</span></span>
      </div>
    </div>

    <div class="card clickable-card" data-sm-nav="movements" title="Open Full Stock History">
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

  viewEl.querySelectorAll('[data-sm-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = el.dataset.smNav;
      if (target) navigate(target, { status: el.dataset.smStatus || '' });
    });
  });
}
