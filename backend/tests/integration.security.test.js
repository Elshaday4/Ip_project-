import { beforeAll, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import { setPool } from '../config/db.js';
import { createMockPool } from './helpers/mockDb.js';
import { hashPassword } from '../utils/password.js';
import app from '../src/app.js';

let mockPool;
let ownerId;
let ownerToken;
let cashierToken;
let managerToken;
let productId;
let customerId;

beforeAll(async () => {
  mockPool = createMockPool();
  setPool(mockPool);

  const hash = await hashPassword('OwnerPass123!');
  const inserted = mockPool.seedUser({
    full_name: 'Owner QA',
    username: 'owner_qa',
    email: 'owner_qa@suqflow.test',
    phone: '+251911000010',
    password_hash: hash,
    role: 'OWNER',
    is_active: 1,
    token_version: 0,
    last_login_at: null,
  });
  ownerId = inserted.insertId;

  ownerToken = (
    await request(app).post('/api/v1/auth/login').send({ username: 'owner_qa', password: 'OwnerPass123!' })
  ).body.data.token;

  await request(app)
    .post('/api/v1/users')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ full_name: 'Cashier QA', username: 'cashier_qa', password: 'Password123!', role: 'CASHIER' });
  cashierToken = (
    await request(app).post('/api/v1/auth/login').send({ username: 'cashier_qa', password: 'Password123!' })
  ).body.data.token;

  await request(app)
    .post('/api/v1/users')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ full_name: 'Manager QA', username: 'manager_qa', password: 'Password123!', role: 'SUPPLIER_MANAGER' });
  managerToken = (
    await request(app).post('/api/v1/auth/login').send({ username: 'manager_qa', password: 'Password123!' })
  ).body.data.token;

  productId = (
    await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        sku: 'QA-ITEM-1',
        name: 'QA Rice 1kg',
        category: 'Groceries',
        cost_price: 50,
        selling_price: 100,
        stock_quantity: 5,
        reorder_level: 2,
      })
  ).body.data.id;

  customerId = (
    await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ full_name: 'QA Customer', phone: '+251922000099' })
  ).body.data.id;
});

describe('Security, Validation, Concurrency & Edge-Case Integration Tests', () => {
  test('Rejects invalid ID route params with 400 INVALID_ID', async () => {
    const r1 = await request(app).get('/api/v1/products/abc').set('Authorization', `Bearer ${ownerToken}`);
    expect(r1.status).toBe(400);
    expect(r1.body.error.code).toBe('INVALID_ID');

    const r2 = await request(app).post('/api/v1/sales/0/cancel').set('Authorization', `Bearer ${ownerToken}`).send({ reason: 'test' });
    expect(r2.status).toBe(400);
    expect(r2.body.error.code).toBe('INVALID_ID');

    const r3 = await request(app).get('/api/v1/users/1.5').set('Authorization', `Bearer ${ownerToken}`);
    expect(r3.status).toBe(400);
    expect(r3.body.error.code).toBe('INVALID_ID');
  });

  test('Handles SQL injection-like inputs safely', async () => {
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: "' OR 1=1 --", password: "' OR 1=1 --" });
    expect(login.status).toBe(401);

    const search = await request(app)
      .get("/api/v1/products?search=' OR 1=1 --")
      .set('Authorization', `Bearer ${cashierToken}`);
    expect(search.status).toBe(200);
    expect(search.body.data.length).toBe(0);
  });

  test('Prevents OWNER demotion, self-deactivation, and duplicate username/phone', async () => {
    const demote = await request(app)
      .put(`/api/v1/users/${ownerId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ role: 'CASHIER' });
    expect(demote.status).toBe(400);

    const selfDeact = await request(app)
      .delete(`/api/v1/users/${ownerId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(selfDeact.status).toBe(400);

    // Product ID is auto-generated, so two creates produce distinct SKUs
    const autoP = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Auto SKU Product', cost_price: 10, selling_price: 20 });
    expect(autoP.status).toBe(201);
    expect(autoP.body.data.sku).toMatch(/^PRD-/);

    const dupUser = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ full_name: 'Dup', username: 'cashier_qa', password: 'Password123!', role: 'CASHIER' });
    expect(dupUser.status).toBe(409);

    const dupPhone = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ full_name: 'Dup Cust', phone: '+251922000099' });
    expect(dupPhone.status).toBe(409);
  });

  test('Rejects invalid/tampered JWT tokens', async () => {
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(res.status).toBe(401);
  });

  test('Product OUT cannot exceed available stock', async () => {
    const res = await request(app)
      .post('/api/v1/inventory/out')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ product_id: productId, quantity: 99, reason: 'Expired' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
  });

  test('Sale cancellation requires a mandatory reason', async () => {
    const sale = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        items: [{ product_id: productId, quantity: 1 }],
        payment_mode: 'CASH',
      });
    expect(sale.status).toBe(201);

    const noReason = await request(app)
      .post(`/api/v1/sales/${sale.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ reason: '   ' });
    expect(noReason.status).toBe(400);

    // Restore stock for concurrency test
    await request(app)
      .post(`/api/v1/sales/${sale.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ reason: 'Cleanup before concurrency test' });
  });

  test('Split-payment sale exposes exact cash_amount, bank_amount, borrow_amount in listSales', async () => {
    // Issue Owner Borrow ID first
    const bidRes = await request(app)
      .post('/api/v1/borrow-ids')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ customer_id: customerId });
    const borrowCode = bidRes.body.data.borrow_id;

    // 5 units @ 100 = 500 ETB -> 100 CASH + 150 BANK + 250 BORROW
    const sale = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        items: [{ product_id: productId, quantity: 5 }],
        payment_mode: 'MULTIPLE',
        allocations: [
          { method: 'CASH', amount: 100 },
          { method: 'BANK', amount: 150, reference_code: 'BNK-1' },
          { method: 'BORROW', amount: 250, borrow_id: borrowCode },
        ],
      });
    expect(sale.status).toBe(201);
    const saleId = sale.body.data.id;
    const debtId = sale.body.data.debts[0].id;

    const listRes = await request(app).get('/api/v1/sales').set('Authorization', `Bearer ${cashierToken}`);
    const row = listRes.body.data.find((s) => s.id === saleId);
    expect(row.cash_amount).toBe(100);
    expect(row.bank_amount).toBe(150);
    expect(row.borrow_amount).toBe(250);

    // Partially repay 100 ETB on the debt, then cancel the sale
    const repay = await request(app)
      .post(`/api/v1/debts/${debtId}/repayments`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ amount: 100, method: 'CASH' });
    expect(repay.status).toBe(201);

    const cancel = await request(app)
      .post(`/api/v1/sales/${saleId}/cancel`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ reason: 'Returned after partial repayment' });
    expect(cancel.status).toBe(200);

    // Historical repayment record must be preserved while debt is CANCELLED and outstanding = 0
    const debtAfter = await request(app).get(`/api/v1/debts/${debtId}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(debtAfter.body.data.status).toBe('CANCELLED');
    expect(debtAfter.body.data.outstanding_balance).toBe(0);
    expect(debtAfter.body.data.repayments.length).toBe(1);
    expect(debtAfter.body.data.repayments[0].amount).toBe(100);
  });

  test('Frontend pages and assets serve 200 OK', async () => {
    for (const url of ['/', '/login.html', '/pages/owner/dashboard.html', '/pages/cashier/dashboard.html', '/pages/supplier-manager/dashboard.html']) {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
    }
  });
});
