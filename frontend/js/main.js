import { initTheme } from './components/theme.js';

initTheme();

const slides = [
  {
    title: 'Bole Main Counter',
    desc: 'Real-time multi-product billing, split Cash/Bank/Borrow payments, and instant receipt logging.',
    cta: 'Launch Live POS',
    href: '/login.html',
  },
  {
    title: 'Smart Stockroom',
    desc: 'Record Product IN with supplier landed costs and track damaged or expired Product OUT movements.',
    cta: 'Open Stockroom',
    href: '/login.html',
  },
  {
    title: 'Owner Command Center',
    desc: 'Monitor ETB revenue, net profit, outstanding Borrow IDs, expenses, and audit logs in real time.',
    cta: 'View Analytics',
    href: '/login.html',
  },
];

const slideTitle = document.getElementById('hero-slide-title');
const slideDesc = document.getElementById('hero-slide-desc');
const slideCta = document.getElementById('hero-slide-cta');
const dots = document.querySelectorAll('[data-slide]');

dots.forEach((dot) => {
  dot.addEventListener('click', () => {
    const idx = Number(dot.dataset.slide);
    const s = slides[idx];
    if (!s) return;
    dots.forEach((d) => d.classList.remove('active'));
    dot.classList.add('active');
    if (slideTitle) slideTitle.textContent = s.title;
    if (slideDesc) slideDesc.textContent = s.desc;
    if (slideCta) {
      slideCta.setAttribute('href', s.href);
      const label = slideCta.querySelector('.cta-text');
      if (label) label.textContent = s.cta;
    }
  });
});
