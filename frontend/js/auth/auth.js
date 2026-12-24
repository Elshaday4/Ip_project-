import { ROLE_DASHBOARDS, STORAGE_KEYS } from '../config/config.js';
import { api } from '../services/api.js';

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
  window.location.href = target;
}

export async function requireRole(allowedRoles = []) {
  const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
  if (!token) {
    window.location.href = '/login.html';
    return null;
  }

  try {
    const res = await api.me();
    const user = res.data;
    localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    if (allowedRoles.length && !allowedRoles.includes(user.role)) {
      redirectToRoleDashboard(user.role);
      return null;
    }
    return user;
  } catch {
    clearSession();
    window.location.href = '/login.html';
    return null;
  }
}

export async function performLogout() {
  try {
    await api.logout();
  } catch {
    // Proceed clearing local session even if token already expired
  } finally {
    clearSession();
    window.location.href = '/login.html';
  }
}
