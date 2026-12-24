# SuqFlow (ሱቅፍሎው)

Small Business Inventory and Sales Management System for Ethiopian local shops.

## Technology Stack

- **Frontend:** HTML, CSS, Vanilla JavaScript
- **Backend:** Node.js (ES Modules), Express.js
- **Database:** MySQL

## Project Structure

```text
SuqFlow/
├── client/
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
├── server/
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
│   ├── package.json        # Server package manifest (ES Modules)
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

1. Copy `server/.env.example` to `server/.env` and fill in your local MySQL credentials.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Initialize the database schema in `database/schema.sql`.
4. Start the server:
   ```bash
   npm run dev
   ```
5. Open `http://localhost:3000` in your browser (API health check: `http://localhost:3000/api/health`).

## Current Status

This repository has been restructured into the target `client/` and `server/` layout while preserving all existing code and history. Planned items not yet present in this repository (not created as empty placeholders) include role pages, `client/login.html`, `client/css/responsive.css`, `database/seed.sql`, `docs/*.md`, and `design/stitch_suqflow_management_system_ui_ux.zip`.
