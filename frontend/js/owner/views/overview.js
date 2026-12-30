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
// 1. OVERVIEW
// ------------------------------------------------------------------
export async function renderOverview() {
  const [dashRes, salesRes] = await Promise.all([
    api.dashboardReport(),
    api.listSales({ limit: 6 }),
  ]);
  const d = dashRes.data;
  const recentSales = salesRes.data || [];
  const netProfit = Number(d.profitability?.net_profit || 0);

  profitPillEl.textContent = netProfit >= 0 ? 'Status: Profit' : 'Status: Loss';
  profitPillEl.className = `badge ${netProfit >= 0 ? 'badge-success' : 'badge-danger'} clickable-card`;
  profitPillEl.title = 'Open Profit Reports';
  profitPillEl.onclick = () => navigate('reports');
  profitPillEl.classList.remove('hidden');

  const maxBar = Math.max(
    1,
    d.monthly_sales || 0,
    d.weekly_sales || 0,
    d.daily_sales || 0,
    d.expenses?.total_expenses || 0
  );
  const pct = (v) => Math.max(4, Math.round((Number(v || 0) / maxBar) * 165));

  viewEl.innerHTML = `
    <div class="kpi-grid-4">
      <div class="kpi-card clickable-card" data-nav-view="sales" title="Open Sales List">
        <div class="flex justify-between items-center">
          <span class="kpi-label">Total Revenue (Month)</span>
          <span class="kpi-icon"><span class="material-symbols-outlined">payments</span></span>
        </div>
        <div class="kpi-value">${formatETB(d.monthly_sales)}</div>
        <span class="kpi-hint">Today: ${formatETB(d.daily_sales)}</span>
      </div>

      <div class="kpi-card clickable-card" data-nav-view="reports" title="Open Profit Reports">
        <div class="flex justify-between items-center">
          <span class="kpi-label">Net Profit / Loss</span>
          <span class="kpi-icon"><span class="material-symbols-outlined">trending_up</span></span>
        </div>
        <div class="kpi-value ${netProfit >= 0 ? 'green' : 'red'}">${netProfit >= 0 ? '+' : ''}${formatETB(netProfit)}</div>
        <span class="kpi-hint">Gross Profit: ${formatETB(d.profitability?.gross_profit)}</span>
      </div>

      <div class="kpi-card clickable-card" data-nav-view="reports" title="Open Profit Reports">
        <div class="flex justify-between items-center">
          <span class="kpi-label">Total Cash &amp; Bank Collected</span>
          <span class="kpi-icon"><span class="material-symbols-outlined">account_balance</span></span>
        </div>
        <div class="kpi-value">${formatETB(d.collections?.total_collected)}</div>
        <span class="kpi-hint">Includes debt repayments</span>
      </div>

      <div class="kpi-card clickable-card" data-nav-view="borrow-ids" title="Open Credit Purchase">
        <div class="flex justify-between items-center">
          <span class="kpi-label">Outstanding Debts</span>
          <span class="kpi-icon amber"><span class="material-symbols-outlined">account_balance_wallet</span></span>
        </div>
        <div class="kpi-value amber">${formatETB(d.outstanding_debt)}</div>
        <span class="kpi-hint">Active Credit balances</span>
      </div>
    </div>

    <div class="kpi-grid-4 mt-4">
      <div class="kpi-card kpi-card-row clickable-card" data-nav-view="expenses" title="Open Expenses">
        <div>
          <span class="kpi-label">Expense</span>
          <div class="kpi-value red mt-1">${formatETB(d.expenses?.total_expenses)}</div>
          <span class="kpi-hint">Operating expenses</span>
        </div>
        <span class="kpi-icon red"><span class="material-symbols-outlined">receipt</span></span>
      </div>

      <div class="kpi-card kpi-card-row clickable-card" data-nav-view="expenses" title="Open Expenses">
        <div>
          <span class="kpi-label">Total Expenses</span>
          <div class="kpi-value red mt-1">${formatETB(Number(d.expenses?.total_expenses || 0) + Number(d.profitability?.cost_of_goods_sold || 0))}</div>
          <span class="kpi-hint">Expense + COGS (${formatETB(d.profitability?.cost_of_goods_sold)})</span>
        </div>
        <span class="kpi-icon red"><span class="material-symbols-outlined">receipt_long</span></span>
      </div>

      <div class="kpi-card kpi-card-row clickable-card" data-nav-view="products" title="Open Available Items">
        <div>
          <span class="kpi-label">Total Products</span>
          <div class="kpi-value mt-1">${d.inventory_valuation?.total_products || 0} SKUs</div>
        </div>
        <span class="kpi-icon"><span class="material-symbols-outlined">inventory_2</span></span>
      </div>

      <div class="kpi-card kpi-card-row clickable-card" data-nav-view="products" data-nav-status="LOW_STOCK" title="Open Low Stock Items">
        <div>
          <span class="kpi-label">Low Stock Products</span>
          <div class="kpi-value amber mt-1">${(d.inventory_valuation?.low_stock_count || 0) + (d.inventory_valuation?.out_of_stock_count || 0)} Items</div>
        </div>
        <span class="kpi-icon amber"><span class="material-symbols-outlined">warning</span></span>
      </div>
    </div>

    <div class="overview-bottom-grid mt-4">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Sales vs Expenses (ETB)</h2>
            <p class="card-subtitle">Comparison across Daily, Weekly, and Monthly active revenue</p>
          </div>
        </div>
        <div class="bar-chart">
          <div class="bar-group">
            <div class="bar-pair">
              <div class="bar revenue" style="height:${pct(d.daily_sales)}px" title="Daily Sales: ${formatETB(d.daily_sales)}"></div>
              <div class="bar expense" style="height:${pct(d.expenses?.total_expenses)}px" title="Expenses: ${formatETB(d.expenses?.total_expenses)}"></div>
            </div>
            <span class="bar-label">Daily</span>
          </div>
          <div class="bar-group">
            <div class="bar-pair">
              <div class="bar revenue" style="height:${pct(d.weekly_sales)}px" title="Weekly Sales: ${formatETB(d.weekly_sales)}"></div>
              <div class="bar expense" style="height:${pct(d.expenses?.total_expenses)}px"></div>
            </div>
            <span class="bar-label">Weekly</span>
          </div>
          <div class="bar-group">
            <div class="bar-pair">
              <div class="bar revenue" style="height:${pct(d.monthly_sales)}px" title="Monthly Sales: ${formatETB(d.monthly_sales)}"></div>
              <div class="bar expense" style="height:${pct(d.expenses?.total_expenses)}px"></div>
            </div>
            <span class="bar-label">Monthly</span>
          </div>
        </div>
        <div class="chart-legend">
          <span><span class="legend-dot" style="background:var(--chart-revenue)"></span>Revenue</span>
          <span><span class="legend-dot" style="background:var(--chart-expense)"></span>Total Expenses</span>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Recent Sales</h2>
          <button type="button" class="btn btn-ghost btn-sm text-success" id="btn-view-all-sales">View All</button>
        </div>
        ${
          recentSales.length
            ? `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Receipt</th><th>Mode</th><th class="text-right">Amount</th></tr></thead>
                <tbody>
                  ${recentSales
                    .map(
                      (s) => `
                    <tr>
                      <td class="mono clickable-card" data-nav-view="sales" title="Open Sales List">${escapeHtml(s.receipt_number)}</td>
                      <td>${s.status === 'CANCELLED' ? statusBadge('CANCELLED') : statusBadge(s.payment_mode)}</td>
                      <td class="text-right mono tabular ${s.status === 'CANCELLED' ? 'text-error' : ''}">${formatETB(s.total_amount)}</td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table></div>`
            : `<div class="empty-state"><p>No sales recorded yet.</p></div>`
        }
      </div>
    </div>
  `;

  document.getElementById('btn-view-all-sales')?.addEventListener('click', () => {
    document.querySelector('#owner-nav [data-view="sales"]')?.click();
  });
  viewEl.querySelectorAll('[data-nav-view]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = el.dataset.navView;
      if (target) navigate(target, { status: el.dataset.navStatus || '' });
    });
  });
}
