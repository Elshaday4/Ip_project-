import { api } from '../../services/api.js';
import {
  escapeHtml,
  formatDate,
  formatETB,
  openModal,
  showToast,
  statusBadge,
} from '../../components/ui.js';

export async function renderDebts(ctx) {
  const { viewEl, refreshSummaryStrip } = ctx;
  const [cpRes, custRes, debtRes] = await Promise.all([
    api.listCreditPurchases({ limit: 50 }).catch(() => ({ data: [] })),
    api.listCustomers({ limit: 50 }),
    api.listDebts({ limit: 50 }),
  ]);
  const creditPurchases = cpRes.data || [];
  const debts = debtRes.data || [];
  const rawCustomers = custRes.data || [];

  // Ensure every buyer recorded in creditPurchases (e.g. shemsu sharing a phone number) also appears in Customers
  const seenNames = new Set(rawCustomers.map((c) => String(c.full_name || '').trim().toLowerCase()));
  const customers = [...rawCustomers];
  for (const cp of creditPurchases) {
    const key = String(cp.buyer_name || '').trim().toLowerCase();
    if (!key || seenNames.has(key)) continue;
    seenNames.add(key);
    const notesStr = String(cp.notes || '');
    const phoneMatch = notesStr.match(/Phone:\s*([^|]+)/i);
    const addrMatch = notesStr.match(/Address:\s*([^|]+)/i);
    customers.push({
      full_name: cp.buyer_name,
      phone: phoneMatch ? phoneMatch[1].trim() : '—',
      address: addrMatch ? addrMatch[1].trim() : '—',
    });
  }

  viewEl.innerHTML = `
    <div class="card mb-4">
      <div class="card-header">
        <div>
          <h2 class="card-title">Recorded Credit Purchases (${creditPurchases.length})</h2>
          <p class="card-subtitle">All credit purchases are recorded from the <strong>Sell &rarr; CREDIT</strong> page using the buyer&apos;s 16-digit National ID FAN.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Code</th><th>Buyer Name</th><th>FAN (National ID)</th><th>Item Bought</th><th class="text-right">Qty</th><th class="text-right">Price</th><th class="text-right">Money Owed</th><th>Status</th><th>Date</th></tr></thead>
          <tbody>
            ${
              creditPurchases.length
                ? creditPurchases.map((cp) => `<tr>
                    <td class="mono text-sm">${escapeHtml(cp.credit_code)}</td>
                    <td class="font-semibold">${escapeHtml(cp.buyer_name)}</td>
                    <td class="mono font-semibold">${escapeHtml(cp.buyer_fan)}</td>
                    <td>${escapeHtml(cp.product_name)}</td>
                    <td class="text-right mono">${cp.quantity}</td>
                    <td class="text-right mono">${formatETB(cp.unit_price)}</td>
                    <td class="text-right mono text-warning font-bold">${formatETB(cp.amount_owed)}</td>
                    <td>${statusBadge(cp.status)}</td>
                    <td class="mono text-sm">${formatDate(cp.created_at)}</td>
                  </tr>`).join('')
                : `<tr><td colspan="9" class="empty-state">No credit purchases recorded yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>

    <div class="card mb-4">
      <div class="toolbar">
        <h2 class="card-title">Active Credit Records</h2>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Credit ID</th><th>Customer</th><th class="text-right">Principal</th><th class="text-right">Paid</th><th class="text-right">Outstanding</th><th>Status</th><th class="text-right">Action</th></tr></thead>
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
          <div class="form-group" id="rep-tx-group" style="display:none">
            <label class="form-label">Transaction Number *</label>
            <input name="reference_code" class="form-control mono" placeholder="e.g. CBE / Telebirr transaction number" />
          </div>
        </form>`,
        footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="do-rep">Submit</button>`,
        onMount(overlay, close) {
          const methodSel = overlay.querySelector('select[name="method"]');
          const txGroup = overlay.querySelector('#rep-tx-group');
          const txInput = overlay.querySelector('input[name="reference_code"]');
          const syncTxField = () => {
            const isBank = methodSel.value === 'BANK';
            txGroup.style.display = isBank ? '' : 'none';
            txInput.required = isBank;
            if (!isBank) txInput.value = '';
          };
          methodSel.addEventListener('change', syncTxField);
          syncTxField();

          overlay.querySelector('#do-rep').addEventListener('click', async () => {
            const fd = new FormData(overlay.querySelector('#rep-f'));
            const method = fd.get('method');
            const txNum = String(fd.get('reference_code') || '').trim();
            if (method === 'BANK' && !txNum) {
              showToast('Transaction Number is required for bank repayments', 'error');
              txInput.focus();
              return;
            }
            try {
              await api.addRepayment(debt.id, {
                amount: Number(fd.get('amount')),
                method,
                reference_code: method === 'BANK' ? txNum : null,
              });
              showToast('Repayment recorded');
              close();
              await refreshSummaryStrip();
              renderDebts(ctx);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
}

export async function renderClosing(ctx) {
  const { viewEl } = ctx;
  const res = await api.previewDailyClosing();
  const { closing_date, already_submitted, existing_submission, summary } = res.data;
  const t = summary.totals;

  viewEl.innerHTML = `
    <div class="card mb-4">
      <div class="toolbar" style="margin-bottom:0">
        <div>
          <h2 class="card-title">Daily Report — ${escapeHtml(closing_date)}</h2>
          <p class="card-subtitle">${already_submitted ? `Already sent as ${escapeHtml(existing_submission.closing_code)}` : 'Check today’s sales and send them to the Owner.'}</p>
        </div>
        <div class="flex gap-2">
          ${
            already_submitted
              ? `<button type="button" class="btn btn-secondary" id="btn-dl-my-closing">Download CSV</button>`
              : `<button type="button" class="btn btn-primary" id="btn-submit-closing">Send to Owner</button>`
          }
        </div>
      </div>
    </div>
    <div class="kpi-grid-4 mb-4">
      <div class="kpi-card"><span class="kpi-label">Total Active Sales</span><div class="kpi-value green">${formatETB(t.total_sales)}</div><span class="kpi-hint">${t.completed_count} completed / ${t.cancelled_count} cancelled</span></div>
      <div class="kpi-card"><span class="kpi-label">Cash Sales</span><div class="kpi-value">${formatETB(t.cash_sales)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Bank Sales</span><div class="kpi-value">${formatETB(t.bank_sales)}</div></div>
      <div class="kpi-card"><span class="kpi-label">Credit Sales</span><div class="kpi-value amber">${formatETB(t.borrow_sales)}</div><span class="kpi-hint">Repayments: ${formatETB(t.debt_repayments_total)}</span></div>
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
      renderClosing(ctx);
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
