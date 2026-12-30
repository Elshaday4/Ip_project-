import { STORAGE_KEYS } from '../config/config.js';

export function getSavedTheme() {
  const saved = localStorage.getItem(STORAGE_KEYS.THEME);
  if (saved === 'dark' || saved === 'light') return saved;
  return 'light';
}

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  localStorage.setItem(STORAGE_KEYS.THEME, theme);
  updateThemeToggleIcons(theme);
}

export function toggleTheme() {
  const next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
  applyTheme(next);
  return next;
}

export function updateThemeToggleIcons(theme) {
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    const icon = btn.querySelector('.material-symbols-outlined');
    if (icon) {
      icon.textContent = theme === 'dark' ? 'light_mode' : 'dark_mode';
    }
    btn.setAttribute('title', theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode');
  });
}

export function initSidebarCollapse() {
  const btn = document.getElementById('sidebar-collapse-btn');
  if (!btn) return;
  const KEY = 'suqflow_sidebar_collapsed';
  const apply = (collapsed) => {
    document.body.classList.toggle('sidebar-collapsed', collapsed);
    const icon = btn.querySelector('.material-symbols-outlined');
    if (icon) icon.textContent = collapsed ? 'left_panel_open' : 'left_panel_close';
    btn.setAttribute('title', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    btn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  };
  apply(localStorage.getItem(KEY) === '1');
  btn.addEventListener('click', () => {
    const next = !document.body.classList.contains('sidebar-collapsed');
    localStorage.setItem(KEY, next ? '1' : '0');
    apply(next);
  });
}

export function initTheme() {
  applyTheme(getSavedTheme());
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', toggleTheme);
  });
  initSidebarCollapse();
}
