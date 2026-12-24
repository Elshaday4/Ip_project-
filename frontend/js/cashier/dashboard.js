import { api } from '../services/api.js';
import { performLogout, requireRole } from '../auth/auth.js';
import { ROLES } from '../config/config.js';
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

let currentUser = null;
let productsCache = [];
let customersCache = [];
let cart = []; // [{ product_id, name, unit_price, max_stock, unit, quantity }]
let isSubmittingSale = false;

const viewEl = document.getElementById('cashier-view');
const metaEl = document.getElementById('cashier-meta');

document.getElementById('logout-btn')?.addEventListener('click', performLogout);
document.getElementById('notif-btn')?.addEventListener('click', () => openNotificationsModal());

document.querySelectorAll('#cashier-nav .role-nav-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#cashier-nav .role-nav-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    navigate(btn.dataset.view);
  });
});

async function refreshSummaryStrip() {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const res = await api.listSales({ startDate: today, endDate: today, limit: 100 });
    const sales = (res.data || []).filter((s) => s.status === 'COMPLETED');
    const total = sales.reduce((a, s) => a + Number(s.total_amount || 0), 0);
    const cash = sales.reduce((a, s) => a + Number(s.cash_amount || 0), 0);
    const bank = sales.reduce((a, s) => a + Number(s.bank_amount || 0), 0);
    const credit = sales.reduce((a, s) => a + Number(s.borrow_amount || 0), 0);
    document.getElementById('strip-total').textContent = formatETB(total);
    document.getElementById('strip-collected').textContent = formatETB(cash + bank);
    document.getElementById('strip-credit').textContent = formatETB(credit);
    document.getElementById('strip-count').textContent = `${sales.length} Sales`;
  } catch {
    // silent
  }
}

async function navigate(view) {
  viewEl.innerHTML = `<div class="empty-state"><p>Loading...</p></div>`;
  try {
    if (view === 'pos') await renderPOS();
    else if (view === 'history') await renderHistory();
    else if (view === 'deliveries') await renderDeliveries();
    else if (view === 'debts') await renderDebts();
    else if (view === 'requests') await renderRequests();
    else if (view === 'closing') await renderClosing();
  } catch (err) {
    viewEl.innerHTML = `<div class="status-banner error">${escapeHtml(err.message)}</div>`;
  }
}

// ------------------------------------------------------------------
// 1. POS REGISTER (Multi-product cart + Single Sell button + Payment Modal)
// ------------------------------------------------------------------
function cartTotal() {
  return Math.round((cart.reduce((a, i) => a + Number(i.unit_price) * Number(i.quantity), 0) + Number.EPSILON) * 100) / 100;
}

function addToCart(product) {
  const maxStock = Number(product.stock_quantity);
  if (maxStock <= 0) {
    showToast(`${product.name} is out of stock`, 'warning');
    return;
  }
  const existing = cart.find((c) => c.product_id === product.id);
  if (existing) {
    if (existing.quantity + 1 > maxStock) {
      showToast(`Only ${maxStock} ${product.unit} available in stock`, 'warning');
      return;
    }
    existing.quantity += 1;
  } else {
    cart.push({
      product_id: product.id,
      name: product.name,
      unit_price: Number(product.selling_price),
      max_stock: maxStock,
      unit: product.unit || 'pcs',
      quantity: 1,
    });
  }
  updateCartUI();
}

