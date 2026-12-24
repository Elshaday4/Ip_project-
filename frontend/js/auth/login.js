import { api } from '../services/api.js';
import { getStoredUser, redirectToRoleDashboard, setSession } from './auth.js';
import { initTheme } from '../components/theme.js';

initTheme();

// If already logged in, redirect straight to role dashboard
const existingToken = localStorage.getItem('suqflow_token');
const existingUser = getStoredUser();
if (existingToken && existingUser?.role) {
  api.me()
    .then((res) => redirectToRoleDashboard(res.data.role))
    .catch(() => {
      // stay on login page
    });
}

const form = document.getElementById('login-form');
const errorBox = document.getElementById('login-error');
const submitBtn = document.getElementById('login-submit');
const pwdInput = document.getElementById('password');
const togglePwdBtn = document.getElementById('toggle-password');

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
    redirectToRoleDashboard(user.role);
  } catch (err) {
    errorBox.textContent = err.message || 'Invalid credentials. Please try again.';
    errorBox.classList.remove('hidden');
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<span>Login to Workspace</span><span class="material-symbols-outlined">arrow_forward</span>';
  }
});
