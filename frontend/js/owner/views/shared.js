import { api } from '../../services/api.js';

export const viewEl = document.getElementById('owner-view');
export const titleEl = document.getElementById('page-title');
export const userMetaEl = document.getElementById('user-meta');
export const profitPillEl = document.getElementById('profit-status-pill');

export let currentUser = null;
export function setCurrentUser(user) {
  currentUser = user;
}

let _navigate = () => {};
export function registerNavigate(fn) {
  _navigate = fn;
}
export function navigate(view, opts) {
  return _navigate(view, opts);
}

export async function refreshPendingRequestsBadge() {
  const badge = document.getElementById('pending-requests-badge');
  if (!badge) return;
  try {
    const res = await api.listProductRequests({ status: 'PENDING', limit: 1 });
    const count = Number(res.meta?.pagination?.total || 0);
    badge.textContent = String(count);
    badge.classList.toggle('hidden', count === 0);
  } catch {
    // silent
  }
}
