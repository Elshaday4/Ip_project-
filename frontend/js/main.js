import { initTheme } from './components/theme.js';

initTheme();

const slides = [
  {
    title: 'Simple Counter Sales',
    desc: 'Sell many products at once, take Cash, Bank, or Credit payments, and send the sold list to the store.',
    cta: 'Start Now',
    href: '/login.html',
  },
  {
    title: 'Easy Store Check',
    desc: 'Check new items bought by the owner, remove damaged stock, and confirm customers received their items.',
    cta: 'Open Store',
    href: '/login.html',
  },
  {
    title: 'Clear Owner Reports',
    desc: 'See daily sales, profit, expenses, Credit IDs, and staff daily reports in one simple dashboard.',
    cta: 'View Reports',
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

// About modal
const aboutModal = document.getElementById('about-modal');
const openAboutBtn = document.getElementById('open-about-btn');
const closeAboutBtns = [document.getElementById('close-about-btn'), document.getElementById('close-about-btn-footer')];

function toggleAbout(open) {
  if (!aboutModal) return;
  aboutModal.classList.toggle('hidden', !open);
}

openAboutBtn?.addEventListener('click', () => toggleAbout(true));
closeAboutBtns.forEach((b) => b?.addEventListener('click', () => toggleAbout(false)));
aboutModal?.addEventListener('click', (e) => {
  if (e.target === aboutModal) toggleAbout(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') toggleAbout(false);
});
