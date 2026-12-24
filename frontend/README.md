# SuqFlow Frontend

Frontend web application for **SuqFlow (ሱቅፍሎው)** built with HTML, CSS, and Vanilla JavaScript (ES Modules), implementing the exact Light Mode and Dark Mode UI/UX design from `../design/stitch_suqflow_management_system_ui_ux.zip`.

## Pages

- `index.html` — Public Home Page (pill navbar, 3 role cards, stacked hero headlines, hero photo with telemetry overlay, slide switcher `01/02/03`, theme toggle)
- `login.html` — Split-screen Login Page with automatic role detection (`POST /api/v1/auth/login`)
- `pages/owner/dashboard.html` — Owner Dashboard (260px sidebar, Overview KPIs & chart, Users, Products, Inventory, Customers, Sales History, Debts, Expenses, Product Requests, Business Reports, Audit Logs, Notifications)
- `pages/cashier/dashboard.html` — Cashier POS Register (search, multi-product cart, qty controls, single **Sell** button, payment modal for `CASH`/`BANK`/`BORROW`/`MULTIPLE` with multi-customer borrow, Sales History & own-sale cancellation, Customers & Borrow repayments, Product Requests, Daily Closing)
- `pages/supplier-manager/dashboard.html` — Supplier Manager Inventory Hub (Overview, Product IN with supplier & acquisition expenses, Product OUT with reason/expiry details, Suppliers CRUD, Stock Movements, Product Requests, Low-Stock Alerts, Notifications)

## Structure

- `assets/images/home/hero-market.png` — Extracted hero image from design ZIP
- `assets/images/logo/suqflow-logo.png` — Extracted SuqFlow logo from design ZIP
- `css/base/styles.css` — Light Mode & Dark Mode design tokens, typography, utilities
- `css/layout/shell.css` — Sidebar & role topbar shells, responsive drawers
- `css/components/components.css` — Cards, KPIs, buttons, badges, inputs, tables, pagination, modals, toasts
- `css/pages/` — `home.css`, `login.css`, `owner.css`, `cashier.css`
- `js/config/config.js` — API base URL (`/api/v1`), roles, storage keys
- `js/services/api.js` — JWT-authenticated REST API client
- `js/components/` — `theme.js`, `ui.js`, `notifications.js`
- `js/auth/` — `auth.js`, `login.js`
- `js/main.js`, `js/owner/dashboard.js`, `js/cashier/dashboard.js`, `js/supplier-manager/dashboard.js`

## Running Locally

Start the Express backend in `../backend` (`npm run dev`), then open `http://localhost:3000`.
