import { ROLE_DASHBOARDS, STORAGE_KEYS } from '../config/config.js';
import { api } from '../services/api.js';
import { openModal } from '../components/ui.js';

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.USER);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(token, user) {
  localStorage.setItem(STORAGE_KEYS.TOKEN, token);
  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(STORAGE_KEYS.TOKEN);
  localStorage.removeItem(STORAGE_KEYS.USER);
}

export function redirectToRoleDashboard(role) {
  const target = ROLE_DASHBOARDS[role] || '/login.html';
  window.location.replace(target);
}

// Guard against browser Back/Forward cache (BFCache) exposing protected content after logout
export function installAuthBackGuard() {
  window.addEventListener('pageshow', (event) => {
    const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
    if (!token || event.persisted) {
      if (!token) {
        window.location.replace('/login.html');
      } else {
        window.location.reload();
      }
    }
  });
}

// Proper browser history for dashboard views so Back/Forward stays inside the dashboard
// and pressing Back at the entry point prompts the user to log out instead of leaving.
let currentDashboardView = null;

export function initDashboardHistory(validViews, defaultView, onViewChange) {
  const rawHash = window.location.hash.replace(/^#/, '');
  const initialView = validViews.includes(rawHash) ? rawHash : defaultView;
  currentDashboardView = initialView;

  // Sentinel entry behind the dashboard so browser Back triggers logout confirmation
  window.history.replaceState({ suqflowGuard: true, view: initialView }, '', `#${initialView}`);
  window.history.pushState({ view: initialView }, '', `#${initialView}`);

  window.addEventListener('popstate', (event) => {
    const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
    if (!token) {
      window.location.replace('/login.html');
      return;
    }
    if (event.state?.suqflowGuard) {
      const stayView = validViews.includes(currentDashboardView) ? currentDashboardView : initialView;
      window.history.pushState({ view: stayView }, '', `#${stayView}`);
      if (!document.getElementById('confirm-logout-btn')) {
        performLogout();
      }
      return;
    }
    const nextHash = window.location.hash.replace(/^#/, '');
    const view = event.state?.view || (validViews.includes(nextHash) ? nextHash : defaultView);
    if (validViews.includes(view)) {
      currentDashboardView = view;
      onViewChange(view, { fromHistory: true });
    }
  });

  return initialView;
}

export function pushDashboardView(view) {
  currentDashboardView = view;
  if (window.location.hash !== `#${view}`) {
    window.history.pushState({ view }, '', `#${view}`);
  }
}

export async function requireRole(allowedRoles = []) {
  const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
  if (!token) {
    window.location.replace('/login.html');
    return null;
  }

  installAuthBackGuard();

  try {
    const res = await api.me();
    const user = res.data;
    localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    if (allowedRoles.length && !allowedRoles.includes(user.role)) {
      // Wrong role: show clear denial message briefly before returning to authorized dashboard
      redirectToRoleDashboard(user.role);
      return null;
    }
    return user;
  } catch {
    clearSession();
    window.location.replace('/login.html');
    return null;
  }
}

export async function performLogout() {
  openModal({
    title: 'Confirm Log Out',
    bodyHtml: `<p>Are you sure you want to log out?</p>`,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
      <button type="button" class="btn btn-danger" id="confirm-logout-btn">Yes, Log Out</button>
    `,
    onMount(overlay, close) {
      overlay.querySelector('#confirm-logout-btn').addEventListener('click', async () => {
        close();
        try {
          await api.logout();
        } catch {
          // Proceed clearing local session even if token already expired
        } finally {
          clearSession();
          window.location.replace('/login.html');
        }
      });
    },
  });
}