function updateCartUI() {
  const listEl = document.getElementById('cart-items');
  const totalEl = document.getElementById('cart-grand-total');
  const sellBtn = document.getElementById('btn-sell');
  if (!listEl || !totalEl || !sellBtn) return;

  if (!cart.length) {
    listEl.innerHTML = `<div class="empty-state" style="padding:24px 10px"><span class="material-symbols-outlined">shopping_cart</span><p>Click products to add them to the cart.</p></div>`;
    totalEl.textContent = formatETB(0);
    sellBtn.disabled = true;
    return;
  }

  listEl.innerHTML = cart
    .map((item) => {
      const subtotal = item.unit_price * item.quantity;
      return `
      <div class="cart-item" data-cart-row="${item.product_id}">
        <div class="cart-item-info">
          <div class="cart-item-name">${escapeHtml(item.name)}</div>
          <div class="cart-item-calc" data-calc-for="${item.product_id}">${formatETB(item.unit_price)} &times; ${item.quantity} = ${formatETB(subtotal)}</div>
        </div>
        <div class="qty-controls">
          <input type="number" class="qty-input" data-qty-for="${item.product_id}" min="0.01" max="${item.max_stock}" step="any" value="${item.quantity}" aria-label="Quantity for ${escapeHtml(item.name)}" />
          <button type="button" class="qty-remove" data-rem="${item.product_id}" aria-label="Remove">&times;</button>
        </div>
      </div>`;
    })
    .join('');

  totalEl.textContent = formatETB(cartTotal());
  sellBtn.disabled = false;

  // Direct manual quantity input (Feature #2)
  listEl.querySelectorAll('[data-qty-for]').forEach((input) => {
    input.addEventListener('input', () => {
      const pid = Number(input.dataset.qtyFor);
      const item = cart.find((c) => c.product_id === pid);
      if (!item) return;
      const val = Number(input.value);
      if (!Number.isFinite(val) || val <= 0) {
        input.style.borderColor = '#dc2626';
        sellBtn.disabled = true;
        return;
      }
      if (val > item.max_stock) {
        input.style.borderColor = '#dc2626';
        showToast(`Only ${item.max_stock} ${item.unit} available for ${item.name}`, 'warning');
        sellBtn.disabled = true;
        return;
      }
      input.style.borderColor = '';
      item.quantity = val;
      const calcEl = listEl.querySelector(`[data-calc-for="${pid}"]`);
      if (calcEl) {
        calcEl.textContent = `${formatETB(item.unit_price)} × ${item.quantity} = ${formatETB(item.unit_price * item.quantity)}`;
      }
      totalEl.textContent = formatETB(cartTotal());
      const allValid = cart.every((c) => c.quantity > 0 && c.quantity <= c.max_stock);
      sellBtn.disabled = !allValid;
    });
  });

  listEl.querySelectorAll('[data-rem]').forEach((b) => {
    b.addEventListener('click', () => {
      cart = cart.filter((c) => c.product_id !== Number(b.dataset.rem));
      updateCartUI();
    });
  });
}

async function renderPOS() {
  const [prodRes, custRes] = await Promise.all([
    api.listProducts({ is_active: 'true', limit: 100 }),
    api.listCustomers({ is_active: 'true', limit: 100 }),
  ]);
  productsCache = prodRes.data || [];
  customersCache = custRes.data || [];

  viewEl.innerHTML = `
    <div class="pos-grid">
      <div>
        <div class="card">
          <label class="form-label" for="pos-search">Search Product by Name, SKU, or Barcode</label>
          <div class="input-with-icon mt-1">
            <span class="material-symbols-outlined left">search</span>
            <input id="pos-search" class="form-control" placeholder="Type product name (e.g. Teff, Coffee, Sugar, Oil)..." />
          </div>
        </div>
        <div id="pos-tiles" class="product-tiles-grid"></div>
      </div>

      <aside class="cart-panel">
        <div class="flex justify-between items-center mb-4">
          <h2 class="card-title">Current Sale Cart</h2>
          <button type="button" class="btn btn-ghost btn-sm text-error" id="btn-clear-cart">Clear Cart</button>
        </div>
        <div id="cart-items" class="cart-items"></div>
        <div class="cart-summary">
          <div class="cart-total-row">
            <span>Total Amount</span>
            <span id="cart-grand-total" class="cart-total-value">ETB 0.00</span>
          </div>
        </div>
        <button type="button" id="btn-sell" class="btn btn-primary w-full" style="padding:13px;font-size:15px" disabled>
          <span class="material-symbols-outlined">receipt_long</span>
          Sell &amp; Collect Payment
        </button>
      </aside>
    </div>
  `;

  function paintTiles(query = '') {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? productsCache.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.sku || '').toLowerCase().includes(q) ||
            (p.barcode || '').toLowerCase().includes(q)
        )
      : productsCache;

    const tilesEl = document.getElementById('pos-tiles');
    if (!filtered.length) {
      tilesEl.innerHTML = `<div class="card" style="grid-column:1/-1"><div class="empty-state"><p>No matching products. You can submit a Product Request from the top menu.</p></div></div>`;
      return;
    }

    tilesEl.innerHTML = filtered
      .map((p) => {
        const qty = Number(p.stock_quantity);
        const isOut = qty <= 0;
        const isLow = !isOut && qty <= Number(p.reorder_level);
        return `
        <button type="button" class="product-tile" data-add-prod="${p.id}" ${isOut ? 'disabled' : ''}>
          <div class="product-tile-name">${escapeHtml(p.name)}</div>
          <div class="product-tile-meta">
            <span class="product-tile-price">${formatETB(p.selling_price)}</span>
            <span class="product-tile-stock ${isOut ? 'out' : isLow ? 'low' : ''}">${isOut ? 'Out of stock' : `Stock: ${qty}`}</span>
          </div>
        </button>`;
      })
      .join('');

    tilesEl.querySelectorAll('[data-add-prod]').forEach((btn) => {
      const p = productsCache.find((x) => x.id === Number(btn.dataset.addProd));
      btn.addEventListener('click', () => addToCart(p));
    });
  }

  paintTiles();
  updateCartUI();

  document.getElementById('pos-search').addEventListener('input', (e) => paintTiles(e.target.value));
  document.getElementById('btn-clear-cart').addEventListener('click', () => {
    cart = [];
    updateCartUI();
  });
  document.getElementById('btn-sell').addEventListener('click', () => {
    if (!cart.length) return;
    openPaymentModal();
  });
}

