import { initDashboardHistory, performLogout, pushDashboardView, requireRole } from '../auth/auth.js';
import { ROLES, roleLabel } from '../config/config.js';
import { initTheme } from '../components/theme.js';
import { openNotificationsModal, refreshNotificationBadge } from '../components/notifications.js';
import { openProfileModal } from '../components/profile.js';
import { escapeHtml } from '../components/ui.js';
import { renderOverview } from './views/overview.js';
import { renderAlerts, renderAllStocks, renderMovements, renderProductOut } from './views/stockOps.js';
import { renderClosing, renderDeliveries, renderProcurements } from './views/orders.js';

initTheme();

const VALID_VIEWS = ['overview', 'procurements', 'deliveries', 'product-out', 'all-stocks', 'movements', 'alerts', 'closing'];
const VIEW_TITLES = {
  overview: 'Stock Manager Home',
  procurements: 'Buy Requests',
  deliveries: 'Sold Orders',
  'product-out': 'Stock Out',
  'all-stocks': 'All Stocks',
  movements: 'Stock History',
  alerts: 'Low Stock',
  closing: 'Daily Report',
};

let currentUser = null;
const viewEl = document.getElementById('manager-view');
const titleEl = document.getElementById('page-title');
const metaEl = document.getElementById('manager-meta');
const alertPillEl = document.getElementById('alert-summary-pill');
const sidebarEl = document.getElementById('sidebar');
const backdropEl = document.getElementById('sidebar-backdrop');

const ctx = { viewEl, alertPillEl, navigate };

document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
  sidebarEl?.classList.add('open');
  backdropEl?.classList.add('open');
});
backdropEl?.addEventListener('click', () => {
  sidebarEl?.classList.remove('open');
  backdropEl?.classList.remove('open');
});

document.getElementById('logout-btn')?.addEventListener('click', performLogout);
document.getElementById('notif-btn')?.addEventListener('click', () => openNotificationsModal());
document.getElementById('profile-btn')?.addEventListener('click', () => openProfileModal());

function setActiveNav(view) {
  document.querySelectorAll('#manager-nav .nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === view);
  });
  if (titleEl) titleEl.textContent = VIEW_TITLES[view] || 'Stock Manager';
}

document.querySelectorAll('#manager-nav .nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    if (!view) return;
    sidebarEl?.classList.remove('open');
    backdropEl?.classList.remove('open');
    navigate(view);
  });
});

async function navigate(view, { fromHistory = false, status = '' } = {}) {
  const safeView = VALID_VIEWS.includes(view) ? view : 'overview';
  setActiveNav(safeView);
  if (!fromHistory) pushDashboardView(safeView);
  viewEl.innerHTML = `<div class="empty-state"><p>Loading...</p></div>`;
  try {
    if (safeView === 'overview') await renderOverview(ctx);
    else if (safeView === 'procurements') await renderProcurements(ctx);
    else if (safeView === 'deliveries') await renderDeliveries(ctx);
    else if (safeView === 'product-out') await renderProductOut(ctx);
    else if (safeView === 'all-stocks') await renderAllStocks(ctx, status ? { search: '', category: '', packageSize: '', status } : undefined);
    else if (safeView === 'movements') await renderMovements(ctx);
    else if (safeView === 'alerts') await renderAlerts(ctx);
    else if (safeView === 'closing') await renderClosing(ctx);
  } catch (err) {
    viewEl.innerHTML = `<div class="status-banner error">${escapeHtml(err.message)}</div>`;
  }
}

// Bootstrap
(async function init() {
  currentUser = await requireRole([ROLES.SUPPLIER_MANAGER, ROLES.OWNER]);
  if (!currentUser) return;
  metaEl.textContent = `${roleLabel(currentUser.role)} • ${currentUser.full_name} (${currentUser.username})`;
  refreshNotificationBadge();
  const initialView = initDashboardHistory(VALID_VIEWS, 'overview', (v, opts) => navigate(v, opts));
  await navigate(initialView, { fromHistory: true });
})();
