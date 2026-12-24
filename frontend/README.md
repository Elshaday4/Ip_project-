# SuqFlow Frontend

Frontend web application for **SuqFlow (ሱቅፍሎው)** built with HTML, CSS, and Vanilla JavaScript.

## Structure

- `index.html` — Public entry page
- `assets/` — Static images (`logo/`, `home/`, `products/`), icons, and fonts
- `pages/` — Role-specific HTML views (`owner/`, `cashier/`, `supplier-manager/`)
- `css/` — Modular stylesheets (`base/`, `layout/`, `components/`, `pages/`)
- `js/` — Application scripts (`main.js`, `config/`, `auth/`, `components/`, `owner/`, `cashier/`, `supplier-manager/`, `services/`)

## Serving Locally

The Express backend in `../backend` serves this directory as static files at `http://localhost:3000`.
