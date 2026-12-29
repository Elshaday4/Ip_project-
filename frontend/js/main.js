import { initTheme } from './components/theme.js';

initTheme();

// Sticky header shadow on scroll
const header = document.getElementById('site-header');
function onScrollHeader() {
  if (!header) return;
  header.classList.toggle('scrolled', window.scrollY > 12);
}
window.addEventListener('scroll', onScrollHeader, { passive: true });
onScrollHeader();

// Mobile navigation drawer
const mobileToggle = document.getElementById('mobile-nav-toggle');
const mobileDrawer = document.getElementById('mobile-nav-drawer');

function setDrawer(open) {
  if (!mobileDrawer || !mobileToggle) return;
  mobileDrawer.hidden = !open;
  mobileDrawer.classList.toggle('open', open);
  mobileToggle.setAttribute('aria-expanded', String(open));
  const icon = mobileToggle.querySelector('.material-symbols-outlined');
  if (icon) icon.textContent = open ? 'close' : 'menu';
}

mobileToggle?.addEventListener('click', () => {
  const isOpen = mobileDrawer.classList.contains('open');
  setDrawer(!isOpen);
});

mobileDrawer?.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => setDrawer(false));
});

// Active navigation link tracking while scrolling
const navLinks = Array.from(document.querySelectorAll('.header-nav .header-link'));
const sectionIds = ['features', 'how-it-works', 'about'];

function updateActiveNav() {
  const scrollPos = window.scrollY + 120;
  let activeId = 'top';
  for (const id of sectionIds) {
    const el = document.getElementById(id);
    if (el && el.offsetTop <= scrollPos) {
      activeId = id;
    }
  }
  navLinks.forEach((a) => {
    const href = a.getAttribute('href');
    a.classList.toggle('active', href === `#${activeId}`);
  });
}

window.addEventListener('scroll', updateActiveNav, { passive: true });
updateActiveNav();

// Interactive Hero Dashboard Preview role tabs
const previewTabs = document.querySelectorAll('[data-preview]');
const previewPanes = document.querySelectorAll('[data-preview-pane]');

previewTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.preview;
    previewTabs.forEach((t) => {
      const isMatch = t === tab;
      t.classList.toggle('active', isMatch);
      t.setAttribute('aria-selected', String(isMatch));
    });
    previewPanes.forEach((pane) => {
      pane.classList.toggle('hidden', pane.dataset.previewPane !== target);
    });
  });
});
