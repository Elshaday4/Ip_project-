import { beforeAll, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import { setPool } from '../config/db.js';
import { createMockPool } from './helpers/mockDb.js';
import { hashPassword } from '../utils/password.js';
import app from '../src/app.js';

let mockPool;
let ownerToken;
let cashier1Token;
let cashier2Token;
let managerToken;

let supplierId;
let sugarId;
let oilId;
let customer1Id;
let customer2Id;
let multiSaleId;
let multiSaleReceipt;
let debt1Id;
let debt2Id;
let expenseId;

beforeAll(async () => {
  mockPool = createMockPool();
  setPool(mockPool);

  // Seed initial OWNER directly (no public registration)
  const passwordHash = await hashPassword('OwnerPass123!');
  mockPool.seedUser({
    full_name: 'Abel Owner',
    username: 'owner',
    email: 'owner@suqflow.test',
    phone: '+251911000001',
    password_hash: passwordHash,
    role: 'OWNER',
    is_active: 1,
    token_version: 0,
    last_login_at: null,
  });
});

describe('SuqFlow /api/v1 End-to-End Tests (Jest + Supertest)', () => {
  test('Health check works on /api/health and /api/v1/health', async () => {
    const legacy = await request(app).get('/api/health');
    expect(legacy.status).toBe(200);
    expect(legacy.body.status).toBe('ok');

    const v1 = await request(app).get('/api/v1/health');
    expect(v1.status).toBe(200);
    expect(v1.body.version).toBe('v1');
  });

  test('Public registration does not exist (404)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ full_name: 'Evil', username: 'evil', password: 'Password123!' });
    expect(res.status).toBe(404);
  });

  test('Authentication: login, me, invalid credentials, and logout revokes token', async () => {
    const bad = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'wrong' });
    expect(bad.status).toBe(401);

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'OwnerPass123!' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.role).toBe('OWNER');
    const tempToken = loginRes.body.data.token;

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tempToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.username).toBe('owner');

    // Logout revokes token via token_version increment
    const outRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${tempToken}`);
    expect(outRes.status).toBe(200);

    const afterLogout = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tempToken}`);
    expect(afterLogout.status).toBe(401);

    // Re-login for remaining tests
    const reLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'OwnerPass123!' });
    ownerToken = reLogin.body.data.token;
  });

  test('OWNER creates staff accounts and RBAC is strictly enforced', async () => {
    const c1 = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ full_name: 'Sara Cashier', username: 'cashier1', password: 'Password123!', role: 'CASHIER' });
    expect(c1.status).toBe(201);

    const c2 = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ full_name: 'Hanna Cashier', username: 'cashier2', password: 'Password123!', role: 'CASHIER' });
    expect(c2.status).toBe(201);

    const m = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ full_name: 'Dawit Manager', username: 'manager1', password: 'Password123!', role: 'SUPPLIER_MANAGER' });
    expect(m.status).toBe(201);

    // Cannot create another OWNER via staff creation endpoint
    const badOwner = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ full_name: 'Fake Owner', username: 'owner2', password: 'Password123!', role: 'OWNER' });
    expect(badOwner.status).toBe(400);

    cashier1Token = (await request(app).post('/api/v1/auth/login').send({ username: 'cashier1', password: 'Password123!' })).body.data.token;
    cashier2Token = (await request(app).post('/api/v1/auth/login').send({ username: 'cashier2', password: 'Password123!' })).body.data.token;
    managerToken = (await request(app).post('/api/v1/auth/login').send({ username: 'manager1', password: 'Password123!' })).body.data.token;

    // RBAC checks
    expect((await request(app).get('/api/v1/users').set('Authorization', `Bearer ${cashier1Token}`)).status).toBe(403);
    expect((await request(app).get('/api/v1/expenses').set('Authorization', `Bearer ${cashier1Token}`)).status).toBe(403);
    expect((await request(app).get('/api/v1/reports/financial').set('Authorization', `Bearer ${cashier1Token}`)).status).toBe(403);
    expect((await request(app).get('/api/v1/audit-logs').set('Authorization', `Bearer ${cashier1Token}`)).status).toBe(403);
    expect((await request(app).post('/api/v1/products').set('Authorization', `Bearer ${managerToken}`).send({ sku: 'X', name: 'X', cost_price: 1, selling_price: 2 })).status).toBe(403);
    expect((await request(app).get('/api/v1/sales').set('Authorization', `Bearer ${managerToken}`)).status).toBe(403);
  });

  test('Products CRUD, availability check, supplier & Inventory Product IN / OUT', async () => {
    const sup = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ name: 'Addis Wholesale', contact_person: 'Kebede', phone: '+251911222333' });
    expect(sup.status).toBe(201);
    supplierId = sup.body.data.id;

    const sugar = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        sku: 'SUG-1KG',
        name: 'Sugar (1kg)',
        category: 'Groceries',
        unit: 'kg',
        cost_price: 80,
        selling_price: 100,
        stock_quantity: 10,
        reorder_level: 5,
      });
    expect(sugar.status).toBe(201);
    sugarId = sugar.body.data.id;

    const oil = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        sku: 'OIL-1L',
        name: 'Cooking Oil (1L)',
        category: 'Groceries',
        unit: 'liter',
        cost_price: 180,
        selling_price: 250,
        stock_quantity: 5,
        reorder_level: 2,
      });
    expect(oil.status).toBe(201);
    oilId = oil.body.data.id;

    // Search & filter by category
    const search = await request(app)
      .get('/api/v1/products?category=Groceries&search=Sugar')
      .set('Authorization', `Bearer ${cashier1Token}`);
    expect(search.status).toBe(200);
    expect(search.body.data.length).toBe(1);

    // Product IN: +10 Sugar @ 80 + transport 50 + loading 30 = acquisition cost 880
    const pin = await request(app)
      .post('/api/v1/inventory/in')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        product_id: sugarId,
        quantity: 10,
        purchase_cost: 80,
        supplier_id: supplierId,
        transport_expense: 50,
        loading_expense: 30,
        other_expense: 0,
      });
    expect(pin.status).toBe(201);
    expect(pin.body.data.product.stock_quantity).toBe(20);
    expect(pin.body.data.movement.total_acquisition_cost).toBe(880);

    // Product OUT: -2 Sugar (damaged)
    const pout = await request(app)
      .post('/api/v1/inventory/out')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        product_id: sugarId,
        quantity: 2,
        reason: 'Damaged packaging',
        damage_or_expiry_details: 'Torn sack',
      });
    expect(pout.status).toBe(201);
    expect(pout.body.data.product.stock_quantity).toBe(18);

    // Verify Product IN/OUT created movement records
    const movements = await request(app)
      .get(`/api/v1/inventory/movements?product_id=${sugarId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(movements.status).toBe(200);
    expect(movements.body.data.length).toBeGreaterThanOrEqual(3);
  });

  test('Multi-product sale with MULTIPLE split payments and MULTIPLE borrow customers', async () => {
    const c1 = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({ full_name: 'Abebe Kebede', phone: '+251922000001' });
    customer1Id = c1.body.data.id;

    const c2 = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({ full_name: 'Tigist Alemu', phone: '+251922000002' });
    customer2Id = c2.body.data.id;

    // Owner issues Borrow IDs required for credit allocations
    const b1 = await request(app)
      .post('/api/v1/borrow-ids')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ customer_id: customer1Id });
    const borrowCode1 = b1.body.data.borrow_id;

    const b2 = await request(app)
      .post('/api/v1/borrow-ids')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ customer_id: customer2Id });
    const borrowCode2 = b2.body.data.borrow_id;

    // 1. Insufficient stock rolls back everything
    const noStock = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        items: [{ product_id: sugarId, quantity: 999 }],
        payment_mode: 'CASH',
      });
    expect(noStock.status).toBe(400);
    expect(noStock.body.error.code).toBe('INSUFFICIENT_STOCK');

    // Stock unchanged after rollback
    const sugarCheck = await request(app)
      .get(`/api/v1/products/${sugarId}`)
      .set('Authorization', `Bearer ${cashier1Token}`);
    expect(sugarCheck.body.data.stock_quantity).toBe(18);

    // 2. Payment mismatch rejected (tampered client price ignored -> server calculates 5*100 + 2*250 = 1000)
    const badTotal = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        items: [
          { product_id: sugarId, quantity: 5, unit_price: 1 },
          { product_id: oilId, quantity: 2, unit_price: 1 },
        ],
        payment_mode: 'MULTIPLE',
        allocations: [
          { method: 'CASH', amount: 10 },
          { method: 'BANK', amount: 10 },
        ],
      });
    expect(badTotal.status).toBe(400);
    expect(badTotal.body.error.code).toBe('PAYMENT_TOTAL_MISMATCH');

    // 3. Valid 1000 ETB sale:
    //    5 Sugar (100 each) = 500 | 2 Oil (250 each) = 500 | Total = 1000 ETB
    //    Split: 300 CASH + 200 BANK + 300 BORROW (customer1) + 200 BORROW (customer2)
    const sale = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        items: [
          { product_id: sugarId, quantity: 5 },
          { product_id: oilId, quantity: 2 },
        ],
        payment_mode: 'MULTIPLE',
        allocations: [
          { method: 'CASH', amount: 300 },
          { method: 'BANK', amount: 200, reference_code: 'CBE-1001' },
          { method: 'BORROW', amount: 300, borrow_id: borrowCode1, due_date: '2026-12-31' },
          { method: 'BORROW', amount: 200, borrow_id: borrowCode2, due_date: '2026-12-31' },
        ],
      });
    expect(sale.status).toBe(201);
    expect(sale.body.data.total_amount).toBe(1000);
    expect(sale.body.data.payment.allocations.length).toBe(4);
    expect(sale.body.data.debts.length).toBe(2);
    expect(sale.body.data.debts[0].borrow_id).toMatch(/^DBT-/);
    expect(sale.body.data.debts[1].borrow_id).toMatch(/^DBT-/);

    multiSaleId = sale.body.data.id;
    multiSaleReceipt = sale.body.data.receipt_number;
    debt1Id = sale.body.data.debts.find((d) => d.customer_id === customer1Id).id;
    debt2Id = sale.body.data.debts.find((d) => d.customer_id === customer2Id).id;

    // Stock deducted once: Sugar 18->13, Oil 5->3
    expect((await request(app).get(`/api/v1/products/${sugarId}`).set('Authorization', `Bearer ${cashier1Token}`)).body.data.stock_quantity).toBe(13);
    expect((await request(app).get(`/api/v1/products/${oilId}`).set('Authorization', `Bearer ${cashier1Token}`)).body.data.stock_quantity).toBe(3);

    // Receipt lookup works
    const byReceipt = await request(app)
      .get(`/api/v1/sales/receipt/${multiSaleReceipt}`)
      .set('Authorization', `Bearer ${cashier1Token}`);
    expect(byReceipt.status).toBe(200);
    expect(byReceipt.body.data.id).toBe(multiSaleId);
  });

  test('Debt repayment works and rejects overpayment', async () => {
    const over = await request(app)
      .post(`/api/v1/debts/${debt1Id}/repayments`)
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({ amount: 500, method: 'CASH' });
    expect(over.status).toBe(400);

    const repay = await request(app)
      .post(`/api/v1/debts/${debt1Id}/repayments`)
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({ amount: 150, method: 'BANK', reference_code: 'TELEBIRR-77' });
    expect(repay.status).toBe(201);
    expect(repay.body.data.debt.amount_paid).toBe(150);
    expect(repay.body.data.debt.outstanding_balance).toBe(150);
    expect(repay.body.data.debt.status).toBe('PARTIAL');
  });

  test('Cashier cancels own sale (not others), restores stock, reverses payments & debts, prevents duplicate cancel', async () => {
    // cashier2 CANNOT cancel cashier1's sale
    const forbidden = await request(app)
      .post(`/api/v1/sales/${multiSaleId}/cancel`)
      .set('Authorization', `Bearer ${cashier2Token}`)
      .send({ reason: 'Not my sale' });
    expect(forbidden.status).toBe(403);

    // cashier1 cancels their OWN sale without Owner approval
    const cancel = await request(app)
      .post(`/api/v1/sales/${multiSaleId}/cancel`)
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({ reason: 'Customer returned all items' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe('CANCELLED');
    expect(cancel.body.data.payment.status).toBe('REVERSED');

    // Duplicate cancellation prevented
    const dup = await request(app)
      .post(`/api/v1/sales/${multiSaleId}/cancel`)
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({ reason: 'Duplicate attempt' });
    expect(dup.status).toBe(409);

    // Stock restored: Sugar 13->18, Oil 3->5
    expect((await request(app).get(`/api/v1/products/${sugarId}`).set('Authorization', `Bearer ${ownerToken}`)).body.data.stock_quantity).toBe(18);
    expect((await request(app).get(`/api/v1/products/${oilId}`).set('Authorization', `Bearer ${ownerToken}`)).body.data.stock_quantity).toBe(5);

    // Both linked debts reversed
    const d1 = await request(app).get(`/api/v1/debts/${debt1Id}`).set('Authorization', `Bearer ${ownerToken}`);
    const d2 = await request(app).get(`/api/v1/debts/${debt2Id}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(d1.body.data.status).toBe('CANCELLED');
    expect(d1.body.data.outstanding_balance).toBe(0);
    expect(d2.body.data.status).toBe('CANCELLED');
    expect(d2.body.data.outstanding_balance).toBe(0);
  });

  test('Active sale, product request, expenses, and accurate financial reports excluding cancelled sales', async () => {
    // Cashier submits unavailable product request
    const reqRes = await request(app)
      .post('/api/v1/product-requests')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({ product_name: 'Brown Sugar 500g', requested_quantity: 20, unit: 'pack' });
    expect(reqRes.status).toBe(201);

    // Active sale: 5 Sugar @ 100 = 500 (COGS = 5 * 80 = 400, Gross Profit = 100)
    // Paid 300 CASH + 200 BANK
    const activeSale = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashier1Token}`)
      .send({
        items: [{ product_id: sugarId, quantity: 5 }],
        payment_mode: 'MULTIPLE',
        allocations: [
          { method: 'CASH', amount: 300 },
          { method: 'BANK', amount: 200 },
        ],
      });
    expect(activeSale.status).toBe(201);

    // Manual expense: Rent 100
    const exp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ category: 'RENT', title: 'Shop Rent', amount: 100, payment_method: 'CASH' });
    expect(exp.status).toBe(201);
    expenseId = exp.body.data.id;

    // Total expenses = 50 (transport) + 30 (loading) + 100 (rent) = 180
    const fin = await request(app)
      .get('/api/v1/reports/financial')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(fin.status).toBe(200);
    expect(fin.body.data.sales.total_transactions).toBe(1);
    expect(fin.body.data.sales.total_sales).toBe(500);
    expect(fin.body.data.sales.cancelled_transactions).toBe(1);
    expect(fin.body.data.collections.cash_from_sales).toBe(300);
    expect(fin.body.data.collections.bank_from_sales).toBe(200);
    expect(fin.body.data.profitability.cost_of_goods_sold).toBe(400);
    expect(fin.body.data.profitability.gross_profit).toBe(100);
    expect(fin.body.data.expenses.total_expenses).toBe(180);
    expect(fin.body.data.profitability.net_profit).toBe(-80);

    // Owner dashboard & audit logs & notifications
    const dash = await request(app)
      .get('/api/v1/reports/dashboard')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(dash.status).toBe(200);
    expect(dash.body.data.best_selling_products.length).toBeGreaterThanOrEqual(1);

    const logs = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(logs.status).toBe(200);
    expect(logs.body.meta.pagination.total).toBeGreaterThanOrEqual(5);

    const notifs = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(notifs.status).toBe(200);
    expect(notifs.body.data.some((n) => n.type === 'SALE_CANCELLED')).toBe(true);
    expect(notifs.body.data.some((n) => n.type === 'PRODUCT_REQUEST')).toBe(true);
    expect(expenseId).toBeGreaterThan(0);
  });
});