function openPaymentModal() {
  const total = cartTotal();
  let mode = 'CASH';
  let singleBorrowCustomerName = '';
  let allocations = [
    { method: 'CASH', amount: total, borrow_id: '', verified_customer: '', reference_code: '' },
  ];

  openModal({
    title: 'Complete Sale Payment',
    size: 'modal-lg',
    bodyHtml: `
      <div class="flex justify-between items-center mb-4">
        <span class="text-muted">Items in cart: <strong>${cart.length}</strong> product(s)</span>
        <span class="mono font-bold" style="font-size:22px;color:var(--success)">${formatETB(total)}</span>
      </div>

      <div class="form-group">
        <label class="form-label">Customer Name (shown on Delivery Order &amp; History)</label>
        <input id="sale-customer-name" class="form-control" placeholder="Walk-in Customer (or auto-filled from Borrow ID)" />
      </div>

      <label class="form-label">Payment Method</label>
      <div class="payment-mode-grid mt-1">
        <button type="button" class="btn btn-primary" data-mode="CASH">CASH</button>
        <button type="button" class="btn btn-secondary" data-mode="BANK">BANK</button>
        <button type="button" class="btn btn-secondary" data-mode="BORROW">BORROW</button>
        <button type="button" class="btn btn-secondary" data-mode="MULTIPLE">MULTIPLE (Split)</button>
      </div>

      <div id="payment-fields" class="mt-4"></div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
      <button type="button" class="btn btn-primary" id="confirm-sale-btn">Confirm Sale</button>
    `,
    onMount(overlay, close) {
      const fieldsEl = overlay.querySelector('#payment-fields');
      const confirmBtn = overlay.querySelector('#confirm-sale-btn');
      const custNameInput = overlay.querySelector('#sale-customer-name');

      function renderFields() {
        overlay.querySelectorAll('[data-mode]').forEach((b) => {
          b.className = `btn ${b.dataset.mode === mode ? 'btn-primary' : 'btn-secondary'}`;
        });

        if (mode === 'CASH') {
          fieldsEl.innerHTML = `<p class="text-sm text-muted">Full amount <strong>${formatETB(total)}</strong> will be collected in CASH.</p>`;
          return;
        }
        if (mode === 'BANK') {
          fieldsEl.innerHTML = `
            <div class="form-group">
              <label class="form-label">Bank / Transfer Reference Code</label>
              <input id="single-ref" class="form-control" placeholder="e.g. CBE-123456 or Telebirr ref" />
            </div>`;
          return;
        }
        if (mode === 'BORROW') {
          fieldsEl.innerHTML = `
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Owner-Issued Borrow ID *</label>
                <div class="flex gap-2">
                  <input id="single-borrow-id" class="form-control mono" placeholder="e.g. BRW-20261224-XXXXXX" />
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-verify-borrow">Verify</button>
                </div>
                <div id="single-borrow-status" class="text-sm mt-1"></div>
              </div>
              <div class="form-group">
                <label class="form-label">Due Date</label>
                <input id="single-due" type="date" class="form-control" />
              </div>
            </div>`;
          fieldsEl.querySelector('#btn-verify-borrow').addEventListener('click', async () => {
            const code = fieldsEl.querySelector('#single-borrow-id').value.trim().toUpperCase();
            const stEl = fieldsEl.querySelector('#single-borrow-status');
            if (!code) return showToast('Enter a Borrow ID to verify', 'warning');
            try {
              const res = await api.validateBorrowId(code);
              singleBorrowCustomerName = res.data.customer_name;
              if (!custNameInput.value.trim()) custNameInput.value = res.data.customer_name;
              stEl.innerHTML = `<span class="text-success font-semibold">✓ Eligible: ${escapeHtml(res.data.customer_name)} (Debt: ${formatETB(res.data.outstanding_debt)})</span>`;
            } catch (err) {
              singleBorrowCustomerName = '';
              stEl.innerHTML = `<span class="text-error">${escapeHtml(err.message)}</span>`;
            }
          });
          return;
        }

        // MULTIPLE split payment allocations (with Owner-issued Borrow ID per credit row)
        fieldsEl.innerHTML = `
          <div id="alloc-list">
            ${allocations
              .map(
                (a, idx) => `
              <div class="allocation-row" data-alloc-idx="${idx}">
                <div>
                  <label class="form-label">Method</label>
                  <select class="form-control alloc-method">
                    <option value="CASH" ${a.method === 'CASH' ? 'selected' : ''}>CASH</option>
                    <option value="BANK" ${a.method === 'BANK' ? 'selected' : ''}>BANK</option>
                    <option value="BORROW" ${a.method === 'BORROW' ? 'selected' : ''}>BORROW</option>
                  </select>
                </div>
                <div>
                  <label class="form-label">Amount (ETB)</label>
                  <input type="number" step="0.01" min="0.01" class="form-control alloc-amount" value="${a.amount}" />
                </div>
                <div>
                  ${
                    a.method === 'BORROW'
                      ? `<label class="form-label">Borrow ID *</label>
                         <div class="flex gap-1">
                           <input class="form-control mono alloc-borrow-id" value="${escapeHtml(a.borrow_id || '')}" placeholder="BRW-..." />
                           <button type="button" class="btn btn-secondary btn-sm alloc-verify-btn">Check</button>
                         </div>
                         <div class="text-sm alloc-cust-label">${a.verified_customer ? `<span class="text-success">✓ ${escapeHtml(a.verified_customer)}</span>` : ''}</div>`
                      : `<label class="form-label">Reference</label><input class="form-control alloc-ref" value="${escapeHtml(a.reference_code || '')}" placeholder="Optional" />`
                  }
                </div>
                <button type="button" class="btn btn-danger btn-sm alloc-rem">&times;</button>
              </div>`
              )
              .join('')}
          </div>
          <div class="flex justify-between items-center mt-2">
            <button type="button" class="btn btn-secondary btn-sm" id="add-alloc-btn">+ Add Split Row</button>
            <span id="alloc-sum" class="mono text-sm"></span>
          </div>
        `;

        function updateSum() {
          const sum = allocations.reduce((s, a) => s + Number(a.amount || 0), 0);
          const diff = Math.round((total - sum) * 100) / 100;
          const sumEl = fieldsEl.querySelector('#alloc-sum');
          sumEl.textContent = `Allocated: ${formatETB(sum)} ${diff === 0 ? '✓' : `(diff: ${formatETB(diff)})`}`;
          sumEl.className = `mono text-sm ${diff === 0 ? 'text-success font-bold' : 'text-error font-bold'}`;
        }
        updateSum();

        fieldsEl.querySelectorAll('.allocation-row').forEach((row) => {
          const idx = Number(row.dataset.allocIdx);
          row.querySelector('.alloc-method').addEventListener('change', (e) => {
            allocations[idx].method = e.target.value;
            renderFields();
          });
          row.querySelector('.alloc-amount').addEventListener('input', (e) => {
            allocations[idx].amount = Number(e.target.value || 0);
            updateSum();
          });
          row.querySelector('.alloc-borrow-id')?.addEventListener('input', (e) => {
            allocations[idx].borrow_id = e.target.value.trim().toUpperCase();
            allocations[idx].verified_customer = '';
          });
          row.querySelector('.alloc-verify-btn')?.addEventListener('click', async () => {
            const code = allocations[idx].borrow_id;
            const lbl = row.querySelector('.alloc-cust-label');
            if (!code) return showToast('Enter a Borrow ID', 'warning');
            try {
              const res = await api.validateBorrowId(code);
              allocations[idx].verified_customer = res.data.customer_name;
              if (!custNameInput.value.trim()) custNameInput.value = res.data.customer_name;
              lbl.innerHTML = `<span class="text-success">✓ ${escapeHtml(res.data.customer_name)}</span>`;
            } catch (err) {
              allocations[idx].verified_customer = '';
              lbl.innerHTML = `<span class="text-error">${escapeHtml(err.message)}</span>`;
            }
          });
          row.querySelector('.alloc-ref')?.addEventListener('input', (e) => {
            allocations[idx].reference_code = e.target.value;
          });
          row.querySelector('.alloc-rem').addEventListener('click', () => {
            if (allocations.length <= 2) {
              showToast('Multiple payment needs at least 2 rows', 'warning');
              return;
            }
            allocations.splice(idx, 1);
            renderFields();
          });
        });

        fieldsEl.querySelector('#add-alloc-btn').addEventListener('click', () => {
          allocations.push({ method: 'CASH', amount: 0, borrow_id: '', verified_customer: '', reference_code: '' });
          renderFields();
        });
      }

      overlay.querySelectorAll('[data-mode]').forEach((b) => {
        b.addEventListener('click', () => {
          mode = b.dataset.mode;
          if (mode === 'MULTIPLE') {
            const currentSum = allocations.reduce((s, a) => s + Number(a.amount || 0), 0);
            if (allocations.length < 2 || Math.abs(currentSum - total) > 0.009) {
              const half = Math.round((total / 2) * 100) / 100;
              allocations = [
                { method: 'CASH', amount: half, borrow_id: '', verified_customer: '', reference_code: '' },
                { method: 'BANK', amount: Math.round((total - half) * 100) / 100, borrow_id: '', verified_customer: '', reference_code: '' },
              ];
            }
          }
          renderFields();
        });
      });

      renderFields();

      confirmBtn.addEventListener('click', async () => {
        if (isSubmittingSale) return;
        const payload = {
          items: cart.map((c) => ({ product_id: c.product_id, quantity: c.quantity })),
          payment_mode: mode,
          customer_name: custNameInput.value.trim() || singleBorrowCustomerName || null,
        };

        if (mode === 'BANK') {
          payload.reference_code = overlay.querySelector('#single-ref')?.value.trim() || null;
        } else if (mode === 'BORROW') {
          const bid = overlay.querySelector('#single-borrow-id')?.value.trim().toUpperCase();
          if (!bid) return showToast('Please enter a valid Owner-issued Borrow ID', 'warning');
          payload.borrow_id = bid;
          payload.due_date = overlay.querySelector('#single-due')?.value || null;
        } else if (mode === 'MULTIPLE') {
          const allocSum = Math.round(allocations.reduce((s, a) => s + Number(a.amount || 0), 0) * 100) / 100;
          if (allocSum !== total) {
            return showToast(`Payment allocations (${formatETB(allocSum)}) must equal sale total (${formatETB(total)})`, 'warning');
          }
          for (const a of allocations) {
            if (a.method === 'BORROW' && !a.borrow_id) {
              return showToast('Please enter an Owner-issued Borrow ID for every BORROW allocation', 'warning');
            }
          }
          payload.allocations = allocations.map((a) => ({
            method: a.method,
            amount: Number(a.amount),
            borrow_id: a.method === 'BORROW' ? a.borrow_id : null,
            reference_code: a.reference_code || null,
          }));
        }

        isSubmittingSale = true;
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Processing...';

        try {
          const res = await api.createSale(payload);
          cart = [];
          showToast(`Sale complete! Receipt: ${res.data.receipt_number}. Sent to Supplier Manager for handover.`);
          close();
          await refreshSummaryStrip();
          await renderPOS();
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          isSubmittingSale = false;
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Confirm Sale';
        }
      });
    },
  });
}

