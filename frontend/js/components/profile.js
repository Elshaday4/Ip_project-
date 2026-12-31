import { api } from '../services/api.js';
import { ROLES, roleLabel, STORAGE_KEYS } from '../config/config.js';
import { escapeHtml, openModal, showToast, statusBadge } from './ui.js';

export async function openProfileModal({ onUpdated } = {}) {
  let profile;
  try {
    const res = await api.me();
    profile = res.data;
  } catch (err) {
    showToast(err.message || 'Could not load profile', 'error');
    return;
  }

  const isOwner = profile.role === ROLES.OWNER;

  openModal({
    title: isOwner ? 'My Profile (Owner)' : 'My Profile',
    size: 'modal-md',
    bodyHtml: `
      <div class="flex justify-between items-center mb-3" style="padding-bottom:10px;border-bottom:1px solid var(--border)">
        <div>
          <div style="font-size:17px;font-weight:700">${escapeHtml(profile.full_name)}</div>
          <div class="mono text-sm text-muted">@${escapeHtml(profile.username)} &bull; ${escapeHtml(roleLabel(profile.role))}</div>
        </div>
        ${statusBadge(profile.is_active ? 'ACTIVE' : 'INACTIVE')}
      </div>

      ${
        isOwner
          ? `<form id="prof-edit-form" class="mb-4">
              <div class="form-row">
                <div class="form-group">
                  <label class="form-label">Full Name *</label>
                  <input name="full_name" class="form-control" required value="${escapeHtml(profile.full_name || '')}" />
                </div>
                <div class="form-group">
                  <label class="form-label">Username *</label>
                  <input name="username" class="form-control mono" required minlength="3" value="${escapeHtml(profile.username || '')}" />
                </div>
              </div>
              <div class="form-row">
                <div class="form-group">
                  <label class="form-label">Email</label>
                  <input name="email" type="email" class="form-control" value="${escapeHtml(profile.email || '')}" placeholder="owner@suqflow.com" />
                </div>
                <div class="form-group">
                  <label class="form-label">Phone</label>
                  <input name="phone" type="tel" class="form-control mono" value="${escapeHtml(profile.phone || '')}" placeholder="09..." />
                </div>
              </div>
              <button type="submit" class="btn btn-primary btn-sm" id="prof-save-btn">Save Profile Changes</button>
            </form>`
          : `<div class="mb-4" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
              <div><div class="text-xs text-muted">Full Name</div><div class="font-semibold">${escapeHtml(profile.full_name || '—')}</div></div>
              <div><div class="text-xs text-muted">Username</div><div class="mono">${escapeHtml(profile.username || '—')}</div></div>
              <div><div class="text-xs text-muted">Role</div><div>${escapeHtml(roleLabel(profile.role))}</div></div>
              <div><div class="text-xs text-muted">Email</div><div>${escapeHtml(profile.email || '—')}</div></div>
              <div><div class="text-xs text-muted">Phone</div><div class="mono">${escapeHtml(profile.phone || '—')}</div></div>
              <div><div class="text-xs text-muted">Status</div><div>${profile.is_active ? 'Active' : 'Inactive'}</div></div>
            </div>
            <p class="text-xs text-muted mb-3">Contact the Owner to update your name, username, email, or phone number.</p>`
      }

      <div style="border-top:1px solid var(--border);padding-top:12px">
        <button type="button" class="btn btn-secondary btn-sm" id="prof-toggle-pwd">Change Password</button>
        <form id="prof-pwd-form" class="hidden mt-3">
          <div class="form-group">
            <label class="form-label">Current Password *</label>
            <input name="current_password" type="password" class="form-control" required />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">New Password *</label>
              <input name="new_password" type="password" class="form-control" required minlength="8" />
            </div>
            <div class="form-group">
              <label class="form-label">Confirm New Password *</label>
              <input name="confirm_password" type="password" class="form-control" required minlength="8" />
            </div>
          </div>
          <button type="submit" class="btn btn-primary btn-sm" id="prof-pwd-btn">Update Password</button>
        </form>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Close</button>`,
    onMount(overlay, close) {
      const editForm = overlay.querySelector('#prof-edit-form');
      editForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = overlay.querySelector('#prof-save-btn');
        const fd = new FormData(editForm);
        const full_name = String(fd.get('full_name') || '').trim();
        const username = String(fd.get('username') || '').trim();
        const email = String(fd.get('email') || '').trim() || null;
        const phone = String(fd.get('phone') || '').trim() || null;

        if (!/[A-Za-z]/.test(username)) {
          showToast('Username must include at least one letter', 'warning');
          return;
        }
        btn.disabled = true;
        try {
          const res = await api.updateProfile({ full_name, username, email, phone });
          const updated = res.data;
          localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(updated));
          if (typeof onUpdated === 'function') onUpdated(updated);
          showToast('Profile updated successfully');
          close();
        } catch (err) {
          showToast(err.message || 'Could not update profile', 'error');
          btn.disabled = false;
        }
      });

      const toggleBtn = overlay.querySelector('#prof-toggle-pwd');
      const pwdForm = overlay.querySelector('#prof-pwd-form');
      toggleBtn?.addEventListener('click', () => {
        pwdForm.classList.toggle('hidden');
      });

      pwdForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(pwdForm);
        const current_password = String(fd.get('current_password') || '');
        const new_password = String(fd.get('new_password') || '');
        const confirm_password = String(fd.get('confirm_password') || '');
        if (new_password !== confirm_password) {
          showToast('New password and confirmation do not match', 'warning');
          return;
        }
        const btn = overlay.querySelector('#prof-pwd-btn');
        btn.disabled = true;
        try {
          await api.changePassword(current_password, new_password);
          showToast('Password updated. Please login again.');
          close();
        } catch (err) {
          showToast(err.message || 'Could not update password', 'error');
          btn.disabled = false;
        }
      });
    },
  });
}
