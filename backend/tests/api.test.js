process.env.NODE_ENV = 'test';

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { setPool } from '../config/db.js';
import { createMockPool } from './helpers/mockDb.js';
import app from '../src/app.js';

let server;
let baseUrl;
let mockPool;

let ownerToken;
let cashierToken;
let managerToken;

let categoryId;
let supplierId;
let sugarId;
let oilId;
let customerId;
let splitSaleId;
let splitSaleReceipt;
let debtId;
let expenseId;

async function api(method, path, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json();
  return { status: res.status, body: data };
}

before(async () => {
  mockPool = createMockPool();
  setPool(mockPool);
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe('SuqFlow API End-to-End Tests', () => {
  it('GET /api/health returns ok', async () => {
    const res = await api('GET', '/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.service, 'SuqFlow API');
  });

  it('returns 404 for unknown API route', async () => {
    const res = await api('GET', '/api/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
  });

  it('bootstraps first owner account and closes public registration', async () => {
    const reg = await api('POST', '/api/auth/register', {
      body: {
        full_name: 'Abel Owner',
        username: 'owner',
        email: 'owner@suqflow.test',
        password: 'Password123!',
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.data.user.role, 'owner');
    assert.ok(reg.body.data.token);
    ownerToken = reg.body.data.token;

    // Second public registration must be rejected
    const reg2 = await api('POST', '/api/auth/register', {
      body: {
        full_name: 'Attacker',
        username: 'hacker',
        password: 'Password123!',
      },
    });
    assert.equal(reg2.status, 403);
  });

  it('rejects invalid login and returns profile for valid login', async () => {
    const bad = await api('POST', '/api/auth/login', {
      body: { username: 'owner', password: 'wrong' },
    });
    assert.equal(bad.status, 401);

    const ok = await api('POST', '/api/auth/login', {
      body: { username: 'owner', password: 'Password123!' },
    });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.data.token);

    const me = await api('GET', '/api/auth/me', { token: ownerToken });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.username, 'owner');
  });

  it('allows owner to create cashier and supplier_manager and enforces RBAC', async () => {
    const cRes = await api('POST', '/api/users', {
      token: ownerToken,
      body: {
        full_name: 'Sara Cashier',
        username: 'cashier1',
        password: 'Password123!',
        role: 'cashier',
      },
    });
    assert.equal(cRes.status, 201);

    const mRes = await api('POST', '/api/users', {
      token: ownerToken,
      body: {
        full_name: 'Dawit Manager',
        username: 'manager1',
        password: 'Password123!',
        role: 'supplier_manager',
      },
    });
    assert.equal(mRes.status, 201);

    cashierToken = (
      await api('POST', '/api/auth/login', {
        body: { username: 'cashier1', password: 'Password123!' },
      })
    ).body.data.token;

    managerToken = (
      await api('POST', '/api/auth/login', {
        body: { username: 'manager1', password: 'Password123!' },
      })
    ).body.data.token;

    // Cashier cannot manage users, expenses, audit logs, or financial P&L
    assert.equal((await api('GET', '/api/users', { token: cashierToken })).status, 403);
    assert.equal((await api('GET', '/api/expenses', { token: cashierToken })).status, 403);
    assert.equal((await api('GET', '/api/audit-logs', { token: cashierToken })).status, 403);
    assert.equal((await api('GET', '/api/reports/profit-loss', { token: cashierToken })).status, 403);

    // Supplier manager cannot create sales or view expenses
    assert.equal((await api('GET', '/api/sales', { token: managerToken })).status, 403);
    assert.equal((await api('GET', '/api/expenses', { token: managerToken })).status, 403);
  });

  it('supplier_manager manages categories, suppliers, products, and inventory', async () => {
    const cat = await api('POST', '/api/categories', {
      token: managerToken,
      body: { name: 'Groceries', description: 'Staple food items' },
    });
    assert.equal(cat.status, 201);
    categoryId = cat.body.data.id;

    const sup = await api('POST', '/api/suppliers', {
      token: managerToken,
      body: { name: 'Addis Wholesale', contact_person: 'Kebede', phone: '+251911111111' },
    });
    assert.equal(sup.status, 201);
    supplierId = sup.body.data.id;

    const sugar = await api('POST', '/api/products', {
      token: managerToken,
      body: {
        sku: 'SUG-1KG',
        name: 'Sugar (1kg)',
        category_id: categoryId,
        supplier_id: supplierId,
        unit: 'kg',
        cost_price: 80,
        selling_price: 100,
        stock_quantity: 10,
        reorder_level: 5,
      },
    });
    assert.equal(sugar.status, 201);
    sugarId = sugar.body.data.id;

    const oil = await api('POST', '/api/products', {
      token: managerToken,
      body: {
        sku: 'OIL-1L',
        name: 'Cooking Oil (1L)',
        category_id: categoryId,
        supplier_id: supplierId,
        unit: 'liter',
        cost_price: 180,
        selling_price: 220,
        stock_quantity: 8,
        reorder_level: 3,
      },
    });
    assert.equal(oil.status, 201);
    oilId = oil.body.data.id;

    // Restock sugar by 5 -> 15
    const restock = await api('POST', '/api/inventory/restock', {
      token: managerToken,
      body: { product_id: sugarId, quantity: 5, unit_cost: 80, reason: 'Morning delivery' },
    });
    assert.equal(restock.status, 201);
    assert.equal(restock.body.data.product.stock_quantity, 15);

    // Adjust damage -1 -> 14
    const adj = await api('POST', '/api/inventory/adjust', {
      token: managerToken,
      body: { product_id: sugarId, movement_type: 'damage', quantity: 1, reason: 'Torn bag' },
    });
    assert.equal(adj.status, 201);
    assert.equal(adj.body.data.product.stock_quantity, 14);
  });

  it('creates customer and executes multi-product sale with split payments + borrow', async () => {
    const cust = await api('POST', '/api/customers', {
      token: cashierToken,
      body: { full_name: 'Abebe Kebede', phone: '+251922334455', credit_limit: 500 },
    });
    assert.equal(cust.status, 201);
    customerId = cust.body.data.id;

    // Reject borrow without customer
    const noCust = await api('POST', '/api/sales', {
      token: cashierToken,
      body: {
        items: [{ product_id: sugarId, quantity: 1 }],
        payments: [{ payment_method: 'borrow', amount: 100 }],
      },
    });
    assert.equal(noCust.status, 400);

    // Reject insufficient stock (rolls back transaction)
    const noStock = await api('POST', '/api/sales', {
      token: cashierToken,
      body: {
        items: [{ product_id: sugarId, quantity: 999 }],
        payments: [{ payment_method: 'cash', amount: 99900 }],
      },
    });
    assert.equal(noStock.status, 400);
    assert.equal(noStock.body.error.code, 'INSUFFICIENT_STOCK');

    // Valid multi-product sale:
    // 10 Sugar @ 100 = 1000 (stock 14 -> 4, below reorder 5 -> triggers low_stock notification!)
    // 2 Oil @ 220 = 440 (stock 8 -> 6)
    // Total = 1440
    // Split payment: 500 cash + 640 telebirr + 300 borrow
    const sale = await api('POST', '/api/sales', {
      token: cashierToken,
      body: {
        customer_id: customerId,
        items: [
          { product_id: sugarId, quantity: 10 },
          { product_id: oilId, quantity: 2 },
        ],
        payments: [
          { payment_method: 'cash', amount: 500 },
          { payment_method: 'telebirr', amount: 640, reference_code: 'TB-12345' },
          { payment_method: 'borrow', amount: 300 },
        ],
        debt_due_date: '2026-12-31',
      },
    });
    assert.equal(sale.status, 201);
    assert.equal(sale.body.data.total_amount, 1440);
    assert.equal(sale.body.data.amount_paid, 1140);
    assert.equal(sale.body.data.debt_amount, 300);
    assert.equal(sale.body.data.payment_status, 'partial');
    assert.equal(sale.body.data.payments.length, 3);
    assert.ok(sale.body.data.debt);

    splitSaleId = sale.body.data.id;
    splitSaleReceipt = sale.body.data.receipt_number;
    debtId = sale.body.data.debt.id;

    // Verify receipt lookup
    const byReceipt = await api('GET', `/api/sales/receipt/${splitSaleReceipt}`, {
      token: cashierToken,
    });
    assert.equal(byReceipt.status, 200);
    assert.equal(byReceipt.body.data.id, splitSaleId);

    // Verify stock deducted
    const sugarAfter = await api('GET', `/api/products/${sugarId}`, { token: cashierToken });
    assert.equal(sugarAfter.body.data.stock_quantity, 4);

    // Verify low-stock notification reached supplier_manager
    const mgrNotifs = await api('GET', '/api/notifications', { token: managerToken });
    assert.equal(mgrNotifs.status, 200);
    assert.ok(mgrNotifs.body.data.some((n) => n.type === 'low_stock'));
  });

  it('records partial debt repayment and rejects overpayment', async () => {
    const over = await api('POST', `/api/debts/${debtId}/payments`, {
      token: cashierToken,
      body: { amount: 500, payment_method: 'cash' },
    });
    assert.equal(over.status, 400);

    const pay = await api('POST', `/api/debts/${debtId}/payments`, {
      token: cashierToken,
      body: { amount: 120, payment_method: 'cbe_birr', reference_code: 'CBE-99' },
    });
    assert.equal(pay.status, 201);
    assert.equal(pay.body.data.debt.amount_paid, 120);
    assert.equal(pay.body.data.debt.remaining_balance, 180);
    assert.equal(pay.body.data.debt.status, 'partial');

    const cust = await api('GET', `/api/customers/${customerId}`, { token: cashierToken });
    assert.equal(cust.body.data.current_debt, 180);
  });

  it('cancels a completed sale, restores stock, and clears remaining linked debt', async () => {
    // Cashier cannot cancel sale
    const forbiddenCancel = await api('POST', `/api/sales/${splitSaleId}/cancel`, {
      token: cashierToken,
      body: { reason: 'Customer changed mind' },
    });
    assert.equal(forbiddenCancel.status, 403);

    // Owner cancels sale
    const cancel = await api('POST', `/api/sales/${splitSaleId}/cancel`, {
      token: ownerToken,
      body: { reason: 'Wrong order recorded' },
    });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.body.data.status, 'cancelled');

    // Cannot cancel twice
    const twice = await api('POST', `/api/sales/${splitSaleId}/cancel`, {
      token: ownerToken,
      body: { reason: 'Retry' },
    });
    assert.equal(twice.status, 409);

    // Stock restored: sugar back to 14, oil back to 8
    const sugar = await api('GET', `/api/products/${sugarId}`, { token: ownerToken });
    const oil = await api('GET', `/api/products/${oilId}`, { token: ownerToken });
    assert.equal(sugar.body.data.stock_quantity, 14);
    assert.equal(oil.body.data.stock_quantity, 8);

    // Remaining customer debt cleared to 0
    const cust = await api('GET', `/api/customers/${customerId}`, { token: ownerToken });
    assert.equal(cust.body.data.current_debt, 0);
  });

  it('records active sale, expense, notifications, audit logs, and financial reports', async () => {
    // Create active cash sale: 4 Sugar @ 100 = 400 (COGS = 4 * 80 = 320, gross profit = 80)
    const sale2 = await api('POST', '/api/sales', {
      token: cashierToken,
      body: {
        items: [{ product_id: sugarId, quantity: 4 }],
        payments: [{ payment_method: 'cash', amount: 500 }],
      },
    });
    assert.equal(sale2.status, 201);
    assert.equal(sale2.body.data.change_amount, 100);
    assert.equal(sale2.body.data.amount_paid, 400);

    // Record expense
    const exp = await api('POST', '/api/expenses', {
      token: ownerToken,
      body: {
        category: 'utilities',
        title: 'Electricity bill',
        amount: 50,
        payment_method: 'telebirr',
      },
    });
    assert.equal(exp.status, 201);
    expenseId = exp.body.data.id;

    // Reports: Profit & Loss -> revenue 400, COGS 320, gross profit 80, expenses 50, net profit 30
    const pnl = await api('GET', '/api/reports/profit-loss', { token: ownerToken });
    assert.equal(pnl.status, 200);
    assert.equal(pnl.body.data.revenue.net_sales, 400);
    assert.equal(pnl.body.data.cost_of_goods_sold, 320);
    assert.equal(pnl.body.data.gross_profit, 80);
    assert.equal(pnl.body.data.expenses.total_expenses, 50);
    assert.equal(pnl.body.data.net_profit, 30);

    // Sales report excludes cancelled sale from net_sales and counts 1 cancelled
    const salesRep = await api('GET', '/api/reports/sales', { token: ownerToken });
    assert.equal(salesRep.status, 200);
    assert.equal(salesRep.body.data.summary.total_transactions, 1);
    assert.equal(salesRep.body.data.summary.net_sales, 400);
    assert.equal(salesRep.body.data.summary.cancelled_transactions, 1);

    // Inventory report accessible by supplier_manager
    const invRep = await api('GET', '/api/reports/inventory', { token: managerToken });
    assert.equal(invRep.status, 200);
    assert.equal(invRep.body.data.valuation.total_products, 2);

    // Audit logs recorded key events
    const logs = await api('GET', '/api/audit-logs', { token: ownerToken });
    assert.equal(logs.status, 200);
    assert.ok(logs.body.meta.pagination.total >= 5);

    // Mark notifications read
    const readAll = await api('PATCH', '/api/notifications/read-all', { token: ownerToken });
    assert.equal(readAll.status, 200);

    // Delete expense
    const delExp = await api('DELETE', `/api/expenses/${expenseId}`, { token: ownerToken });
    assert.equal(delExp.status, 200);
  });
});
