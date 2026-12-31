import { api } from '../../services/api.js';
import { PACKAGE_OPTIONS } from '../../config/config.js';
import { escapeHtml, formatETB, openModal, showToast } from '../../components/ui.js';
import { openPrintableReceipt } from '../../components/receipt.js';

let productsCache = [];
let customersCache = [];
let cart = []; // [{ product_id, name, unit_price, max_stock, unit, quantity }]
let isSubmittingSale = false;

function getProductPackageOptions(product) {
  const text = `${product.category || ''} ${product.name || ''} ${product.unit || ''} ${product.variant_label || ''}`.toLowerCase();
  const isLiquid = /\b(liquid|oil|drink|beverage|water|juice|milk|soda|litre|liter|l)\b/.test(text);
  const isSolid = /\b(sugar|flour|rice|pasta|grain|teff|salt|spice|solid|food|bean|lentil|snack|soap|detergent|kg|kilo|kilogram|quintal|sack|bag)\b/.test(text);

  const opts = [];
  if (product.variant_id && product.variant_label) {
    opts.push({ label: product.variant_label, size: 1 });
  } else {
    opts.push({ label: `Standard (1 ${product.unit || 'pcs'})`, size: 1 });
  }

  if (isLiquid) {
    opts.push(
      { label: '0.5 Liter (0.5 L)', size: 0.5 },
      { label: '1 Liter (1 L)', size: 1 },
      { label: '2 Liters (2 L)', size: 2 },
      { label: '3 Liters (3 L)', size: 3 },
      { label: '5 Liters (5 L)', size: 5 }
    );
    return opts;
  }

  if (isSolid) {
    opts.push(
      { label: '0.25 kg', size: 0.25 },
      { label: '0.5 kg', size: 0.5 },
      { label: '1 kg', size: 1 },
      { label: '2 kg', size: 2 },
      { label: '5 kg', size: 5 },
      { label: '10 kg', size: 10 },
      { label: '25 kg', size: 25 },
      { label: '50 kg', size: 50 }
    );
    return opts;
  }

  const byUnit = (PACKAGE_OPTIONS[product.unit] || []).filter((o) => !/dozen/i.test(o.label));
  if (byUnit.length) {
    return [...opts, ...byUnit];
  }
  return [
    ...opts,
    { label: 'Carton (6 units)', size: 6 },
    { label: 'Carton (12 units)', size: 12 },
    { label: 'Carton (24 units)', size: 24 },
  ];
}

function itemBaseQty(item) {
  return Math.round(Number(item.quantity) * Number(item.package_size || 1) * 1000) / 1000;
}

function cartTotal() {
  return Math.round((cart.reduce((a, i) => a + Number(i.unit_price) * itemBaseQty(i), 0) + Number.EPSILON) * 100) / 100;
}

