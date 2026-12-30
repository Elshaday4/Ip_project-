import { escapeHtml, formatDateTime, formatETB, openModal, showToast } from './ui.js';

function buildReceiptMarkup(sale, paper = 'thermal') {
  const isThermal = paper === 'thermal';
  const items = sale.items || [];
  const allocs = sale.payment?.allocations || [];
  const methodLabel = (m) => (m === 'BORROW' ? 'CREDIT' : String(m || ''));
  const widthCss = isThermal ? '76mm' : '190mm';
  const fontSize = isThermal ? '12px' : '13px';

  const itemsRows = items
    .map((i) => {
      const label = i.variant_label ? `${i.product_name} (${i.variant_label})` : i.product_name;
      return `
        <tr>
          <td style="padding:4px 0;border-bottom:1px dashed #ccc">${escapeHtml(label)}</td>
          <td style="padding:4px 6px;border-bottom:1px dashed #ccc;text-align:right;white-space:nowrap">${Number(i.quantity)}</td>
          <td style="padding:4px 6px;border-bottom:1px dashed #ccc;text-align:right;white-space:nowrap">${escapeHtml(formatETB(i.unit_price))}</td>
          <td style="padding:4px 0;border-bottom:1px dashed #ccc;text-align:right;white-space:nowrap;font-weight:600">${escapeHtml(formatETB(i.subtotal))}</td>
        </tr>`;
    })
    .join('');

  const payRows = allocs.length
    ? allocs
        .map(
          (a) => `
        <div style="display:flex;justify-content:space-between;font-size:${fontSize};padding:2px 0">
          <span>${escapeHtml(methodLabel(a.method))}${a.reference_code ? ` (${escapeHtml(a.reference_code)})` : ''}</span>
          <strong>${escapeHtml(formatETB(a.amount))}</strong>
        </div>`
        )
        .join('')
    : `<div style="display:flex;justify-content:space-between;font-size:${fontSize};padding:2px 0">
         <span>${escapeHtml(methodLabel(sale.payment_mode))}</span>
         <strong>${escapeHtml(formatETB(sale.total_amount))}</strong>
       </div>`;

  return `
    <div style="font-family:Inter,Arial,sans-serif;color:#111;width:${widthCss};max-width:100%;margin:0 auto;padding:10px;background:#fff;font-size:${fontSize};line-height:1.4">
      <div style="text-align:center;border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:8px">
        <div style="font-size:${isThermal ? '17px' : '22px'};font-weight:800;letter-spacing:0.3px">SuqFlow (ሱቅፍሎው)</div>
        <div style="color:#444;font-size:11px">Sales Receipt</div>
      </div>

      <div style="font-size:${isThermal ? '11px' : '12px'};margin-bottom:8px">
        <div><strong>Receipt:</strong> ${escapeHtml(sale.receipt_number || '—')}</div>
        <div><strong>Date:</strong> ${escapeHtml(formatDateTime(sale.created_at || new Date()))}</div>
        <div><strong>Cashier:</strong> ${escapeHtml(sale.cashier_name || '—')}</div>
        ${sale.customer_name ? `<div><strong>Customer:</strong> ${escapeHtml(sale.customer_name)}</div>` : ''}
        ${sale.status === 'CANCELLED' ? `<div style="color:#b91c1c;font-weight:700;margin-top:4px">STATUS: CANCELLED</div>` : ''}
      </div>

      <table style="width:100%;border-collapse:collapse;margin:8px 0">
        <thead>
          <tr style="border-top:1px solid #111;border-bottom:1px solid #111;font-size:11px;text-transform:uppercase">
            <th style="text-align:left;padding:4px 0">Item</th>
            <th style="text-align:right;padding:4px 6px">Qty</th>
            <th style="text-align:right;padding:4px 6px">Price</th>
            <th style="text-align:right;padding:4px 0">Total</th>
          </tr>
        </thead>
        <tbody>${itemsRows}</tbody>
      </table>

      <div style="border-top:2px solid #111;padding-top:6px;margin-top:6px">
        <div style="display:flex;justify-content:space-between;font-size:${isThermal ? '14px' : '16px'};font-weight:800;margin-bottom:6px">
          <span>GRAND TOTAL</span>
          <span>${escapeHtml(formatETB(sale.total_amount))}</span>
        </div>
        <div style="border-top:1px dashed #aaa;padding-top:4px">
          <div style="font-size:11px;color:#555;margin-bottom:2px">PAYMENT</div>
          ${payRows}
        </div>
      </div>

      <div style="text-align:center;color:#555;font-size:11px;border-top:1px dashed #aaa;margin-top:12px;padding-top:8px">
        Thank you for shopping with us!
      </div>
    </div>`;
}

function triggerPrintWindow(sale, paper = 'thermal') {
  const win = window.open('', '_blank', 'width=420,height=640');
  if (!win) {
    showToast('Popup blocked — please allow popups to print receipts.', 'warning');
    return;
  }
  const pageSize = paper === 'thermal' ? '80mm auto' : 'A4 portrait';
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Receipt ${escapeHtml(sale.receipt_number || '')}</title>
  <style>
    @page { size: ${pageSize}; margin: 6mm; }
    html, body { margin: 0; padding: 0; background: #fff; }
  </style>
</head>
<body>${buildReceiptMarkup(sale, paper)}</body>
</html>`;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    try {
      win.print();
    } catch {
      // user cancelled or browser blocked
    }
  }, 180);
}

export function openPrintableReceipt(sale) {
  if (!sale) return;
  let paper = 'thermal';

  openModal({
    title: `Print Receipt — ${sale.receipt_number || ''}`,
    size: 'modal-lg',
    bodyHtml: `
      <div class="flex justify-between items-center flex-wrap gap-2 mb-3">
        <span class="text-sm text-muted">Choose paper size and preview before printing:</span>
        <div class="flex gap-2">
          <button type="button" class="btn btn-primary btn-sm" data-paper="thermal">80mm Thermal</button>
          <button type="button" class="btn btn-secondary btn-sm" data-paper="a4">A4 Paper</button>
        </div>
      </div>
      <div id="rcpt-preview" style="background:#f3f4f6;border:1px solid var(--border);border-radius:10px;padding:16px;max-height:60vh;overflow:auto"></div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Close</button>
      <button type="button" class="btn btn-primary" id="btn-do-print-rcpt">Print Receipt</button>
    `,
    onMount(overlay) {
      const preview = overlay.querySelector('#rcpt-preview');
      const paint = () => {
        overlay.querySelectorAll('[data-paper]').forEach((b) => {
          b.className = `btn btn-sm ${b.dataset.paper === paper ? 'btn-primary' : 'btn-secondary'}`;
        });
        preview.innerHTML = buildReceiptMarkup(sale, paper);
      };
      overlay.querySelectorAll('[data-paper]').forEach((b) => {
        b.addEventListener('click', () => {
          paper = b.dataset.paper;
          paint();
        });
      });
      overlay.querySelector('#btn-do-print-rcpt').addEventListener('click', () => {
        triggerPrintWindow(sale, paper);
      });
      paint();
    },
  });
}
