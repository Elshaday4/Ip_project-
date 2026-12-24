# SuqFlow Backend

Backend API service for **SuqFlow (ሱቅፍሎው)** built with Node.js (ES Modules), Express.js, and MySQL.

## Structure

- `src/app.js` — Express application configuration and static hosting for `../frontend`
- `src/server.js` — HTTP server entry point
- `config/` — Database connection pool (`db.js`) and environment configuration
- `routes/` — Express route definitions
- `controllers/` — Request handlers
- `services/` — Business logic layer
- `models/` — Data access layer
- `middleware/` — Express middleware
- `validators/` — Request validation helpers
- `utils/` — Shared utilities
- `tests/` — Automated backend tests
- `.env.example` — Environment variable template

## Setup

1. Copy `.env.example` to `.env` and set your local MySQL credentials.
2. Install dependencies from the repository root (`npm install`) or inside `backend/` (`npm install`).
3. Start the server:
   ```bash
   npm run dev
   ```

## Existing Endpoints

- `GET /api/health` — Returns `{ "status": "ok", "service": "SuqFlow API" }`
