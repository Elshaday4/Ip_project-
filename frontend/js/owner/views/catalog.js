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
// 2. USER MANAGEMENT
// ------------------------------------------------------------------
export async function renderUsers(state = { page: 1, search: '', role: '' }) {
  const res = await api.listUsers({ page: state.page, limit: 15, search: state.search, role: state.role });
  const users = res.data || [];

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="usr-search" class="form-control" style="width:240px" placeholder="Search users..." value="${escapeHtml(state.search)}" />
          <select id="usr-role" class="form-control" style="width:180px">
            <option value="">All Roles</option>
            <option value="OWNER" ${state.role === 'OWNER' ? 'selected' : ''}>Owner</option>
            <option value="CASHIER" ${state.role === 'CASHIER' ? 'selected' : ''}>Cashier</option>
            <option value="SUPPLIER_MANAGER" ${state.role === 'SUPPLIER_MANAGER' ? 'selected' : ''}>Stock Manager</option>
          </select>
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-user">
          <span class="material-symbols-outlined">person_add</span>Create Staff User
        </button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Contact</th><th>Status</th><th class="text-right">Actions</th></tr></thead>
          <tbody>
            ${
              users.length
                ? users
                    .map(
                      (u) => `
                  <tr>
                    <td class="font-semibold">${escapeHtml(u.full_name)}</td>
                    <td class="mono">${escapeHtml(u.username)}</td>
                    <td><span class="badge badge-info">${escapeHtml(u.role)}</span></td>
                    <td class="text-sm text-muted">${escapeHtml(u.phone || u.email || 'â€”')}</td>
                    <td>${statusBadge(u.is_active ? 'ACTIVE' : 'INACTIVE')}</td>
                    <td class="text-right">
                      ${
                        u.role === 'OWNER'
                          ? '<span class="text-sm text-muted">Owner</span>'
                          : `<div class="flex gap-2" style="justify-content:flex-end;align-items:center">
                               <button type="button" class="btn btn-secondary btn-sm" data-edit-user="${u.id}">Edit</button>
                               ${
                                 u.is_active
                                   ? `<button type="button" class="btn btn-danger btn-sm" data-deactivate-user="${u.id}">Deactivate</button>`
                                   : `<button type="button" class="btn btn-primary btn-sm" data-activate-user="${u.id}">Activate Again</button>`
                               }
                             </div>`
                      }
                    </td>
                  </tr>`
                    )
                    .join('')
                : `<tr><td colspan="6" class="empty-state">No users found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(res.meta)}
    </div>
  `;

  bindLiveSearch('usr-search', (q) => renderUsers({ ...state, page: 1, search: q }));
  document.getElementById('usr-role').addEventListener('change', (e) => renderUsers({ ...state, page: 1, role: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderUsers({ ...state, page: Number(b.dataset.page) })));

  document.getElementById('btn-add-user').addEventListener('click', () => openUserModal(null, () => renderUsers(state)));
  viewEl.querySelectorAll('[data-edit-user]').forEach((b) => {
    const user = users.find((u) => u.id === Number(b.dataset.editUser));
    b.addEventListener('click', () => openUserModal(user, () => renderUsers(state)));
  });
  viewEl.querySelectorAll('[data-deactivate-user]').forEach((b) => {
    const user = users.find((u) => u.id === Number(b.dataset.deactivateUser));
    b.addEventListener('click', () => {
      openModal({
        title: 'Confirm Staff Deactivation',
        bodyHtml: `<p class="mb-2">Are you sure you want to deactivate <strong>${escapeHtml(user.full_name)}</strong> (<span class="mono">${escapeHtml(user.username)}</span>)?</p>
          <p class="text-sm text-muted">They will not be able to log in until you click <strong>Activate Again</strong>. Their past records stay safe.</p>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-danger" id="confirm-deact-user-btn">Yes, Deactivate</button>`,
        onMount(overlay, close) {
          overlay.querySelector('#confirm-deact-user-btn').addEventListener('click', async () => {
            try {
              await api.deactivateUser(user.id);
              showToast(`${user.full_name} deactivated`);
              close();
              renderUsers(state);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });

  viewEl.querySelectorAll('[data-activate-user]').forEach((b) => {
    const user = users.find((u) => u.id === Number(b.dataset.activateUser));
    b.addEventListener('click', async () => {
      try {
        await api.updateUser(user.id, { is_active: true });
        showToast(`${user.full_name} is active again`);
        renderUsers(state);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function openUserModal(user, onSaved) {
  const isEdit = Boolean(user);
  openModal({
    title: isEdit ? `Edit User â€” ${user.username}` : 'Create Staff Account',
    bodyHtml: `
      <form id="user-form">
        <div class="form-group">
          <label class="form-label">Full Name *</label>
          <input name="full_name" class="form-control" required value="${escapeHtml(user?.full_name || '')}" />
        </div>
        ${
          isEdit
            ? ''
            : `<div class="form-group">
                <label class="form-label">Username * (at least 1 letter)</label>
                <input name="username" class="form-control" required minlength="3" pattern=".*[A-Za-z].*" title="Username must contain at least one letter" />
              </div>`
        }
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Role *</label>
            <select name="role" class="form-control" required>
              <option value="CASHIER" ${user?.role === 'CASHIER' ? 'selected' : ''}>Cashier</option>
              <option value="SUPPLIER_MANAGER" ${user?.role === 'SUPPLIER_MANAGER' ? 'selected' : ''}>Supplier Manager</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Phone</label>
            <input name="phone" class="form-control" value="${escapeHtml(user?.phone || '')}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Email</label>
          <input name="email" type="email" class="form-control" value="${escapeHtml(user?.email || '')}" />
        </div>
        <div class="form-group">
          <label class="form-label">${isEdit ? 'New Password (leave blank to keep)' : 'Password * (min 6 chars)'}</label>
          <input name="password" type="password" class="form-control" ${isEdit ? '' : 'required minlength="6"'} />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
      <button type="button" class="btn btn-primary" id="save-user-btn">${isEdit ? 'Save Changes' : 'Create User'}</button>
    `,
    onMount(overlay, close) {
      overlay.querySelector('#save-user-btn').addEventListener('click', async () => {
        const fd = new FormData(overlay.querySelector('#user-form'));
        const payload = {
          full_name: fd.get('full_name'),
          role: fd.get('role'),
          phone: fd.get('phone') || null,
          email: fd.get('email') || null,
        };
        if (!isEdit) {
          const uname = String(fd.get('username') || '').trim();
          if (uname.length < 3) {
            return showToast('Username must be at least 3 characters', 'warning');
          }
          if (!/[A-Za-z]/.test(uname)) {
            return showToast('Username must contain at least one letter', 'warning');
          }
          payload.username = uname;
        }
        const pwd = fd.get('password');
        if (pwd) payload.password = pwd;

        try {
          if (isEdit) await api.updateUser(user.id, payload);
          else await api.createUser(payload);
          showToast(isEdit ? 'User updated' : 'User created');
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
// 3. AVAILABLE ITEMS (with Deactivate confirmation & Activate Again)
// ------------------------------------------------------------------
export async function renderProducts(state = { page: 1, search: '', status: '', showInactive: false }) {
  const [res, varRes] = await Promise.all([
    api.listProducts({
      page: state.page,
      limit: 50,
      is_active: state.showInactive ? 'false' : 'true',
      search: state.search,
    }),
    api.listVariants({ limit: 500 }).catch(() => ({ data: [] })),
  ]);
  const variantsByProduct = new Map();
  for (const v of varRes.data || []) {
    if (!v.is_active) continue;
    const pid = Number(v.product_id);
    if (!variantsByProduct.has(pid)) variantsByProduct.set(pid, []);
    variantsByProduct.get(pid).push(v);
  }
  const enriched = (res.data || []).map((p) => {
    const vars = variantsByProduct.get(Number(p.id)) || [];
    const displayQty = vars.length
      ? vars.reduce((sum, v) => sum + Number(v.stock_quantity || 0), 0)
      : Number(p.stock_quantity || 0);
    const isLow = vars.length
      ? vars.some((v) => v.is_low_stock || v.is_out_of_stock)
      : Number(p.stock_quantity) <= Number(p.reorder_level);
    return { ...p, _displayQty: displayQty, _isLow: isLow };
  });
  let products = state.showInactive
    ? enriched.filter((p) => !p.is_active)
    : enriched.filter((p) => p.is_active && (p._displayQty > 0 || p._isLow));

  if (!state.showInactive && state.status === 'ACTIVE') {
    products = products.filter((p) => !p._isLow);
  } else if (!state.showInactive && state.status === 'LOW_STOCK') {
    products = products.filter((p) => p._isLow);
  }

  viewEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="prod-search" class="form-control" style="width:220px" placeholder="Search item name or ID..." value="${escapeHtml(state.search)}" />
          <select id="prod-status" class="form-control" style="width:160px">
            <option value="">Status</option>
            <option value="ACTIVE" ${state.status === 'ACTIVE' ? 'selected' : ''}>Active</option>
            <option value="LOW_STOCK" ${state.status === 'LOW_STOCK' ? 'selected' : ''}>Low Stock</option>
          </select>
          <label class="flex items-center gap-2 text-sm" style="cursor:pointer">
            <input type="checkbox" id="prod-show-inactive" ${state.showInactive ? 'checked' : ''} /> Show deactivated items
          </label>
        </div>
        <button type="button" class="btn btn-primary" id="btn-go-buy-stock">
          <span class="material-symbols-outlined">add_shopping_cart</span>Buy New Stock
        </button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Item ID</th><th>Name</th><th>Category</th><th class="text-right">Cost/Unit</th><th class="text-right">Sell Price</th><th class="text-right">In Stock</th><th>Status</th><th class="text-right">Actions</th></tr></thead>
          <tbody>
            ${
              products.length
                ? products
                    .map((p) => {
                      const isLow = Boolean(p._isLow);
                      return `
                    <tr>
                      <td class="mono">${escapeHtml(p.sku)}</td>
                      <td class="font-semibold">${escapeHtml(p.name)}</td>
                      <td>${escapeHtml(p.category)}</td>
                      <td class="text-right mono tabular">${formatETB(p.cost_price)}</td>
                      <td class="text-right mono tabular">${formatETB(p.selling_price)}</td>
                      <td class="text-right mono tabular ${isLow && p.is_active ? 'text-warning font-bold' : ''}">${p._displayQty} ${escapeHtml(p.unit)}</td>
                      <td>${p.is_active ? (isLow ? '<span class="badge badge-warning">LOW STOCK</span>' : statusBadge('ACTIVE')) : statusBadge('INACTIVE')}</td>
                      <td class="text-right">
                        <div class="flex gap-2" style="justify-content:flex-end;align-items:center">
                          ${
                            p.is_active
                              ? `<button type="button" class="btn btn-secondary btn-sm" data-edit-prod="${p.id}">Edit Price</button>
                                 <button type="button" class="btn btn-danger btn-sm" data-deact-prod="${p.id}">Deactivate</button>`
                              : `<button type="button" class="btn btn-primary btn-sm" data-react-prod="${p.id}">Activate Again</button>`
                          }
                        </div>
                      </td>
                    </tr>`;
                    })
                    .join('')
                : `<tr><td colspan="8" class="empty-state">${state.showInactive ? 'No deactivated items.' : 'No available items in stock right now. Use Buy Stock to request new items.'}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  bindLiveSearch('prod-search', (q) => renderProducts({ ...state, page: 1, search: q }));
  document.getElementById('prod-status').addEventListener('change', (e) => renderProducts({ ...state, page: 1, status: e.target.value }));
  document.getElementById('prod-show-inactive').addEventListener('change', (e) => renderProducts({ ...state, page: 1, showInactive: e.target.checked }));
  document.getElementById('btn-go-buy-stock').addEventListener('click', () => {
    document.querySelector('#owner-nav [data-view="procurements"]')?.click();
  });

  viewEl.querySelectorAll('[data-edit-prod]').forEach((b) => {
    const product = products.find((p) => p.id === Number(b.dataset.editProd));
    b.addEventListener('click', () => openProductModal(product, () => renderProducts(state)));
  });

  viewEl.querySelectorAll('[data-manage-vars]').forEach((b) => {
    const product = products.find((p) => p.id === Number(b.dataset.manageVars));
    b.addEventListener('click', () => openManageVariantsModal(product, () => renderProducts(state)));
  });

  // Deactivate WITH explicit confirmation modal identifying the product
  viewEl.querySelectorAll('[data-deact-prod]').forEach((b) => {
    const product = products.find((p) => p.id === Number(b.dataset.deactProd));
    b.addEventListener('click', () => {
      openModal({
        title: 'Confirm Deactivation',
        bodyHtml: `<p class="mb-2">Are you sure you want to deactivate <strong>${escapeHtml(product.name)}</strong> (<span class="mono">${escapeHtml(product.sku)}</span>)?</p>
          <p class="text-sm text-muted">Inactive items cannot be sold, but all past sales records stay safe. You can activate it again anytime.</p>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-danger" id="confirm-deact-btn">Yes, Deactivate</button>`,
        onMount(overlay, close) {
          overlay.querySelector('#confirm-deact-btn').addEventListener('click', async () => {
            try {
              await api.deactivateProduct(product.id);
              showToast(`${product.name} deactivated`);
              close();
              renderProducts(state);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });

  // Activate Again (reactivate without duplicating)
  viewEl.querySelectorAll('[data-react-prod]').forEach((b) => {
    const product = products.find((p) => p.id === Number(b.dataset.reactProd));
    b.addEventListener('click', async () => {
      try {
        await api.activateProduct(product.id);
        showToast(`${product.name} is active again`);
        renderProducts(state);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function openManageVariantsModal(product, onSaved) {
  async function loadAndRender() {
    const res = await api.listVariants({ product_id: product.id, limit: 100 });
    const variants = res.data || [];
    const totalVal = variants.filter((v) => v.is_active).reduce((s, v) => s + Number(v.stock_value || 0), 0);

    openModal({
      title: `Package Variants â€” ${product.name}`,
      size: 'modal-lg',
      bodyHtml: `
        <div class="flex justify-between items-center mb-3">
          <span class="text-sm text-muted">Each package size has independent stock, pricing, and a unique barcode.</span>
          <span class="badge badge-success mono">Total Stock Value: ${formatETB(totalVal)}</span>
        </div>
        <div class="table-wrap mb-4">
          <table class="data-table">
            <thead><tr><th>Package Variant</th><th>Barcode</th><th class="text-right">Qty</th><th class="text-right">Buy Price</th><th class="text-right">Sell Price</th><th class="text-right">Value</th><th>Status</th><th class="text-right">Action</th></tr></thead>
            <tbody>
              ${
                variants.length
                  ? variants.map((v) => `<tr>
                      <td class="font-semibold">${escapeHtml(v.package_label)}</td>
                      <td class="mono text-sm">${escapeHtml(v.barcode || 'â€”')}</td>
                      <td class="text-right mono">${v.stock_quantity} ${escapeHtml(v.package_type)}</td>
                      <td class="text-right mono">${formatETB(v.purchase_price)}</td>
                      <td class="text-right mono">${formatETB(v.selling_price)}</td>
                      <td class="text-right mono">${formatETB(v.stock_value)}</td>
                      <td>${!v.is_active ? statusBadge('INACTIVE') : statusBadge(v.stock_status || 'NORMAL')}</td>
                      <td class="text-right">
                        ${
                          v.is_active
                            ? `<button type="button" class="btn btn-danger btn-sm" data-var-deact="${v.id}">Deactivate</button>`
                            : `<button type="button" class="btn btn-primary btn-sm" data-var-act="${v.id}">Activate</button>`
                        }
                      </td>
                    </tr>`).join('')
                  : `<tr><td colspan="8" class="empty-state">No package variants yet. Add one below.</td></tr>`
              }
            </tbody>
          </table>
        </div>
        <h4 class="mb-2">+ Add New Package Variant</h4>
        <form id="new-var-form">
          <div class="form-row-3">
            <div class="form-group"><label class="form-label">Package Type *</label><input name="package_type" class="form-control" required placeholder="e.g. Carton, Single, Bag" value="Carton" /></div>
            <div class="form-group"><label class="form-label">Package Size *</label><input name="package_size_value" type="number" step="0.01" min="0.01" class="form-control" required placeholder="e.g. 5, 1, 500, 6" /></div>
            <div class="form-group"><label class="form-label">Size Unit *</label><input name="package_size_unit" class="form-control" required placeholder="e.g. Litres, ml, kg, units" /></div>
          </div>
          <div class="form-row-3">
            <div class="form-group"><label class="form-label">Units / Package</label><input name="units_per_package" type="number" step="1" min="1" class="form-control" value="1" /></div>
            <div class="form-group"><label class="form-label">Initial Stock (pkgs)</label><input name="stock_quantity" type="number" step="0.01" min="0" class="form-control" value="0" /></div>
            <div class="form-group"><label class="form-label">Barcode (auto if blank)</label><input name="barcode" class="form-control mono" placeholder="Auto-generated" /></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">Purchase Price / Pkg (ETB) *</label><input name="purchase_price" type="number" step="0.01" min="0" class="form-control" required value="${product.cost_price ?? 0}" /></div>
            <div class="form-group"><label class="form-label">Selling Price / Pkg (ETB) *</label><input name="selling_price" type="number" step="0.01" min="0" class="form-control" required value="${product.selling_price ?? 0}" /></div>
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Add Package Variant</button>
        </form>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Close</button>`,
      onMount(overlay, close) {
        overlay.querySelector('#new-var-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            const out = await api.createVariant({
              product_id: product.id,
              package_type: fd.get('package_type'),
              package_size_value: Number(fd.get('package_size_value')),
              package_size_unit: fd.get('package_size_unit'),
              units_per_package: Number(fd.get('units_per_package') || 1),
              stock_quantity: Number(fd.get('stock_quantity') || 0),
              purchase_price: Number(fd.get('purchase_price')),
              selling_price: Number(fd.get('selling_price')),
              barcode: fd.get('barcode') || undefined,
            });
            showToast(`Added ${out.data.package_label} (Barcode: ${out.data.barcode})`, 'success', 5000);
            close();
            if (onSaved) onSaved();
            loadAndRender();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        overlay.querySelectorAll('[data-var-deact]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await api.deactivateVariant(Number(btn.dataset.varDeact));
              showToast('Variant deactivated');
              close();
              loadAndRender();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
        overlay.querySelectorAll('[data-var-act]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await api.activateVariant(Number(btn.dataset.varAct));
              showToast('Variant activated');
              close();
              loadAndRender();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
      },
    });
  }
  loadAndRender().catch((err) => showToast(err.message, 'error'));
}

function openProductModal(product, onSaved) {
  const isEdit = Boolean(product);
  openModal({
    title: isEdit ? `Edit Product â€” ${product.sku}` : 'Add Product (ID Auto-Generated)',
    bodyHtml: `
      <form id="prod-form">
        ${
          isEdit
            ? `<div class="form-group"><label class="form-label">Product ID (Permanent)</label><input class="form-control mono" value="${escapeHtml(product.sku)}" disabled /></div>`
            : `<div class="status-banner success" style="font-size:12px">A unique permanent <strong>Product ID</strong> (e.g. <span class="mono">PRD-...</span>) will be generated automatically on save.</div>`
        }
        <div class="form-group"><label class="form-label">Product Name *</label><input name="name" class="form-control" required value="${escapeHtml(product?.name || '')}" /></div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Category *</label><input name="category" class="form-control" required value="${escapeHtml(product?.category || 'General')}" /></div>
          <div class="form-group"><label class="form-label">Unit</label><input name="unit" class="form-control" value="${escapeHtml(product?.unit || 'pcs')}" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">Purchase Cost (ETB) *</label><input name="cost_price" type="number" step="0.01" min="0" class="form-control" required value="${product?.cost_price ?? ''}" /></div>
          <div class="form-group"><label class="form-label">Selling Price (ETB) *</label><input name="selling_price" type="number" step="0.01" min="0" class="form-control" required value="${product?.selling_price ?? ''}" /></div>
        </div>
        <div class="form-group"><label class="form-label">Barcode (optional)</label><input name="barcode" class="form-control" value="${escapeHtml(product?.barcode || '')}" /></div>
        <div class="form-group"><label class="form-label">Description</label><textarea name="description" class="form-control" rows="2">${escapeHtml(product?.description || '')}</textarea></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
      <button type="button" class="btn btn-primary" id="save-prod-btn">${isEdit ? 'Save Changes' : 'Create Product'}</button>
    `,
    onMount(overlay, close) {
      overlay.querySelector('#save-prod-btn').addEventListener('click', async () => {
        const fd = new FormData(overlay.querySelector('#prod-form'));
        const payload = {
          barcode: fd.get('barcode') || null,
          name: fd.get('name'),
          category: fd.get('category'),
          unit: fd.get('unit') || 'pcs',
          cost_price: Number(fd.get('cost_price')),
          selling_price: Number(fd.get('selling_price')),
          reorder_level: Number(product?.reorder_level ?? 5),
          description: fd.get('description') || null,
        };
        try {
          if (isEdit) {
            await api.updateProduct(product.id, payload);
            showToast('Product updated');
          } else {
            const res = await api.createProduct(payload);
            showToast(`Product created! Generated Product ID: ${res.data.sku}`, 'success', 6000);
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

// ------------------------------------------------------------------
// 4. INVENTORY MONITORING
// ------------------------------------------------------------------
export async function renderInventory(state = { page: 1, movementType: '' }) {
  const [invRes, movRes] = await Promise.all([
    api.inventoryReport(),
    api.listMovements({ page: state.page, limit: 15, movement_type: state.movementType }),
  ]);
  const v = invRes.data.valuation;
  const movements = movRes.data || [];

  viewEl.innerHTML = `
    <div class="kpi-grid-4 mb-4">
      <div class="kpi-card"><span class="kpi-label">Active Products</span><div class="kpi-value">${v.total_products}</div></div>
      <div class="kpi-card"><span class="kpi-label">Total Stock Value (Cost)</span><div class="kpi-value">${formatETB(v.cost_value)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Retail Value</span><div class="kpi-value green">${formatETB(v.retail_value)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Low / Out of Stock</span><div class="kpi-value amber">${v.low_stock_count} / ${v.out_of_stock_count}</div></div>
    </div>

    <div class="card">
      <div class="toolbar">
        <h2 class="card-title">Stock Movement History</h2>
        <select id="mov-type" class="form-control" style="width:200px">
          <option value="">All Movement Types</option>
          <option value="PRODUCT_IN" ${state.movementType === 'PRODUCT_IN' ? 'selected' : ''}>Product IN</option>
          <option value="PRODUCT_OUT" ${state.movementType === 'PRODUCT_OUT' ? 'selected' : ''}>Product OUT</option>
          <option value="SALE" ${state.movementType === 'SALE' ? 'selected' : ''}>Sale</option>
          <option value="SALE_CANCELLATION" ${state.movementType === 'SALE_CANCELLATION' ? 'selected' : ''}>Sale Cancellation</option>
        </select>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Date</th><th>Type</th><th>Product</th><th class="text-right">Qty</th><th>Before &rarr; After</th><th>Supplier / Reason</th><th>By</th></tr></thead>
          <tbody>
            ${
              movements.length
                ? movements
                    .map(
                      (m) => `
                  <tr>
                    <td class="mono text-sm">${formatDate(m.movement_date)}</td>
                    <td>${statusBadge(m.movement_type)}</td>
                    <td class="font-semibold">${escapeHtml(m.product_name)}</td>
                    <td class="text-right mono tabular">${m.quantity}</td>
                    <td class="mono text-sm">${m.quantity_before} &rarr; ${m.quantity_after}</td>
                    <td class="text-sm text-muted">${escapeHtml(m.supplier_name || m.reason || 'â€”')}</td>
                    <td class="text-sm">${escapeHtml(m.performed_by_name)}</td>
                  </tr>`
                    )
                    .join('')
                : `<tr><td colspan="7" class="empty-state">No inventory movements found.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationHtml(movRes.meta)}
    </div>
  `;

  document.getElementById('mov-type').addEventListener('change', (e) => renderInventory({ page: 1, movementType: e.target.value }));
  viewEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => renderInventory({ ...state, page: Number(b.dataset.page) })));
}