function addToCart(product) {
  const maxStock = Number(product.stock_quantity);
  if (maxStock <= 0) {
    showToast(`${product.name} is out of stock`, 'warning');
    return;
  }
  const cartKey = product.variant_id ? `v_${product.variant_id}` : `p_${product.id}`;
  const existing = cart.find((c) => c.cart_key === cartKey);
  if (existing) {
    const nextBase = Math.round((existing.quantity + 1) * Number(existing.package_size || 1) * 1000) / 1000;
    if (nextBase > maxStock) {
      showToast(`Only ${maxStock} ${product.unit} available in stock`, 'warning');
      return;
    }
    existing.quantity += 1;
  } else {
    cart.push({
      cart_key: cartKey,
      product_id: product.product_id || product.id,
      variant_id: product.variant_id || null,
      variant_label: product.variant_label || null,
      barcode: product.barcode || null,
      name: product.variant_label ? `${product.name} — ${product.variant_label}` : product.name,
      unit_price: Number(product.selling_price),
      max_stock: maxStock,
      unit: product.unit || 'pcs',
      package_size: 1,
      package_label: product.variant_label || `Standard (1 ${product.unit || 'pcs'})`,
      package_options: product.variant_id
        ? [{ label: product.variant_label || 'Package', size: 1 }]
        : getProductPackageOptions(product),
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
      const baseQty = itemBaseQty(item);
      const subtotal = item.unit_price * baseQty;
      const pkgOpts = (item.package_options || [])
        .map(
          (o) =>
            `<option value="${o.size}" ${Number(o.size) === Number(item.package_size || 1) ? 'selected' : ''}>${escapeHtml(o.label)}</option>`
        )
        .join('');
      const rowKey = item.cart_key || `p_${item.product_id}`;
      return `
      <div class="cart-item" data-cart-row="${escapeHtml(rowKey)}" style="flex-direction:column;align-items:stretch;gap:8px">
        <div class="flex justify-between items-start gap-2">
          <div class="cart-item-info">
            <div class="cart-item-name">${escapeHtml(item.name)}</div>
            <div class="cart-item-calc" data-calc-for="${escapeHtml(rowKey)}">${formatETB(item.unit_price)} &times; ${baseQty} ${escapeHtml(item.unit)} = ${formatETB(subtotal)}</div>
          </div>
          <button type="button" class="qty-remove" data-rem="${escapeHtml(rowKey)}" aria-label="Remove">&times;</button>
        </div>
        <div class="flex justify-between items-center gap-2 flex-wrap">
          <select class="form-control text-sm" data-pkg-for="${escapeHtml(rowKey)}" style="width:auto;min-width:140px;padding:4px 8px;height:30px">
            ${pkgOpts}
          </select>
          <div class="qty-controls">
            <button type="button" class="btn btn-secondary btn-sm qty-step" data-dec="${escapeHtml(rowKey)}" aria-label="Decrease quantity" style="padding:2px 8px;min-width:28px">&minus;</button>
            <input type="number" class="qty-input" data-qty-for="${escapeHtml(rowKey)}" min="0.5" max="${item.max_stock}" step="any" value="${item.quantity}" aria-label="Quantity for ${escapeHtml(item.name)}" />
            <button type="button" class="btn btn-secondary btn-sm qty-step" data-inc="${escapeHtml(rowKey)}" aria-label="Increase quantity" style="padding:2px 8px;min-width:28px">+</button>
          </div>
        </div>
      </div>`;
    })
    .join('');

  totalEl.textContent = formatETB(cartTotal());
  sellBtn.disabled = cart.some((c) => itemBaseQty(c) <= 0 || itemBaseQty(c) > c.max_stock);

  const findCartItem = (key) => cart.find((c) => (c.cart_key || `p_${c.product_id}`) === key);

  listEl.querySelectorAll('[data-pkg-for]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const item = findCartItem(sel.dataset.pkgFor);
      if (!item) return;
      const newSize = Number(sel.value || 1);
      const nextBase = Math.round(item.quantity * newSize * 1000) / 1000;
      if (nextBase > item.max_stock) {
        showToast(`Only ${item.max_stock} ${item.unit} available in stock`, 'warning');
      }
      item.package_size = newSize;
      item.package_label = sel.options[sel.selectedIndex]?.text || '';
      updateCartUI();
    });
  });

  listEl.querySelectorAll('[data-dec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = findCartItem(btn.dataset.dec);
      if (!item) return;
      if (item.quantity <= 1) {
        showToast('Quantity cannot be less than 1. Use × to remove the item.', 'warning');
        return;
      }
      item.quantity = Math.max(1, item.quantity - 1);
      updateCartUI();
    });
  });

  listEl.querySelectorAll('[data-inc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = findCartItem(btn.dataset.inc);
      if (!item) return;
      const nextBase = Math.round((item.quantity + 1) * Number(item.package_size || 1) * 1000) / 1000;
      if (nextBase > item.max_stock) {
        showToast(`Only ${item.max_stock} ${item.unit} available for ${item.name}`, 'warning');
        return;
      }
      item.quantity += 1;
      updateCartUI();
    });
  });

  listEl.querySelectorAll('[data-qty-for]').forEach((input) => {
    input.addEventListener('input', () => {
      const key = input.dataset.qtyFor;
      const item = findCartItem(key);
      if (!item) return;
      const val = Number(input.value);
      const nextBase = Math.round(val * Number(item.package_size || 1) * 1000) / 1000;
      if (!Number.isFinite(val) || val <= 0) {
        input.style.borderColor = '#dc2626';
        sellBtn.disabled = true;
        return;
      }
      if (nextBase > item.max_stock) {
        input.style.borderColor = '#dc2626';
        showToast(`Only ${item.max_stock} ${item.unit} available for ${item.name}`, 'warning');
        sellBtn.disabled = true;
        return;
      }
      input.style.borderColor = '';
      item.quantity = val;
      const calcEl = listEl.querySelector(`[data-calc-for="${key}"]`);
      if (calcEl) {
        calcEl.textContent = `${formatETB(item.unit_price)} × ${nextBase} ${item.unit} = ${formatETB(item.unit_price * nextBase)}`;
      }
      totalEl.textContent = formatETB(cartTotal());
      const allValid = cart.every((c) => itemBaseQty(c) > 0 && itemBaseQty(c) <= c.max_stock);
      sellBtn.disabled = !allValid;
    });
  });

  listEl.querySelectorAll('[data-rem]').forEach((b) => {
    b.addEventListener('click', () => {
      cart = cart.filter((c) => (c.cart_key || `p_${c.product_id}`) !== b.dataset.rem);
      updateCartUI();
    });
  });
}

