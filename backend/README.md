# SuqFlow Backend

Backend API service for **SuqFlow (ሱቅፍሎው)** built with Node.js (ES Modules), Express.js, MySQL, JWT, and bcrypt in a layered architecture.

## Architecture

- `src/app.js` — Express application configuration, security middleware, API routing, and static hosting for `../frontend`
- `src/server.js` — HTTP server entry point with graceful shutdown
- `src/migrate.js` — SQL migration runner reading from `../database/migrations/`
- `src/seed.js` — Development seed script (creates initial owner account with bcrypt + loads `../database/seed.sql`)
- `config/` — Environment (`env.js`), MySQL pool & transactions (`db.js`), domain constants (`constants.js`)
- `routes/` — Express route definitions with RBAC middleware
- `controllers/` — Thin HTTP request/response handlers
- `services/` — Business logic, transactions, notifications, and audit logging
- `models/` — Parameterized MySQL data access layer
- `middleware/` — Authentication, RBAC authorization, validation, rate limiting, audit metadata, error handling
- `validators/` — Request payload and query validators
- `utils/` — AppError, asyncHandler, response helpers, pagination, money rounding, receipt generator, bcrypt & JWT wrappers
- `tests/` — Unit and end-to-end API tests (`node --test`)

## Roles

- `owner` — Full system access (users, products, categories, suppliers, customers, inventory, sales, sale cancellation, debts, expenses, notifications, audit logs, financial reports)
- `cashier` — POS sales (including split payments and borrow), customers, debt repayments, product catalog read, notifications
- `supplier_manager` — Suppliers, categories, products, inventory restock/adjustments, low stock alerts, inventory reports, notifications

## API Endpoints

- `GET /api/health` — Service health check
- `POST /api/auth/register` — Bootstrap initial owner account (only when no users exist)
- `POST /api/auth/login` — Login and receive JWT
- `GET /api/auth/me` — Get authenticated user profile
- `PUT /api/auth/change-password` — Change current user password
- `GET|POST /api/users`, `GET|PUT|DELETE /api/users/:id` — User & role management (`owner`)
- `GET|POST /api/categories`, `GET|PUT|DELETE /api/categories/:id` — Product categories
- `GET|POST /api/products`, `GET /api/products/low-stock`, `GET|PUT|DELETE /api/products/:id` — Product catalog
- `GET|POST /api/customers`, `GET|PUT|DELETE /api/customers/:id` — Customers & credit limits
- `GET|POST /api/suppliers`, `GET|PUT|DELETE /api/suppliers/:id` — Suppliers
- `GET /api/inventory/movements`, `GET /api/inventory/low-stock`, `POST /api/inventory/restock`, `POST /api/inventory/adjust` — Inventory tracking & adjustments
- `GET|POST /api/sales`, `GET /api/sales/:id`, `GET /api/sales/receipt/:receiptNumber`, `POST /api/sales/:id/cancel` — Multi-product sales, split payments (`cash`, `telebirr`, `cbe_birr`, `bank_transfer`, `card`, `borrow`), and sale cancellation
- `GET|POST /api/debts`, `GET /api/debts/:id`, `POST /api/debts/:id/payments`, `POST /api/debts/:id/cancel` — Borrow/debt management & repayments
- `GET|POST /api/expenses`, `GET|PUT|DELETE /api/expenses/:id` — Shop expenses (`owner`)
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all` — Notifications & alerts
- `GET /api/audit-logs` — Audit trail (`owner`)
- `GET /api/reports/dashboard|sales|profit-loss|expenses|debts|inventory` — Financial & inventory reports

## Setup

1. Copy `.env.example` to `.env` and fill in your local MySQL credentials and a strong `JWT_SECRET`.
2. Install dependencies from the repository root (`npm install`).
3. Run database migrations:
   ```bash
   npm --workspace=backend run migrate
   ```
4. Optionally seed sample data and the default owner account:
   ```bash
   npm --workspace=backend run seed
   ```
5. Start the server:
   ```bash
   npm run dev
   ```
6. Run tests:
   ```bash
   npm test
   ```