// ------------------------------------------------------------------
// 2. SALES HISTORY & SELF-CANCELLATION
// ------------------------------------------------------------------
async function renderHistory(state = { page: 1, search: '' }) {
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
                      return `
                  <tr style="${isFirst ? 'border-top:2px solid var(--border-strong)' : ''}">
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
                        isFirst && i.sale_status === 'COMPLETED'
                          ? `<button type="button" class="btn btn-danger btn-sm" data-cancel="${i.sale_id}">Cancel Tx</button>`
                          : ''
                      }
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

  document.getElementById('his-search').addEventListener('change', (e) => renderHistory({ page: 1, search: e.target.value.trim() }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderHistory({ ...state, page: Number(b.dataset.page) })));
  viewEl.querySelectorAll('[data-cancel]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = Number(b.dataset.cancel);
      openModal({
        title: 'Cancel My Sale',
        bodyHtml: `
          <p class="text-sm text-muted mb-4">Stock will be restored and linked Borrow balances will be reversed automatically.</p>
          <div class="form-group">
            <label class="form-label">Reason for Cancellation *</label>
            <textarea id="cashier-cancel-reason" class="form-control" rows="3" placeholder="Mandatory reason..."></textarea>
          </div>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Back</button><button type="button" class="btn btn-danger" id="do-cancel">Cancel Sale</button>`,
        onMount(overlay, close) {
          overlay.querySelector('#do-cancel').addEventListener('click', async () => {
            const reason = overlay.querySelector('#cashier-cancel-reason').value.trim();
            if (!reason) return showToast('Reason is required', 'warning');
            try {
              await api.cancelSale(id, reason);
              showToast('Sale cancelled and stock restored');
              close();
              refreshSummaryStrip();
              renderHistory(state);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
}

// ------------------------------------------------------------------
// 2b. DELIVERY STATUS (Cashier monitors Supplier Manager handover)
// ------------------------------------------------------------------
async function renderDeliveries(state = { page: 1 }) {
  const res = await api.listDeliveries({ page: state.page, limit: 20 });
  const rows = res.data || [];
  viewEl.innerHTML = `
    <div class="card">
      <div class="card-header"><h2 class="card-title">Customer Order Deliveries</h2></div>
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
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderDeliveries({ page: Number(b.dataset.page) })));
}

