export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatETB(amount) {
  const num = Number(amount || 0);
  return `ETB ${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

export function statusBadge(status) {
  const s = String(status || '').toUpperCase();
  const map = {
    COMPLETED: 'badge-success',
    PAID: 'badge-success',
    CONFIRMED: 'badge-success',
    DELIVERED: 'badge-success',
    SUBMITTED: 'badge-success',
    PRODUCT_IN: 'badge-success',
    SALE_CANCELLATION: 'badge-info',
    FULFILLED: 'badge-success',
    APPROVED: 'badge-info',
    READY_FOR_CUSTOMER: 'badge-info',
    PREPARING: 'badge-warning',
    PARTIAL: 'badge-warning',
    OPEN: 'badge-warning',
    PENDING: 'badge-warning',
    MISMATCH: 'badge-danger',
    REVOKED: 'badge-danger',
    SALE: 'badge-info',
    CANCELLED: 'badge-danger',
    REVERSED: 'badge-danger',
    PRODUCT_OUT: 'badge-danger',
    REJECTED: 'badge-danger',
    ACTIVE: 'badge-success',
    INACTIVE: 'badge-neutral',
    PARTIALLY_DELIVERED: 'badge-warning',
    NOT_DELIVERED: 'badge-danger',
    WRONG_ITEM: 'badge-danger',
    LOW_STOCK: 'badge-warning',
    OUT_OF_STOCK: 'badge-danger',
    NORMAL: 'badge-success',
  };
  const displayLabel = s === 'BORROW' ? 'CREDIT' : s.replace(/_/g, ' ');
  return `<span class="badge ${map[s] || 'badge-neutral'}">${escapeHtml(displayLabel)}</span>`;
}

let toastContainer = null;
function ensureToastContainer() {
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.className = 'toast-container';
    document.body.appendChild(toastContainer);
  }
  return toastContainer;
}

export function showToast(message, type = 'success', duration = 3500) {
  const container = ensureToastContainer();
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const iconMap = {
    success: 'check_circle',
    error: 'error',
    warning: 'warning',
  };
  toast.innerHTML = `
    <span class="material-symbols-outlined">${iconMap[type] || 'info'}</span>
    <div style="flex:1">${escapeHtml(message)}</div>
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, duration);
}

export function openModal({ title, bodyHtml, footerHtml = '', size = '', onMount = null }) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal ${size}" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3>${escapeHtml(title)}</h3>
        <button type="button" class="btn btn-icon btn-ghost" data-modal-close aria-label="Close">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;

  const close = () => overlay.remove();
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  overlay.querySelectorAll('[data-modal-close]').forEach((btn) => {
    btn.addEventListener('click', close);
  });

  document.body.appendChild(overlay);
  if (typeof onMount === 'function') onMount(overlay, close);
  return { overlay, close };
}

export function renderPaginationHtml(meta) {
  const p = meta?.pagination;
  if (!p || p.total === 0) return '';
  return `
    <div class="pagination">
      <span>Showing page <strong>${p.page}</strong> of <strong>${p.totalPages}</strong> (${p.total} records)</span>
      <div class="flex gap-2">
        <button type="button" class="btn btn-secondary btn-sm" data-page="${p.page - 1}" ${p.hasPrev ? '' : 'disabled'}>Previous</button>
        <button type="button" class="btn btn-secondary btn-sm" data-page="${p.page + 1}" ${p.hasNext ? '' : 'disabled'}>Next</button>
      </div>
    </div>
  `;
}

export function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      qs.set(k, String(v));
    }
  });
  const str = qs.toString();
  return str ? `?${str}` : '';
}
