# SuqFlow (ሱቅፍሎው)

Small Business Inventory and Sales Management System for Ethiopian local shops.

## Technology Stack

- **Frontend:** HTML, CSS, Vanilla JavaScript
- **Backend:** Node.js (ES Modules), Express.js
- **Database:** MySQL

## Project Structure

```text
SuqFlow/
├── frontend/
│   ├── index.html          # Public entry page
│   ├── assets/
│   │   ├── images/
│   │   │   ├── logo/
│   │   │   ├── home/
│   │   │   └── products/
│   │   ├── icons/
│   │   └── fonts/
│   ├── pages/
│   │   ├── owner/
│   │   ├── cashier/
│   │   └── supplier-manager/
│   ├── css/
│   │   ├── base/           # Global base styles (styles.css)
│   │   ├── layout/
│   │   ├── components/
│   │   └── pages/
│   ├── js/
│   │   ├── main.js         # Frontend entry script
│   │   ├── config/
│   │   ├── auth/
│   │   ├── components/
│   │   ├── owner/
│   │   ├── cashier/
│   │   ├── supplier-manager/
│   │   └── services/
│   └── README.md
├── backend/
│   ├── src/
│   │   ├── app.js          # Express application setup
│   │   └── server.js       # HTTP server entry point
│   ├── config/
│   │   └── db.js           # MySQL connection pool
│   ├── routes/
│   ├── controllers/
│   ├── services/
│   ├── models/
│   ├── middleware/
│   ├── validators/
│   ├── utils/
│   ├── tests/
│   ├── .env.example        # Environment variable template
│   ├── package.json        # Backend package manifest (ES Modules)
│   └── README.md
├── database/
│   ├── schema.sql          # MySQL database schema
│   └── migrations/
├── docs/                   # Project documentation
├── design/                 # UI/UX design assets
├── .gitignore
├── LICENSE
├── package.json            # Root workspace manifest
└── README.md
```

## Setup

1. Copy `backend/.env.example` to `backend/.env` and fill in your local MySQL credentials.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Apply all database migrations (`database/migrations/001`–`009`):
   ```bash
   npm --workspace=backend run migrate
   ```
   *(Note: `database/schema.sql` is the legacy Migration 001 snapshot only; always use `migrate` for a complete schema.)*
4. Start the server:
   ```bash
   npm run dev
   ```
5. Open `http://localhost:3000` in your browser (API health check with live DB ping: `http://localhost:3000/api/v1/health`).
6. Run the automated backend test suite:
   ```bash
   npm test
   ```

## Current Status

SuqFlow includes role-based dashboards (`Owner`, `Cashier`, and `Stock Manager`), `frontend/login.html`, package-size-based inventory variants with unique barcodes, POS sales with cash/bank/credit/split payments, 16-digit National ID (`FAN`) credit tracking with automatic returning-buyer lookup, procurement with partial-delivery tracking, daily closing reports (CSV export), expense tracking, annual tax savings reserve, notifications, audit logs, and automated Jest + Supertest test suites.
