# SuqFlow Backend

Backend API service for **SuqFlow (ሱቅፍሎው)** built with Node.js (ES Modules), Express.js, MySQL (`mysql2`), JWT, `bcrypt`, `express-validator`, `helmet`, `cors`, `morgan`, and tested with **Jest** + **Supertest**.

## Layered Architecture

`Routes → Middleware → Controllers → Services → Models → MySQL`

```text
backend/
├── src/
│   ├── app.js          # Express setup, security middleware, /api/v1 mounting, static ../frontend
│   ├── server.js       # HTTP server entry point with graceful shutdown
│   ├── migrate.js      # SQL migration runner (../database/migrations/)
│   └── seed.js         # OWNER account seeder (bcrypt) + ../database/seed.sql loader
├── config/
│   ├── db.js           # MySQL connection pool & transaction helper
│   ├── environment.js  # Environment variable loader & validation
│   └── constants.js    # Roles, payment modes, statuses, audit actions
├── routes/
├── controllers/
├── services/
├── models/
├── middleware/
├── validators/
├── utils/
├── tests/
├── jest.config.js
├── .env.example
├── package.json
└── README.md
```

## Roles

- **`OWNER`** — Full access: manage `CASHIER` & `SUPPLIER_MANAGER` accounts, products, customers, suppliers, inventory, sales, expenses, product requests, notifications, audit logs, and financial reports.
- **`CASHIER`** — Search products, check availability, process multi-product sales (`CASH`, `BANK`, `BORROW`, `MULTIPLE`), manage customers & debts/repayments, view own sales history, cancel **own** sales (with mandatory reason), submit product requests.
- **`SUPPLIER_MANAGER`** — Manage suppliers, record **Product IN** (with supplier & transport/loading/other expenses) and **Product OUT** (damage/expiry/removal), view stock movements, handle product requests, view inventory report, receive stock notifications.

> **No public registration.** Only `OWNER` can create `CASHIER` and `SUPPLIER_MANAGER` accounts via `POST /api/v1/users`. Run `npm --workspace=backend run seed` to create the initial `OWNER` user from `.env`.

## API Endpoints (`/api/v1`)

| Module | Endpoints | Access |
| :--- | :--- | :--- |
| Health | `GET /api/health`, `GET /api/v1/health` | Public |
| Auth | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `PUT /auth/change-password` | Public / Auth |
| Users | `GET\|POST /users`, `GET\|PUT\|DELETE /users/:id` | `OWNER` |
| Products | `GET /products`, `GET /products/low-stock`, `GET /products/:id/availability`, `GET /products/:id` | Auth |
| Products (Write) | `POST /products`, `PUT /products/:id`, `DELETE /products/:id` | `OWNER` |
| Customers | `GET\|POST /customers`, `GET\|PUT /customers/:id` | `OWNER`, `CASHIER` |
| Suppliers | `GET\|POST /suppliers`, `GET\|PUT /suppliers/:id` | `OWNER`, `SUPPLIER_MANAGER` |
| Inventory | `GET /inventory/movements`, `GET /inventory/low-stock`, `POST /inventory/in`, `POST /inventory/out` | `OWNER`, `SUPPLIER_MANAGER` |
| Sales | `GET\|POST /sales`, `GET /sales/receipt/:receiptNumber`, `GET /sales/:id`, `POST /sales/:id/cancel` | `OWNER`, `CASHIER` (own sales) |
| Debts | `GET\|POST /debts`, `GET /debts/borrow/:borrowId`, `GET /debts/:id`, `POST /debts/:id/repayments` | `OWNER`, `CASHIER` |
| Expenses | `GET\|POST /expenses`, `GET\|PUT /expenses/:id` | `OWNER` |
| Product Requests | `GET /product-requests`, `GET /product-requests/:id`, `POST /product-requests`, `PATCH /product-requests/:id/status` | Auth (RBAC per action) |
| Notifications | `GET /notifications`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` | Auth |
| Audit Logs | `GET /audit-logs` | `OWNER` |
| Reports | `GET /reports/dashboard`, `GET /reports/financial`, `GET /reports/sales`, `GET /reports/inventory` | `OWNER` (`inventory`: + `SUPPLIER_MANAGER`) |

## Setup & Commands

1. Copy `.env.example` to `.env` and fill in MySQL credentials and a strong `JWT_SECRET`.
2. Install dependencies: `npm --prefix backend install` (or `npm install` at root).
3. Run migrations: `npm --workspace=backend run migrate`.
4. Seed initial `OWNER` user and sample data: `npm --workspace=backend run seed`.
5. Run server: `npm run dev` (or `npm start`).
6. Run tests (Jest + Supertest): `npm test`.