function openPaymentModal(ctx) {
  const { refreshSummaryStrip } = ctx;
  const total = cartTotal();
  let mode = 'CASH';
  let singleBorrowCustomerName = '';
  let splitCredit = {
    buyer_fan: '',
    buyer_name: '',
    buyer_phone: '',
    buyer_address: '',
    due_date: '',
  };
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
        <input id="sale-customer-name" class="form-control" placeholder="Walk-in Customer (or auto-filled from Credit ID)" />
      </div>

      <label class="form-label">Payment Method</label>
      <div class="payment-mode-grid mt-1">
        <button type="button" class="btn btn-primary" data-mode="CASH">CASH</button>
        <button type="button" class="btn btn-secondary" data-mode="BANK">BANK</button>
        <button type="button" class="btn btn-secondary" data-mode="BORROW">CREDIT</button>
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
            <div class="form-group">
              <label class="form-label">FAN / Credit Number (National ID — 16 digits) *</label>
              <input id="single-buyer-fan" class="form-control mono" inputmode="numeric" maxlength="16" required placeholder="Enter 16-digit FAN to auto-fill returning buyer..." />
              <div id="single-fan-status" class="text-sm mt-1"></div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Buyer Name *</label>
                <input id="single-buyer-name" class="form-control" required placeholder="Full name" value="${escapeHtml(custNameInput.value.trim())}" />
              </div>
              <div class="form-group">
                <label class="form-label">Phone Number *</label>
                <input id="single-buyer-phone" type="tel" class="form-control mono" required placeholder="e.g. 0911223344" />
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Buyer Address *</label>
                <input id="single-buyer-address" class="form-control" required placeholder="e.g. Bole, Addis Ababa" />
              </div>
              <div class="form-group">
                <label class="form-label">Due Date (optional)</label>
                <input id="single-due" type="date" class="form-control" />
              </div>
            </div>`;
          const fanInp = fieldsEl.querySelector('#single-buyer-fan');
          const fanStatus = fieldsEl.querySelector('#single-fan-status');
          const nameInp = fieldsEl.querySelector('#single-buyer-name');
          const phoneInp = fieldsEl.querySelector('#single-buyer-phone');
          const addrInp = fieldsEl.querySelector('#single-buyer-address');
          let lastLookedUpFan = '';
          fanInp?.addEventListener('input', async () => {
            const clean = fanInp.value.replace(/\D/g, '').slice(0, 16);
            fanInp.value = clean;
            if (clean.length < 16) {
              lastLookedUpFan = '';
              if (fanStatus) fanStatus.textContent = clean.length ? `${clean.length} / 16 digits` : '';
              return;
            }
            if (clean === lastLookedUpFan) return;
            lastLookedUpFan = clean;
            if (fanStatus) fanStatus.innerHTML = `<span class="text-muted">Checking FAN credit history...</span>`;
            try {
              const res = await api.lookupCreditByFan(clean);
              const d = res.data || {};
              if (d.found) {
                if (d.buyer_name && nameInp) {
                  nameInp.value = d.buyer_name;
                  if (!custNameInput.value.trim()) custNameInput.value = d.buyer_name;
                }
                if (d.buyer_phone && phoneInp) phoneInp.value = d.buyer_phone;
                if (d.buyer_address && addrInp) addrInp.value = d.buyer_address;
                if (fanStatus) {
                  fanStatus.innerHTML = `<span class="text-success font-semibold">✓ Returning credit buyer (${d.total_purchases} past purchase${d.total_purchases === 1 ? '' : 's'}) &bull; Previous balance owed: ${formatETB(d.total_owed)}</span>`;
                }
              } else if (fanStatus) {
                fanStatus.innerHTML = `<span class="text-muted">New credit buyer — enter Name, Phone, and Address below.</span>`;
              }
            } catch {
              if (fanStatus) fanStatus.textContent = '';
            }
          });
          return;
        }

        const hasSplitCredit = allocations.some((a) => a.method === 'BORROW');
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
                    <option value="BORROW" ${a.method === 'BORROW' ? 'selected' : ''}>CREDIT</option>
                  </select>
                </div>
                <div>
                  <label class="form-label">Amount (ETB)</label>
                  <input type="number" step="0.01" min="0.01" class="form-control alloc-amount" value="${a.amount}" />
                </div>
                <div>
                  ${
                    a.method === 'BORROW'
                      ? `<label class="form-label">Credit Buyer</label>
                         <div class="text-sm text-muted" style="padding:8px 0">Use the FAN credit form below &darr;</div>`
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
          ${
            hasSplitCredit
              ? `<div class="mt-4" style="border-top:1px solid var(--border);padding-top:14px">
                  <div class="form-group">
                    <label class="form-label">FAN / Credit Number (National ID — 16 digits) *</label>
                    <input id="split-buyer-fan" class="form-control mono" inputmode="numeric" maxlength="16" required placeholder="Enter 16-digit FAN to auto-fill returning buyer..." value="${escapeHtml(splitCredit.buyer_fan)}" />
                    <div id="split-fan-status" class="text-sm mt-1"></div>
                  </div>
                  <div class="form-row">
                    <div class="form-group">
                      <label class="form-label">Buyer Name *</label>
                      <input id="split-buyer-name" class="form-control" required placeholder="Full name" value="${escapeHtml(splitCredit.buyer_name || custNameInput.value.trim())}" />
                    </div>
                    <div class="form-group">
                      <label class="form-label">Phone Number *</label>
                      <input id="split-buyer-phone" type="tel" class="form-control mono" required placeholder="e.g. 0911223344" value="${escapeHtml(splitCredit.buyer_phone)}" />
                    </div>
                  </div>
                  <div class="form-row">
                    <div class="form-group">
                      <label class="form-label">Buyer Address *</label>
                      <input id="split-buyer-address" class="form-control" required placeholder="e.g. Bole, Addis Ababa" value="${escapeHtml(splitCredit.buyer_address)}" />
                    </div>
                    <div class="form-group">
                      <label class="form-label">Due Date (optional)</label>
                      <input id="split-due" type="date" class="form-control" value="${escapeHtml(splitCredit.due_date)}" />
                    </div>
                  </div>
                </div>`
              : ''
          }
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

        if (hasSplitCredit) {
          const sFan = fieldsEl.querySelector('#split-buyer-fan');
          const sStatus = fieldsEl.querySelector('#split-fan-status');
          const sName = fieldsEl.querySelector('#split-buyer-name');
          const sPhone = fieldsEl.querySelector('#split-buyer-phone');
          const sAddr = fieldsEl.querySelector('#split-buyer-address');
          const sDue = fieldsEl.querySelector('#split-due');
          if (sName?.value && !splitCredit.buyer_name) splitCredit.buyer_name = sName.value;
          sName?.addEventListener('input', () => { splitCredit.buyer_name = sName.value; });
          sPhone?.addEventListener('input', () => { splitCredit.buyer_phone = sPhone.value; });
          sAddr?.addEventListener('input', () => { splitCredit.buyer_address = sAddr.value; });
          sDue?.addEventListener('input', () => { splitCredit.due_date = sDue.value; });
          let lastSplitFan = '';
          sFan?.addEventListener('input', async () => {
            const clean = sFan.value.replace(/\D/g, '').slice(0, 16);
            sFan.value = clean;
            splitCredit.buyer_fan = clean;
            if (clean.length < 16) {
              lastSplitFan = '';
              if (sStatus) sStatus.textContent = clean.length ? `${clean.length} / 16 digits` : '';
              return;
            }
            if (clean === lastSplitFan) return;
            lastSplitFan = clean;
            if (sStatus) sStatus.innerHTML = `<span class="text-muted">Checking FAN credit history...</span>`;
            try {
              const res = await api.lookupCreditByFan(clean);
              const d = res.data || {};
              if (d.found) {
                if (d.buyer_name && sName) {
                  sName.value = d.buyer_name;
                  splitCredit.buyer_name = d.buyer_name;
                  if (!custNameInput.value.trim()) custNameInput.value = d.buyer_name;
                }
                if (d.buyer_phone && sPhone) {
                  sPhone.value = d.buyer_phone;
                  splitCredit.buyer_phone = d.buyer_phone;
                }
                if (d.buyer_address && sAddr) {
                  sAddr.value = d.buyer_address;
                  splitCredit.buyer_address = d.buyer_address;
                }
                if (sStatus) {
                  sStatus.innerHTML = `<span class="text-success font-semibold">✓ Returning credit buyer (${d.total_purchases} past purchase${d.total_purchases === 1 ? '' : 's'}) &bull; Previous balance owed: ${formatETB(d.total_owed)}</span>`;
                }
              } else if (sStatus) {
                sStatus.innerHTML = `<span class="text-muted">New credit buyer — enter Name, Phone, and Address below.</span>`;
              }
            } catch {
              if (sStatus) sStatus.textContent = '';
            }
          });
        }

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
          items: cart.map((c) => ({
            product_id: c.product_id,
            ...(c.variant_id ? { variant_id: c.variant_id } : {}),
            ...(c.barcode ? { barcode: c.barcode } : {}),
            quantity: itemBaseQty(c),
          })),
          payment_mode: mode,
          customer_name: custNameInput.value.trim() || singleBorrowCustomerName || null,
        };

        if (mode === 'BANK') {
          payload.reference_code = overlay.querySelector('#single-ref')?.value.trim() || null;
        } else if (mode === 'BORROW') {
          const bName = overlay.querySelector('#single-buyer-name')?.value.trim();
          const bPhone = overlay.querySelector('#single-buyer-phone')?.value.trim();
          const bAddress = overlay.querySelector('#single-buyer-address')?.value.trim();
          const bFan = (overlay.querySelector('#single-buyer-fan')?.value || '').replace(/\D/g, '');
          if (!bName || !bPhone || !bAddress || !bFan) {
            return showToast('Buyer Name, Phone Number, Address, and FAN are all required', 'warning');
          }
          if (!/^\d{16}$/.test(bFan)) {
            return showToast('FAN (National ID) must be exactly 16 digits', 'warning');
          }
          payload.buyer_name = bName;
          payload.buyer_phone = bPhone;
          payload.buyer_address = bAddress;
          payload.buyer_fan = bFan;
          payload.customer_name = bName;
          payload.due_date = overlay.querySelector('#single-due')?.value || null;
        } else if (mode === 'MULTIPLE') {
          const allocSum = Math.round(allocations.reduce((s, a) => s + Number(a.amount || 0), 0) * 100) / 100;
          if (allocSum !== total) {
            return showToast(`Payment allocations (${formatETB(allocSum)}) must equal sale total (${formatETB(total)})`, 'warning');
          }
          const hasCredit = allocations.some((a) => a.method === 'BORROW');
          if (hasCredit) {
            const bName = overlay.querySelector('#split-buyer-name')?.value.trim();
            const bPhone = overlay.querySelector('#split-buyer-phone')?.value.trim();
            const bAddress = overlay.querySelector('#split-buyer-address')?.value.trim();
            const bFan = (overlay.querySelector('#split-buyer-fan')?.value || '').replace(/\D/g, '');
            if (!bName || !bPhone || !bAddress || !bFan) {
              return showToast('Buyer Name, Phone Number, Address, and FAN are all required for credit', 'warning');
            }
            if (!/^\d{16}$/.test(bFan)) {
              return showToast('FAN (National ID) must be exactly 16 digits', 'warning');
            }
            payload.buyer_name = bName;
            payload.buyer_phone = bPhone;
            payload.buyer_address = bAddress;
            payload.buyer_fan = bFan;
            payload.customer_name = bName;
            payload.due_date = overlay.querySelector('#split-due')?.value || null;
          }
          payload.allocations = allocations.map((a) => ({
            method: a.method,
            amount: Number(a.amount),
            borrow_id: null,
            reference_code: a.reference_code || null,
          }));
        }

        isSubmittingSale = true;
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Processing...';

        try {
          const res = await api.createSale(payload);
          const createdSale = res.data;
          cart = [];
          showToast(`Sale complete! Receipt: ${createdSale.receipt_number}. Sent to Supplier Manager for handover.`);
          close();
          await refreshSummaryStrip();
          await renderPOS(ctx);
          openPrintableReceipt(createdSale);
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

export async function renderPOS(ctx) {
  const { viewEl } = ctx;
  const [varRes, prodRes, custRes] = await Promise.all([
    api.listVariants({ is_active: 'true', limit: 500 }).catch(() => ({ data: [] })),
    api.listProducts({ is_active: 'true', limit: 100 }),
    api.listCustomers({ is_active: 'true', limit: 100 }),
  ]);
  const variants = varRes.data || [];
  productsCache = prodRes.data || [];
  customersCache = custRes.data || [];

  const sellableItems = variants.length
    ? variants.map((v) => ({
        tile_key: `v_${v.id}`,
        id: v.product_id,
        product_id: v.product_id,
        variant_id: v.id,
        variant_label: v.package_label,
        name: v.product_name,
        sku: v.variant_code || v.product_sku,
        barcode: v.barcode,
        selling_price: v.selling_price,
        stock_quantity: v.stock_quantity,
        unit: v.package_type || 'units',
        category: v.category || '',
        is_low_stock: v.is_low_stock,
        is_out_of_stock: v.is_out_of_stock,
      }))
    : productsCache.map((p) => ({
        tile_key: `p_${p.id}`,
        id: p.id,
        product_id: p.id,
        variant_id: null,
        variant_label: null,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode,
        selling_price: p.selling_price,
        stock_quantity: p.stock_quantity,
        unit: p.unit || 'pcs',
        category: p.category || '',
        is_low_stock: p.is_low_stock,
        is_out_of_stock: Number(p.stock_quantity) <= 0,
      }));

  viewEl.innerHTML = `
    <div class="pos-grid">
      <div>
        <div class="card">
          <label class="form-label" for="pos-search">Search Product Name, Package Size, or Scan Barcode</label>
          <div class="input-with-icon mt-1">
            <span class="material-symbols-outlined left">search</span>
            <input id="pos-search" class="form-control" placeholder="Type product name (e.g. Cooking Oil) or scan barcode and press Enter..." />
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

  function openVariantPickerModal(group) {
    const itemsHtml = group.items
      .map((v) => {
        const qty = Number(v.stock_quantity);
        const isOut = qty <= 0;
        const isLow = !isOut && v.is_low_stock;
        return `
          <button type="button" class="product-tile" data-pick-key="${escapeHtml(v.tile_key)}" ${isOut ? 'disabled' : ''} style="width:100%;text-align:left;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:12px">
            <div>
              <div class="font-semibold">${escapeHtml(v.variant_label || 'Standard')}</div>
              <div class="text-sm ${isOut ? 'text-error' : isLow ? 'text-warning' : 'text-muted'}">${isOut ? 'Out of stock' : `Stock: ${qty} ${escapeHtml(v.unit)}`}</div>
            </div>
            <div class="mono font-bold" style="color:var(--success);font-size:15px">${formatETB(v.selling_price)}</div>
          </button>`;
      })
      .join('');

    openModal({
      title: `Select Option — ${group.name}`,
      size: 'modal-md',
      bodyHtml: `
        <p class="text-sm text-muted mb-3">Choose the exact size/liter to sell. Only that option&apos;s stock will decrease.</p>
        <div style="display:grid;gap:10px">${itemsHtml}</div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>`,
      onMount(overlay, close) {
        overlay.querySelectorAll('[data-pick-key]').forEach((btn) => {
          const picked = group.items.find((x) => x.tile_key === btn.dataset.pickKey);
          btn.addEventListener('click', () => {
            if (!picked) return;
            addToCart(picked);
            showToast(`Added ${picked.name}${picked.variant_label ? ` (${picked.variant_label})` : ''}`);
            close();
          });
        });
      },
    });
  }

  function paintTiles(query = '') {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? sellableItems.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.variant_label || '').toLowerCase().includes(q) ||
            (p.sku || '').toLowerCase().includes(q) ||
            (p.barcode || '').toLowerCase().includes(q)
        )
      : sellableItems;

    const tilesEl = document.getElementById('pos-tiles');
    if (!filtered.length) {
      tilesEl.innerHTML = `<div class="card" style="grid-column:1/-1"><div class="empty-state"><p>No matching products or variants found.</p></div></div>`;
      return;
    }

    // Group variants under their single product name (e.g. "sheger" shown ONCE even across categories)
    const groupsMap = new Map();
    for (const item of filtered) {
      const gKey = String(item.name || '').trim().toLowerCase() || String(item.product_id || item.id);
      if (!groupsMap.has(gKey)) {
        groupsMap.set(gKey, { key: gKey, product_id: item.product_id || item.id, name: item.name, items: [] });
      }
      groupsMap.get(gKey).items.push(item);
    }
    const groups = Array.from(groupsMap.values());

    tilesEl.innerHTML = groups
      .map((g) => {
        if (g.items.length === 1) {
          const p = g.items[0];
          const qty = Number(p.stock_quantity);
          const isOut = qty <= 0;
          const isLow = !isOut && p.is_low_stock;
          return `
          <button type="button" class="product-tile" data-add-group="${escapeHtml(g.key)}" ${isOut ? 'disabled' : ''}>
            <div class="product-tile-name">${escapeHtml(p.name)}</div>
            ${p.variant_label ? `<div class="text-sm text-muted" style="margin:2px 0">${escapeHtml(p.variant_label)}</div>` : ''}
            <div class="product-tile-meta">
              <span class="product-tile-price">${formatETB(p.selling_price)}</span>
              <span class="product-tile-stock ${isOut ? 'out' : isLow ? 'low' : ''}">${isOut ? 'Out of stock' : `Stock: ${qty} ${escapeHtml(p.unit)}`}</span>
            </div>
          </button>`;
        }

        const totalAvailableOptions = g.items.filter((x) => Number(x.stock_quantity) > 0).length;
        const allOut = totalAvailableOptions === 0;
        const prices = g.items.map((x) => Number(x.selling_price || 0));
        const minPrice = Math.min(...prices);
        const maxPrice = Math.max(...prices);
        const priceLabel = minPrice === maxPrice ? formatETB(minPrice) : `${formatETB(minPrice)} – ${formatETB(maxPrice)}`;
        const anyLow = g.items.some((x) => Number(x.stock_quantity) > 0 && x.is_low_stock);
        return `
        <button type="button" class="product-tile" data-add-group="${escapeHtml(g.key)}" ${allOut ? 'disabled' : ''}>
          <div class="product-tile-name">${escapeHtml(g.name)}</div>
          <div class="text-sm text-muted" style="margin:2px 0">${g.items.length} options &bull; Click to choose</div>
          <div class="product-tile-meta">
            <span class="product-tile-price">${priceLabel}</span>
            <span class="product-tile-stock ${allOut ? 'out' : anyLow ? 'low' : ''}">${allOut ? 'Out of stock' : `${totalAvailableOptions} in stock`}</span>
          </div>
        </button>`;
      })
      .join('');

    tilesEl.querySelectorAll('[data-add-group]').forEach((btn) => {
      const group = groupsMap.get(btn.dataset.addGroup);
      if (!group) return;
      btn.addEventListener('click', () => {
        if (group.items.length === 1) {
          addToCart(group.items[0]);
        } else {
          openVariantPickerModal(group);
        }
      });
    });
  }

  paintTiles();
  updateCartUI();

  const searchInput = document.getElementById('pos-search');
  searchInput.addEventListener('input', (e) => paintTiles(e.target.value));
  searchInput.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    const raw = searchInput.value.trim();
    if (!raw) return;
    const exactLocal = sellableItems.find((p) => p.barcode && p.barcode.toLowerCase() === raw.toLowerCase());
    if (exactLocal) {
      e.preventDefault();
      addToCart(exactLocal);
      searchInput.value = '';
      paintTiles('');
      showToast(`Added ${exactLocal.name}${exactLocal.variant_label ? ` (${exactLocal.variant_label})` : ''}`);
      return;
    }
    try {
      const res = await api.getVariantByBarcode(raw);
      if (res.data) {
        e.preventDefault();
        addToCart({
          id: res.data.product_id,
          product_id: res.data.product_id,
          variant_id: res.data.id,
          variant_label: res.data.package_label,
          name: res.data.product_name,
          barcode: res.data.barcode,
          selling_price: res.data.selling_price,
          stock_quantity: res.data.stock_quantity,
          unit: res.data.package_type || 'units',
        });
        searchInput.value = '';
        paintTiles('');
      }
    } catch {
      // leave normal filter results visible
    }
  });
  document.getElementById('btn-clear-cart').addEventListener('click', () => {
    cart = [];
    updateCartUI();
  });
  document.getElementById('btn-sell').addEventListener('click', () => {
    if (!cart.length) return;
    openPaymentModal(ctx);
  });
}
