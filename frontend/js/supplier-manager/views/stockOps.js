import { api } from '../../services/api.js';
import {
  bindLiveSearch,
  escapeHtml,
  formatDate,
  formatETB,
  openModal,
  renderPaginationHtml,
  showToast,
  statusBadge,
} from '../../components/ui.js';

export async function renderProductOut({ viewEl }) {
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
          <h2 class="card-title">Stock Out (Damaged Products)</h2>
          <p class="card-subtitle">Select the exact package variant for a damaged product — only that variant&apos;s stock will decrease.</p>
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
          <div class="form-group"><label class="form-label">Damage Reason *</label><input name="reason" class="form-control" required placeholder="e.g. Broken container, Torn packaging, Water damage" /></div>
          <div class="form-group"><label class="form-label">Date</label><input name="movement_date" type="date" class="form-control" value="${new Date().toISOString().slice(0, 10)}" /></div>
        </div>
        <div class="form-group"><label class="form-label">Damage Details</label><textarea name="damage_or_expiry_details" class="form-control" rows="2" placeholder="Describe the damage..."></textarea></div>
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
      showToast('Damaged stock removed and variant stock deducted');
      renderProductOut({ viewEl });
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

export async function renderMovements({ viewEl }, state = { page: 1, movementType: '' }) {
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

  document.getElementById('mv-type').addEventListener('change', (e) => renderMovements({ viewEl }, { page: 1, movementType: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderMovements({ viewEl }, { ...state, page: Number(b.dataset.page) })));
}

export async function renderAllStocks({ viewEl }, state = { search: '', category: '', packageSize: '', status: '' }) {
  const [varRes, catRes] = await Promise.all([
    api.listVariants({
      limit: 500,
      search: state.search,
      category: state.category,
      package_size: state.packageSize,
    }),
    api.listCategories(),
  ]);
  let rows = varRes.data || [];
  const categories = catRes.data || [];

  if (state.status === 'LOW') rows = rows.filter((v) => v.is_active && v.is_low_stock);
  else if (state.status === 'OUT') rows = rows.filter((v) => v.is_active && v.is_out_of_stock);
  else if (state.status === 'NORMAL') rows = rows.filter((v) => v.is_active && !v.is_low_stock && !v.is_out_of_stock);
  else if (state.status === 'INACTIVE') rows = rows.filter((v) => !v.is_active);
  else rows = rows.filter((v) => v.is_active && Number(v.stock_quantity) > 0);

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

  bindLiveSearch('as-search', (q) => renderAllStocks({ viewEl }, { ...state, search: q }));
  document.getElementById('as-cat').addEventListener('change', (e) => renderAllStocks({ viewEl }, { ...state, category: e.target.value }));
  document.getElementById('as-pkg').addEventListener('change', (e) => renderAllStocks({ viewEl }, { ...state, packageSize: e.target.value.trim() }));
  document.getElementById('as-status').addEventListener('change', (e) => renderAllStocks({ viewEl }, { ...state, status: e.target.value }));
}

export async function renderAlerts({ viewEl }) {
  const res = await api.lowStockVariants();
  const items = res.data || [];
  viewEl.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Low Stock &amp; Out of Stock Alerts (${items.length})</h2>
          <p class="card-subtitle">Package variants automatically trigger Low Stock when &ge; 75% of starting/restock quantity is sold.</p>
        </div>
        ${
          items.length
            ? `<button type="button" class="btn btn-primary btn-sm" id="btn-notify-all-low">Notify Owner (All ${items.length})</button>`
            : ''
        }
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>SKU</th><th>Product</th><th>Package Variant</th><th>Category</th><th class="text-right">Stock</th><th class="text-right">Starting</th><th class="text-right">% Sold</th><th>Status</th><th class="text-right">Action</th></tr></thead>
          <tbody>
            ${
              items.length
                ? items.map((v) => {
                    const out = Number(v.stock_quantity) <= 0;
                    const name = v.product_name || v.name || '—';
                    const sku = v.product_sku || v.sku || '—';
                    const pkg = v.package_label || 'Standard';
                    return `<tr>
                      <td class="mono text-sm">${escapeHtml(sku)}</td>
                      <td class="font-semibold">${escapeHtml(name)}</td>
                      <td><span class="badge badge-info">${escapeHtml(pkg)}</span></td>
                      <td>${escapeHtml(v.category || '—')}</td>
                      <td class="text-right mono font-bold ${out ? 'text-error' : 'text-warning'}">${v.stock_quantity}</td>
                      <td class="text-right mono">${v.starting_stock ?? v.stock_quantity}</td>
                      <td class="text-right mono font-bold">${Number(v.percentage_sold || 0).toFixed(0)}%</td>
                      <td><span class="badge ${out ? 'badge-danger' : 'badge-warning'}">${out ? 'OUT OF STOCK' : 'LOW STOCK'}</span></td>
                      <td class="text-right">
                        <button type="button" class="btn btn-secondary btn-sm" data-notify-variant="${v.id}">Notify Owner</button>
                      </td>
                    </tr>`;
                  }).join('')
                : `<tr><td colspan="9" class="empty-state">All products are sufficiently stocked (&lt; 75% sold).</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-notify-all-low')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-notify-all-low');
    openModal({
      title: `Notify Owner — ${items.length} Low Stock Item${items.length === 1 ? '' : 's'}`,
      bodyHtml: `
        <p class="text-sm text-muted mb-3">Send a low-stock notification to the Owner listing all <strong>${items.length}</strong> low/out-of-stock package variants so they can buy new stock.</p>
        <div class="form-group">
          <label class="form-label">Optional Note for Owner</label>
          <textarea id="low-note-all" class="form-control" rows="2" placeholder="e.g. Urgent restock needed before tomorrow"></textarea>
        </div>`,
      footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="do-notify-all">Send Request</button>`,
      onMount(overlay, close) {
        overlay.querySelector('#do-notify-all').addEventListener('click', async () => {
          const note = overlay.querySelector('#low-note-all')?.value.trim() || '';
          if (btn) btn.disabled = true;
          try {
            await api.notifyOwnerLowStock({ note });
            showToast('Low-stock notification sent to Owner');
            close();
          } catch (err) {
            showToast(err.message, 'error');
          } finally {
            if (btn) btn.disabled = false;
          }
        });
      },
    });
  });

  viewEl.querySelectorAll('[data-notify-variant]').forEach((btn) => {
    const v = items.find((x) => Number(x.id) === Number(btn.dataset.notifyVariant));
    btn.addEventListener('click', () => {
      if (!v) return;
      const name = `${v.product_name || v.name || 'Item'} (${v.package_label || 'Standard'})`;
      openModal({
        title: `Notify Owner — ${name}`,
        bodyHtml: `
          <p class="text-sm text-muted mb-3">Current stock: <strong class="mono">${v.stock_quantity}</strong> / ${v.starting_stock ?? v.stock_quantity} (${Number(v.percentage_sold || 0).toFixed(0)}% sold).</p>
          <div class="form-group">
            <label class="form-label">Optional Note for Owner</label>
            <textarea id="low-note-one" class="form-control" rows="2" placeholder="e.g. Please order more cartons"></textarea>
          </div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="do-notify-one">Send Request</button>`,
        onMount(overlay, close) {
          overlay.querySelector('#do-notify-one').addEventListener('click', async () => {
            const note = overlay.querySelector('#low-note-one')?.value.trim() || '';
            btn.disabled = true;
            try {
              await api.notifyOwnerLowStock({ variant_id: v.id, note });
              showToast(`Sent low-stock request for ${name} to Owner`);
              btn.textContent = 'Sent ✓';
              close();
            } catch (err) {
              btn.disabled = false;
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
}
