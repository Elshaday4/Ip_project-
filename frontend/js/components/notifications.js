import { api } from '../services/api.js';
import { escapeHtml, formatDateTime, openModal, showToast } from './ui.js';

export async function refreshNotificationBadge(badgeSelector = '#notif-badge') {
  const el = document.querySelector(badgeSelector);
  if (!el) return;
  try {
    const res = await api.listNotifications({ limit: 1 });
    const count = Number(res.meta?.unreadCount || 0);
    el.textContent = count > 99 ? '99+' : String(count);
    el.classList.toggle('hidden', count === 0);
  } catch {
    // silent
  }
}

export async function openNotificationsModal(badgeSelector = '#notif-badge') {
  try {
    const res = await api.listNotifications({ limit: 30 });
    const items = res.data || [];

    const bodyHtml = items.length
      ? items
          .map(
            (n) => `
          <div class="card mb-2" style="padding:12px; ${n.is_read ? 'opacity:0.72' : 'border-left:4px solid var(--primary)'}">
            <div class="flex justify-between items-center gap-2">
              <strong style="font-size:13px">${escapeHtml(n.title)}</strong>
              <span class="text-sm text-muted mono">${escapeHtml(formatDateTime(n.created_at))}</span>
            </div>
            <p class="text-sm text-muted mt-1">${escapeHtml(n.message)}</p>
            ${
              n.is_read
                ? ''
                : `<button type="button" class="btn btn-ghost btn-sm mt-2" data-mark-read="${n.id}">Mark as read</button>`
            }
          </div>`
          )
          .join('')
      : `<div class="empty-state"><span class="material-symbols-outlined">notifications_off</span><p>No notifications yet.</p></div>`;

    openModal({
      title: 'Notifications',
      bodyHtml,
      footerHtml: `
        <button type="button" class="btn btn-secondary btn-sm" id="btn-mark-all-read">Mark All Read</button>
        <button type="button" class="btn btn-primary btn-sm" data-modal-close>Close</button>
      `,
      onMount(overlay, close) {
        overlay.querySelectorAll('[data-mark-read]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await api.markNotificationRead(btn.dataset.markRead);
              await refreshNotificationBadge(badgeSelector);
              close();
              openNotificationsModal(badgeSelector);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });

        overlay.querySelector('#btn-mark-all-read')?.addEventListener('click', async () => {
          try {
            await api.markAllNotificationsRead();
            await refreshNotificationBadge(badgeSelector);
            showToast('All notifications marked as read');
            close();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}
