import { initDashboardHistory, performLogout, pushDashboardView, requireRole } from '../auth/auth.js';
import { ROLES, roleLabel } from '../config/config.js';
import { initTheme } from '../components/theme.js';
import { openNotificationsModal, refreshNotificationBadge } from '../components/notifications.js';
import { openProfileModal } from '../components/profile.js';
import { escapeHtml } from '../components/ui.js';
import {
  refreshPendingRequestsBadge,
  registerNavigate,
  setCurrentUser,
  titleEl,
  userMetaEl,
  viewEl,
} from './views/shared.js';
import { renderOverview } from './views/overview.js';
import { renderProducts, renderUsers } from './views/catalog.js';
import { renderBorrowIds, renderCustomers, renderDebts, renderSales } from './views/salesCredit.js';
import { renderAuditLogs, renderDailyClosings, renderExpenses, renderReports, renderRequests } from './views/financeOps.js';
import { renderProcurements } from './views/procurements.js';

initTheme();

const VIEW_TITLES = {
  overview: 'Home',
  users: 'Staff',
  products: 'Available Items',
  procurements: 'Buy Stock',
  customers: 'Customers',
  'borrow-ids': 'Credit Purchase',
  sales: 'Sales List',
  debts: 'Debts',
  expenses: 'Expenses',
  requests: 'Cashier Requests',
  closings: 'Daily Reports',
  reports: 'Profit Reports',
  audit: 'Activity Log',
};

const sidebarEl = document.getElementById('sidebar');
const backdropEl = document.getElementById('sidebar-backdrop');

document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
  sidebarEl.classList.add('open');
  backdropEl.classList.add('open');
});
backdropEl?.addEventListener('click', () => {
  sidebarEl.classList.remove('open');
  backdropEl.classList.remove('open');
});

document.getElementById('logout-btn')?.addEventListener('click', performLogout);
document.getElementById('notif-btn')?.addEventListener('click', () => openNotificationsModal());
document.getElementById('profile-btn')?.addEventListener('click', () =>
  openProfileModal({
    onUpdated: (updated) => {
      setCurrentUser(updated);
      userMetaEl.textContent = `${roleLabel(updated.role)} • ${updated.full_name} (${updated.username})`;
    },
  })
);

document.querySelectorAll('#owner-nav .nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    if (!view) return;
    document.querySelectorAll('#owner-nav .nav-item').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    sidebarEl.classList.remove('open');
    backdropEl.classList.remove('open');
    navigate(view);
  });
});

function setLoading() {
  viewEl.innerHTML = '<div class="empty-state"><p>Loading...</p></div>';
}

function setError(err) {
  viewEl.innerHTML = `<div class="status-banner error">${escapeHtml(err.message || 'Failed to load data')}</div>`;
}

const OWNER_VALID_VIEWS = Object.keys(VIEW_TITLES);

async function navigate(view, { fromHistory = false, status = '' } = {}) {
  const safeView = OWNER_VALID_VIEWS.includes(view) ? view : 'overview';
  titleEl.textContent = VIEW_TITLES[safeView] || 'Owner Dashboard';
  document.querySelectorAll('#owner-nav .nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === safeView);
  });
  if (!fromHistory) pushDashboardView(safeView);
  setLoading();
  try {
    if (safeView === 'overview') await renderOverview();
    else if (safeView === 'users') await renderUsers();
    else if (safeView === 'products') await renderProducts({ page: 1, search: '', status, showInactive: false });
    else if (safeView === 'procurements') await renderProcurements();
    else if (safeView === 'customers') await renderCustomers();
    else if (safeView === 'borrow-ids') await renderBorrowIds();
    else if (safeView === 'sales') await renderSales();
    else if (safeView === 'debts') await renderDebts();
    else if (safeView === 'expenses') await renderExpenses();
    else if (safeView === 'requests') await renderRequests();
    else if (safeView === 'closings') await renderDailyClosings();
    else if (safeView === 'reports') await renderReports();
    else if (safeView === 'audit') await renderAuditLogs();
  } catch (err) {
    setError(err);
  }
}

registerNavigate(navigate);

// Bootstrap
(async function init() {
  const user = await requireRole([ROLES.OWNER]);
  if (!user) return;
  setCurrentUser(user);
  userMetaEl.textContent = `${roleLabel(user.role)} • ${user.full_name} (${user.username})`;
  refreshNotificationBadge();
  refreshPendingRequestsBadge();
  const initialView = initDashboardHistory(OWNER_VALID_VIEWS, 'overview', (v, opts) => navigate(v, opts));
  await navigate(initialView, { fromHistory: true });
})();
