import { api } from '../services/api.js';
import { getStoredUser, redirectToRoleDashboard, setSession } from './auth.js';
import { initTheme } from '../components/theme.js';
import { openModal, showToast } from '../components/ui.js';

initTheme();

// Clear any legacy chosen-side state so login always routes automatically by user role
sessionStorage.removeItem('suqflow_chosen_role');

// If already logged in, redirect straight to the user's role dashboard
const existingToken = localStorage.getItem('suqflow_token');
const existingUser = getStoredUser();
if (existingToken && existingUser?.role) {
  api.me()
    .then((res) => {
      redirectToRoleDashboard(res.data.role);
    })
    .catch(() => {
      // stay on login page
    });
}

const form = document.getElementById('login-form');
const errorBox = document.getElementById('login-error');
const submitBtn = document.getElementById('login-submit');
const usernameInput = document.getElementById('username');
const pwdInput = document.getElementById('password');
const togglePwdBtn = document.getElementById('toggle-password');

function clearLoginFields() {
  if (form) form.reset();
  if (usernameInput) usernameInput.value = '';
  if (pwdInput) {
    pwdInput.value = '';
    pwdInput.type = 'password';
  }
  const icon = togglePwdBtn?.querySelector('.material-symbols-outlined');
  if (icon) icon.textContent = 'visibility';
}

clearLoginFields();
window.addEventListener('pageshow', clearLoginFields);
window.setTimeout(clearLoginFields, 50);

togglePwdBtn?.addEventListener('click', () => {
  const isPwd = pwdInput.type === 'password';
  pwdInput.type = isPwd ? 'text' : 'password';
  const icon = togglePwdBtn.querySelector('.material-symbols-outlined');
  if (icon) icon.textContent = isPwd ? 'visibility_off' : 'visibility';
});

form?.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorBox.classList.add('hidden');
  errorBox.textContent = '';

  const username = document.getElementById('username').value.trim();
  const password = pwdInput.value;

  if (!username || !password) {
    errorBox.textContent = 'Please enter both username/email and password.';
    errorBox.classList.remove('hidden');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span>Signing in...</span>';

  try {
    const res = await api.login(username, password);
    const { token, user } = res.data;

    setSession(token, user);
    clearLoginFields();
    redirectToRoleDashboard(user.role);
  } catch (err) {
    errorBox.textContent = err.message || 'Invalid credentials. Please try again.';
    errorBox.classList.remove('hidden');
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<span>Login to Workspace</span><span class="material-symbols-outlined">arrow_forward</span>';
  }
});

// Secure Forgot Password & Reset Password Workflow (#1)
document.getElementById('forgot-password-btn')?.addEventListener('click', () => {
  openModal({
    title: 'Reset Password',
    bodyHtml: `
      <div id="fp-step-1">
        <p class="text-sm text-muted mb-3">Enter the <strong>email address registered by the Owner</strong> for your staff account to request a single-use reset token (valid for 1 hour).</p>
        <div class="form-group">
          <label class="form-label">Registered Email *</label>
          <input id="fp-email" type="email" class="form-control" required placeholder="e.g. cashier@suqflow.com" />
        </div>
        <div id="fp-step1-msg" class="status-banner hidden"></div>
      </div>
      <div id="fp-step-2" class="hidden">
        <div id="fp-token-notice" class="status-banner success mb-3"></div>
        <div class="form-group">
          <label class="form-label">Reset Token *</label>
          <input id="fp-token" class="form-control mono" required placeholder="Paste reset token..." />
        </div>
        <div class="form-group">
          <label class="form-label">New Password * (min 8 chars, letters &amp; numbers)</label>
          <input id="fp-new-pwd" type="password" class="form-control" required minlength="8" />
        </div>
        <div class="form-group">
          <label class="form-label">Confirm New Password *</label>
          <input id="fp-confirm-pwd" type="password" class="form-control" required minlength="8" />
        </div>
        <div id="fp-step2-msg" class="status-banner hidden"></div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
      <button type="button" class="btn btn-primary" id="fp-request-btn">Send Reset Code</button>
      <button type="button" class="btn btn-primary hidden" id="fp-reset-btn">Reset Password</button>
    `,
    onMount(overlay, close) {
      const reqBtn = overlay.querySelector('#fp-request-btn');
      const rstBtn = overlay.querySelector('#fp-reset-btn');
      const step1 = overlay.querySelector('#fp-step-1');
      const step2 = overlay.querySelector('#fp-step-2');
      const msg1 = overlay.querySelector('#fp-step1-msg');
      const msg2 = overlay.querySelector('#fp-step2-msg');
      const tokenNotice = overlay.querySelector('#fp-token-notice');

      reqBtn.addEventListener('click', async () => {
        const email = overlay.querySelector('#fp-email').value.trim();
        if (!email || !email.includes('@')) {
          msg1.textContent = 'Please enter a valid registered email address.';
          msg1.className = 'status-banner error';
          return;
        }
        reqBtn.disabled = true;
        reqBtn.textContent = 'Requesting...';
        try {
          const res = await api.forgotPassword(email);
          const d = res.data || {};
          tokenNotice.innerHTML = d.reset_token
            ? `${d.message}<br /><span class="text-sm">Local dev token (no SMTP configured): <strong class="mono">${d.reset_token}</strong></span>`
            : d.message;
          if (d.reset_token) {
            overlay.querySelector('#fp-token').value = d.reset_token;
          }
          step1.classList.add('hidden');
          step2.classList.remove('hidden');
          reqBtn.classList.add('hidden');
          rstBtn.classList.remove('hidden');
        } catch (err) {
          msg1.textContent = err.message || 'Could not request reset token.';
          msg1.className = 'status-banner error';
          reqBtn.disabled = false;
          reqBtn.textContent = 'Send Reset Code';
        }
      });

      rstBtn.addEventListener('click', async () => {
        const token = overlay.querySelector('#fp-token').value.trim();
        const new_password = overlay.querySelector('#fp-new-pwd').value;
        const confirm_password = overlay.querySelector('#fp-confirm-pwd').value;
        if (!token) {
          msg2.textContent = 'Reset token is required.';
          msg2.className = 'status-banner error';
          return;
        }
        if (new_password !== confirm_password) {
          msg2.textContent = 'New password and confirmation do not match.';
          msg2.className = 'status-banner error';
          return;
        }
        rstBtn.disabled = true;
        rstBtn.textContent = 'Resetting...';
        try {
          const res = await api.resetPassword({ token, new_password, confirm_password });
          showToast(res.message || 'Password reset successfully!');
          close();
        } catch (err) {
          msg2.textContent = err.message || 'Could not reset password.';
          msg2.className = 'status-banner error';
          rstBtn.disabled = false;
          rstBtn.textContent = 'Reset Password';
        }
      });
    },
  });
});
