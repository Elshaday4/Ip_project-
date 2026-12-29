import { initTheme } from './components/theme.js';
import { openModal } from './components/ui.js';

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

// Choose Role Side (Owner / Cashier / Stock Manager) on "Get Started"
function openRoleChooserModal() {
  openModal({
    title: 'Choose Your Workspace Side',
    size: 'modal-lg',
    bodyHtml: `
      <p class="text-sm text-muted mb-4">Select the side you want to sign in to. After logging in, SuqFlow opens that workspace directly.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px">
        <a href="/login.html?role=OWNER" class="card" style="padding:18px;border:1px solid var(--border-strong);text-decoration:none;color:inherit;display:flex;flex-direction:column;gap:8px;transition:transform 120ms ease,border-color 120ms ease">
          <div style="width:42px;height:42px;border-radius:10px;background:var(--primary-container);color:var(--primary);display:flex;align-items:center;justify-content:center">
            <span class="material-symbols-outlined">admin_panel_settings</span>
          </div>
          <strong style="font-size:16px">Owner</strong>
          <span class="text-sm text-muted">Overview, staff, products, buy stock, Credit IDs, and profit reports.</span>
          <span class="text-sm font-semibold" style="color:var(--primary);margin-top:auto">Continue as Owner &rarr;</span>
        </a>
        <a href="/login.html?role=CASHIER" class="card" style="padding:18px;border:1px solid var(--border-strong);text-decoration:none;color:inherit;display:flex;flex-direction:column;gap:8px;transition:transform 120ms ease,border-color 120ms ease">
          <div style="width:42px;height:42px;border-radius:10px;background:var(--primary-container);color:var(--primary);display:flex;align-items:center;justify-content:center">
            <span class="material-symbols-outlined">point_of_sale</span>
          </div>
          <strong style="font-size:16px">Cashier</strong>
          <span class="text-sm text-muted">Fast POS sales, barcode scanning, split payments, and credit tracking.</span>
          <span class="text-sm font-semibold" style="color:var(--primary);margin-top:auto">Continue as Cashier &rarr;</span>
        </a>
        <a href="/login.html?role=SUPPLIER_MANAGER" class="card" style="padding:18px;border:1px solid var(--border-strong);text-decoration:none;color:inherit;display:flex;flex-direction:column;gap:8px;transition:transform 120ms ease,border-color 120ms ease">
          <div style="width:42px;height:42px;border-radius:10px;background:var(--primary-container);color:var(--primary);display:flex;align-items:center;justify-content:center">
            <span class="material-symbols-outlined">inventory_2</span>
          </div>
          <strong style="font-size:16px">Stock Manager</strong>
          <span class="text-sm text-muted">Product IN/OUT, buy request receiving, All Stocks, and low-stock alerts.</span>
          <span class="text-sm font-semibold" style="color:var(--primary);margin-top:auto">Continue as Stock Manager &rarr;</span>
        </a>
      </div>
    `,
    footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>`,
  });
}

document.querySelectorAll('[data-open-role-chooser]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    openRoleChooserModal();
  });
});

// Auto-open role chooser once when redirected back via "Change side", then clean URL so refresh won't re-open it
if (new URLSearchParams(window.location.search).get('choose') === 'role') {
  window.history.replaceState({}, '', window.location.pathname);
  openRoleChooserModal();
}
