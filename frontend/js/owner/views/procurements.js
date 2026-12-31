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
// 12. BUY STOCK / PURCHASE REQUESTS (Owner -> Store Keeper)
// ------------------------------------------------------------------
export async function renderProcurements(state = { page: 1, status: '' }) {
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
          const chosenLiterRaw = card.querySelector('.prc-liter-size')?.value || '';
          const chosenLiterVal = chosenLiterRaw && Number(chosenLiterRaw) > 0 ? Number(chosenLiterRaw) : null;
          const baseVariantLabel = pkgSize !== 1 && pkgLabelText ? `${unitVal} — ${pkgLabelText}` : `${unitVal} — Standard`;
          const variantLabel = chosenLiterVal ? `${unitVal} — ${chosenLiterVal} L (${pkgSize !== 1 && pkgLabelText ? pkgLabelText : 'Standard'})` : baseVariantLabel;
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

