import { api } from '../services/api.js';
import { initDashboardHistory, performLogout, pushDashboardView, requireRole } from '../auth/auth.js';
import { ROLES, roleLabel } from '../config/config.js';
import { initTheme } from '../components/theme.js';
import { openNotificationsModal, refreshNotificationBadge } from '../components/notifications.js';
import { openProfileModal } from '../components/profile.js';
import { escapeHtml, formatETB } from '../components/ui.js';
import { renderPOS } from './views/pos.js';
import { renderDeliveries, renderHistory } from './views/sales.js';
import { renderClosing, renderDebts } from './views/creditClosing.js';

initTheme();

const VALID_VIEWS = ['pos', 'history', 'deliveries', 'debts', 'closing'];
const VIEW_TITLES = {
  pos: 'Sell',
  history: 'Sales List',
  deliveries: 'Sold Orders',
  debts: 'Customers & Credit',
  closing: 'Daily Report',
};

let currentUser = null;
const viewEl = document.getElementById('cashier-view');
const titleEl = document.getElementById('page-title');
const metaEl = document.getElementById('cashier-meta');
const sidebarEl = document.getElementById('sidebar');
const backdropEl = document.getElementById('sidebar-backdrop');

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

const STRIP_LINKS = [
  ['strip-total', 'history', 'Open Sales List'],
  ['strip-collected', 'closing', 'Open Daily Report'],
  ['strip-credit', 'debts', 'Open Customers & Credit'],
  ['strip-count', 'history', 'Open Sales List'],
];
STRIP_LINKS.forEach(([id, target, title]) => {
  const card = document.getElementById(id)?.closest('.summary-strip-item');
  if (!card) return;
  card.classList.add('clickable-card');
  card.title = title;
  card.addEventListener('click', () => navigate(target));
});

function setActiveNav(view) {
  document.querySelectorAll('#cashier-nav .nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === view);
  });
  if (titleEl) titleEl.textContent = VIEW_TITLES[view] || 'Cashier';
}

document.querySelectorAll('#cashier-nav .nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    if (!view) return;
    sidebarEl?.classList.remove('open');
    backdropEl?.classList.remove('open');
    navigate(view);
  });
});

async function refreshSummaryStrip() {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const [res, closeRes] = await Promise.all([
      api.listSales({ startDate: today, endDate: today, limit: 100 }),
      api.previewDailyClosing({ date: today }).catch(() => null),
    ]);
    const sales = (res.data || []).filter((s) => s.status === 'COMPLETED');
    const total = sales.reduce((a, s) => a + Number(s.total_amount || 0), 0);
    const cash = sales.reduce((a, s) => a + Number(s.cash_amount || 0), 0);
    const bank = sales.reduce((a, s) => a + Number(s.bank_amount || 0), 0);
    const creditGross = sales.reduce((a, s) => a + Number(s.borrow_amount || 0), 0);
    const repaidToday = Number(closeRes?.data?.summary?.totals?.debt_repayments_total || 0);
    const creditNet = Math.max(0, creditGross - repaidToday);
    document.getElementById('strip-total').textContent = formatETB(total);
    document.getElementById('strip-collected').textContent = formatETB(cash + bank + repaidToday);
    document.getElementById('strip-credit').textContent = formatETB(creditNet);
    document.getElementById('strip-count').textContent = `${sales.length} Sales`;
  } catch {
    // silent
  }
}

const ctx = { viewEl, navigate, refreshSummaryStrip };

async function navigate(view, { fromHistory = false } = {}) {
  const safeView = VALID_VIEWS.includes(view) ? view : 'pos';
  setActiveNav(safeView);
  if (!fromHistory) pushDashboardView(safeView);
  viewEl.innerHTML = `<div class="empty-state"><p>Loading...</p></div>`;
  try {
    if (safeView === 'pos') await renderPOS(ctx);
    else if (safeView === 'history') await renderHistory(ctx);
    else if (safeView === 'deliveries') await renderDeliveries(ctx);
    else if (safeView === 'debts') await renderDebts(ctx);
    else if (safeView === 'closing') await renderClosing(ctx);
  } catch (err) {
    viewEl.innerHTML = `<div class="status-banner error">${escapeHtml(err.message)}</div>`;
  }
}

// Bootstrap
(async function init() {
  currentUser = await requireRole([ROLES.CASHIER, ROLES.OWNER]);
  if (!currentUser) return;
  metaEl.textContent = `${roleLabel(currentUser.role)} • ${currentUser.full_name} (${currentUser.username})`;
  refreshNotificationBadge();
  await refreshSummaryStrip();
  const initialView = initDashboardHistory(VALID_VIEWS, 'pos', (v, opts) => navigate(v, opts));
  await navigate(initialView, { fromHistory: true });
})();
