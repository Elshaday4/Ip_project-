# SuqFlow (ሱቅፍሎው)

Small Business Inventory and Sales Management System.

## Technology Stack

- **Frontend:** HTML, CSS, Vanilla JavaScript
- **Backend:** Node.js (ES Modules), Express.js
- **Database:** MySQL

## Project Structure

```text
SuqFlow/
├── frontend/
│   ├── pages/         # HTML views
│   ├── css/           # Stylesheets
│   ├── js/            # Client-side scripts
│   ├── components/    # Reusable UI components
│   └── assets/        # Images, icons, and static media
├── backend/
│   ├── config/        # Database and environment configuration
│   ├── routes/        # Express route definitions
│   ├── controllers/   # Request handlers
│   ├── models/        # Data access layer
│   ├── middleware/    # Express middleware
│   ├── app.js         # Express application setup
│   └── server.js      # HTTP server entry point
├── database/
│   └── schema.sql     # MySQL database schema
├── .env.example       # Environment variable template
├── .gitignore         # Git ignore rules
├── LICENSE            # Repository license
├── README.md          # Project documentation
└── package.json       # Node.js package manifest (ES Modules)
```

## Setup

1. Copy `.env.example` to `.env` and fill in your local MySQL credentials.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Initialize the database schema in `database/schema.sql`.
4. Start the server:
   ```bash
   npm run dev
   ```