// ------------------------------------------------------------------
// 3. CUSTOMERS & BORROW / REPAYMENTS
// ------------------------------------------------------------------
async function renderDebts() {
  const [custRes, debtRes] = await Promise.all([
    api.listCustomers({ limit: 50 }),
    api.listDebts({ limit: 50 }),
  ]);
  const debts = debtRes.data || [];
  const customers = custRes.data || [];

  viewEl.innerHTML = `
    <div class="card mb-4">
      <div class="toolbar">
        <h2 class="card-title">Active Borrow Records</h2>
        <button type="button" class="btn btn-primary btn-sm" id="btn-new-cust">+ Add Customer</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Borrow ID</th><th>Customer</th><th class="text-right">Principal</th><th class="text-right">Paid</th><th class="text-right">Outstanding</th><th>Status</th><th class="text-right">Action</th></tr></thead>
          <tbody>
            ${
              debts.length
                ? debts.map((d) => `<tr>
                    <td class="mono font-semibold">${escapeHtml(d.borrow_id)}</td>
                    <td>${escapeHtml(d.customer_name)}</td>
                    <td class="text-right mono">${formatETB(d.principal_amount)}</td>
                    <td class="text-right mono text-success">${formatETB(d.amount_paid)}</td>
                    <td class="text-right mono text-warning font-bold">${formatETB(d.outstanding_balance)}</td>
                    <td>${statusBadge(d.status)}</td>
                    <td class="text-right">${d.status === 'OPEN' || d.status === 'PARTIAL' ? `<button type="button" class="btn btn-primary btn-sm" data-repay="${d.id}">Repay</button>` : ''}</td>
                  </tr>`).join('')
                : `<tr><td colspan="7" class="empty-state">No borrow records yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2 class="card-title">Customers (${customers.length})</h2></div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Name</th><th>Phone</th><th>Address</th></tr></thead>
          <tbody>${customers.map((c) => `<tr><td class="font-semibold">${escapeHtml(c.full_name)}</td><td class="mono">${escapeHtml(c.phone || '—')}</td><td>${escapeHtml(c.address || '—')}</td></tr>`).join('')}</tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-new-cust').addEventListener('click', () => {
    openModal({
      title: 'Add Customer',
      bodyHtml: `<form id="new-cust-form">
        <div class="form-group"><label class="form-label">Full Name *</label><input name="full_name" class="form-control" required /></div>
        <div class="form-group"><label class="form-label">Phone</label><input name="phone" class="form-control" /></div>
        <div class="form-group"><label class="form-label">Address</label><input name="address" class="form-control" /></div>
      </form>`,
      footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="save-c">Save</button>`,
      onMount(overlay, close) {
        overlay.querySelector('#save-c').addEventListener('click', async () => {
          const fd = new FormData(overlay.querySelector('#new-cust-form'));
          try {
            await api.createCustomer({ full_name: fd.get('full_name'), phone: fd.get('phone') || null, address: fd.get('address') || null });
            showToast('Customer added');
            close();
            renderDebts();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  viewEl.querySelectorAll('[data-repay]').forEach((b) => {
    const debt = debts.find((d) => d.id === Number(b.dataset.repay));
    b.addEventListener('click', () => {
      openModal({
        title: `Repay ${debt.borrow_id}`,
        bodyHtml: `<form id="rep-f">
          <p class="text-sm text-muted mb-3">Outstanding: <strong class="mono">${formatETB(debt.outstanding_balance)}</strong></p>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Amount *</label><input name="amount" type="number" step="0.01" min="0.01" max="${debt.outstanding_balance}" class="form-control" required value="${debt.outstanding_balance}" /></div>
            <div class="form-group"><label class="form-label">Method *</label><select name="method" class="form-control"><option value="CASH">CASH</option><option value="BANK">BANK</option></select></div>
          </div>
          <div class="form-group"><label class="form-label">Reference</label><input name="reference_code" class="form-control" /></div>
        </form>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="do-rep">Submit</button>`,
        onMount(overlay, close) {
          overlay.querySelector('#do-rep').addEventListener('click', async () => {
            const fd = new FormData(overlay.querySelector('#rep-f'));
            try {
              await api.addRepayment(debt.id, { amount: Number(fd.get('amount')), method: fd.get('method'), reference_code: fd.get('reference_code') || null });
              showToast('Repayment recorded');
              close();
              renderDebts();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
}

// ------------------------------------------------------------------
// 4. PRODUCT REQUESTS
// ------------------------------------------------------------------
async function renderRequests() {
  const res = await api.listProductRequests({ limit: 30 });
  const items = res.data || [];
  viewEl.innerHTML = `
    <div class="card mb-4">
      <h2 class="card-title mb-4">Request Unavailable Product</h2>
      <form id="req-form" class="form-row-3">
        <div class="form-group"><label class="form-label">Product Name *</label><input name="product_name" class="form-control" required placeholder="e.g. Brown Sugar 1kg" /></div>
        <div class="form-group"><label class="form-label">Quantity</label><input name="requested_quantity" type="number" step="1" min="1" class="form-control" value="10" /></div>
        <div class="form-group"><label class="form-label">Notes</label><input name="notes" class="form-control" placeholder="Customer asked for..." /></div>
        <div style="grid-column:1/-1"><button type="submit" class="btn btn-primary">Submit Request</button></div>
      </form>
    </div>

    <div class="card">
      <h2 class="card-title mb-4">My Submitted Requests</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Product</th><th>Qty</th><th>Status</th><th>Notes</th></tr></thead>
          <tbody>
            ${items.length ? items.map((r) => `<tr><td class="mono text-sm">${formatDate(r.created_at)}</td><td class="font-semibold">${escapeHtml(r.product_name)}</td><td class="mono">${r.requested_quantity} ${escapeHtml(r.unit)}</td><td>${statusBadge(r.status)}</td><td class="text-sm text-muted">${escapeHtml(r.notes || '—')}</td></tr>`).join('') : `<tr><td colspan="5" class="empty-state">No requests submitted yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('req-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api.createProductRequest({
        product_name: fd.get('product_name'),
        requested_quantity: Number(fd.get('requested_quantity') || 1),
        notes: fd.get('notes') || null,
      });
      showToast('Product request submitted');
      renderRequests();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ------------------------------------------------------------------
// 5. DAILY CLOSING SUMMARY
// ------------------------------------------------------------------
async function renderClosing() {
  const res = await api.previewDailyClosing();
  const { closing_date, already_submitted, existing_submission, summary } = res.data;
  const t = summary.totals;

  viewEl.innerHTML = `
    <div class="card mb-4">
      <div class="toolbar" style="margin-bottom:0">
        <div>
          <h2 class="card-title">Daily Closing Report — ${escapeHtml(closing_date)}</h2>
          <p class="card-subtitle">${already_submitted ? `Already submitted as ${escapeHtml(existing_submission.closing_code)}` : 'Review today’s transactions and submit to the Owner.'}</p>
        </div>
        <div class="flex gap-2">
          ${
            already_submitted
              ? `<button type="button" class="btn btn-secondary" id="btn-dl-my-closing">Download CSV</button>`
              : `<button type="button" class="btn btn-primary" id="btn-submit-closing">Submit to Owner</button>`
          }
        </div>
      </div>
    </div>
    <div class="kpi-grid-4 mb-4">
      <div class="kpi-card"><span class="kpi-label">Total Active Sales</span><div class="kpi-value green">${formatETB(t.total_sales)}</div><span class="kpi-hint">${t.completed_count} completed / ${t.cancelled_count} cancelled</span></div>
      <div class="kpi-card"><span class="kpi-label">Cash Sales</span><div class="kpi-value">${formatETB(t.cash_sales)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Bank Sales</span><div class="kpi-value">${formatETB(t.bank_sales)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Borrow Sales</span><div class="kpi-value amber">${formatETB(t.borrow_sales)}</div><span class="kpi-hint">Repayments: ${formatETB(t.debt_repayments_total)}</span></div>
    </div>
    <div class="card">
      <h3 class="card-title mb-3">Products Sold Today (${(summary.products_sold || []).length})</h3>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Receipt</th><th>Product ID</th><th>Product</th><th class="text-right">Qty</th><th class="text-right">Subtotal</th></tr></thead>
          <tbody>
            ${
              (summary.products_sold || []).length
                ? summary.products_sold.map((p) => `<tr><td class="mono">${escapeHtml(p.receipt_number)}</td><td class="mono text-sm">${escapeHtml(p.product_sku || '—')}</td><td>${escapeHtml(p.product_name)}</td><td class="text-right mono">${p.quantity}</td><td class="text-right mono">${formatETB(p.subtotal)}</td></tr>`).join('')
                : `<tr><td colspan="5" class="empty-state">No products sold today.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-submit-closing')?.addEventListener('click', async () => {
    try {
      await api.submitDailyClosing({ closing_date });
      showToast('Daily closing submitted to Owner');
      renderClosing();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-dl-my-closing')?.addEventListener('click', async () => {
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
  currentUser = await requireRole([ROLES.CASHIER, ROLES.OWNER]);
  if (!currentUser) return;
  metaEl.textContent = `${currentUser.role} • ${currentUser.full_name} (${currentUser.username})`;
  refreshNotificationBadge();
  await refreshSummaryStrip();
  await renderPOS();
})();
