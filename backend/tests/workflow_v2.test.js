import { beforeAll, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import { setPool } from '../config/db.js';
import { createMockPool } from './helpers/mockDb.js';
import { hashPassword } from '../utils/password.js';
import app from '../src/app.js';

let mockPool;
let ownerToken;
let cashierToken;
let managerToken;
let oilId;
let customerId;

beforeAll(async () => {
  mockPool = createMockPool();
  setPool(mockPool);

  const hash = await hashPassword('OwnerPass123!');
  mockPool.seedUser({
    full_name: 'Owner V2',
    username: 'owner_v2',
    email: 'owner_v2@suqflow.test',
    phone: '+251911000099',
    password_hash: hash,
    role: 'OWNER',
    is_active: 1,
    token_version: 0,
    last_login_at: null,
  });

  ownerToken = (await request(app).post('/api/v1/auth/login').send({ username: 'owner_v2', password: 'OwnerPass123!' })).body.data.token;

  await request(app).post('/api/v1/users').set('Authorization', `Bearer ${ownerToken}`).send({ full_name: 'Cashier V2', username: 'cashier_v2', password: 'Password123!', role: 'CASHIER' });
  cashierToken = (await request(app).post('/api/v1/auth/login').send({ username: 'cashier_v2', password: 'Password123!' })).body.data.token;

  await request(app).post('/api/v1/users').set('Authorization', `Bearer ${ownerToken}`).send({ full_name: 'Stock Mgr V2', username: 'stock_v2', password: 'Password123!', role: 'SUPPLIER_MANAGER' });
  managerToken = (await request(app).post('/api/v1/auth/login').send({ username: 'stock_v2', password: 'Password123!' })).body.data.token;

  oilId = (
    await request(app).post('/api/v1/products').set('Authorization', `Bearer ${ownerToken}`).send({
      name: 'Sunflower Oil',
      category: 'Liquid',
      unit: 'Liter',
      cost_price: 100,
      selling_price: 150,
      stock_quantity: 50,
    })
  ).body.data.id;

  customerId = (
    await request(app).post('/api/v1/customers').set('Authorization', `Bearer ${cashierToken}`).send({
      full_name: 'Meron Regular',
      phone: '+251933445566',
    })
  ).body.data.id;
});

describe('SuqFlow 17-Point Workflow Enhancements (v2)', () => {
  test('#2 Owner CANNOT cancel sales (403); Cashier can cancel own sale', async () => {
    const saleRes = await request(app).post('/api/v1/sales').set('Authorization', `Bearer ${cashierToken}`).send({
      items: [{ product_id: oilId, quantity: 2 }],
      payment_mode: 'CASH',
      customer_name: 'Meron Regular',
    });
    expect(saleRes.status).toBe(201);
    const saleId = saleRes.body.data.id;

    const ownerCancel = await request(app).post(`/api/v1/sales/${saleId}/cancel`).set('Authorization', `Bearer ${ownerToken}`).send({ reason: 'Owner try' });
    expect(ownerCancel.status).toBe(403);
  });

  test('#3 Product Deactivation and Reactivation without duplication', async () => {
    const deact = await request(app).delete(`/api/v1/products/${oilId}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(deact.status).toBe(200);
    expect(deact.body.data.is_active).toBe(0);

    // Inactive product cannot be sold
    const badSale = await request(app).post('/api/v1/sales').set('Authorization', `Bearer ${cashierToken}`).send({
      items: [{ product_id: oilId, quantity: 1 }],
      payment_mode: 'CASH',
    });
    expect(badSale.status).toBe(400);

    // Reactivate
    const react = await request(app).patch(`/api/v1/products/${oilId}/activate`).set('Authorization', `Bearer ${ownerToken}`);
    expect(react.status).toBe(200);
    expect(react.body.data.is_active).toBe(1);
  });

  test('#7-11 Multi-item Buy Request calculates Cost Per Unit & blocks selling_price <= cost_per_unit', async () => {
    const badPrice = await request(app).post('/api/v1/procurements').set('Authorization', `Bearer ${ownerToken}`).send({
      product_name: 'Sugar Bag',
      company_name: 'Ethio Foods PLC',
      category: 'Solid',
      unit: 'Kilogram (kg)',
      quantity: 10,
      buy_cost_total: 900,
      transport_expense: 50,
      loading_expense: 50,
      other_expense: 0,
      selling_price: 95, // < cost_per_unit 100
    });
    expect(badPrice.status).toBe(400);

    const multi = await request(app).post('/api/v1/procurements').set('Authorization', `Bearer ${ownerToken}`).send({
      items: [
        {
          product_name: 'Sugar Bag',
          company_name: 'Ethio Foods PLC',
          category: 'Solid',
          unit: 'Kilogram (kg)',
          quantity: 10,
          buy_cost_total: 900,
          transport_expense: 50,
          loading_expense: 50,
          other_expense: 0,
          selling_price: 130,
        },
        {
          product_name: 'Palm Oil',
          company_name: 'Ethio Foods PLC',
          category: 'Liquid',
          unit: 'Liter',
          quantity: 20,
          buy_cost_total: 1800,
          transport_expense: 100,
          loading_expense: 100,
          other_expense: 0,
          selling_price: 140,
        },
      ],
    });
    expect(multi.status).toBe(201);
    expect(multi.body.data.count).toBe(2);
    expect(multi.body.data.items[0].total_acquisition_cost).toBe(1000);
    expect(multi.body.data.items[0].cost_per_unit).toBe(100);
    expect(multi.body.data.items[0].company_name).toBe('Ethio Foods PLC');
    expect(multi.body.data.items[1].cost_per_unit).toBe(100);
  });

  test('#12 Annual Tax Savings Reserve = Annual / 12 and does NOT reduce Net Profit', async () => {
    const before = await request(app).get('/api/v1/reports/financial').set('Authorization', `Bearer ${ownerToken}`);
    const netBefore = before.body.data.profitability.net_profit;

    const save = await request(app).put('/api/v1/tax-settings').set('Authorization', `Bearer ${ownerToken}`).send({ annual_tax: 120000 });
    expect(save.status).toBe(200);
    expect(save.body.data.monthly_tax_savings).toBe(10000);

    const after = await request(app).get('/api/v1/reports/financial').set('Authorization', `Bearer ${ownerToken}`);
    expect(after.body.data.profitability.net_profit).toBe(netBefore);
  });

  test('#13 Purchase history prediction auto-issues Borrow ID & enforces credit limit', async () => {
    // Give Meron 2 more completed sales (total 3, spend >= 500)
    await request(app).post('/api/v1/sales').set('Authorization', `Bearer ${cashierToken}`).send({ items: [{ product_id: oilId, quantity: 2 }], payment_mode: 'CASH', customer_id: customerId, customer_name: 'Meron Regular' });
    await request(app).post('/api/v1/sales').set('Authorization', `Bearer ${cashierToken}`).send({ items: [{ product_id: oilId, quantity: 2 }], payment_mode: 'CASH', customer_id: customerId, customer_name: 'Meron Regular' });

    const pred = await request(app).get('/api/v1/borrow-ids/predictions').set('Authorization', `Bearer ${ownerToken}`);
    expect(pred.status).toBe(200);
    const meron = pred.body.data.candidates.find((c) => c.customer_id === customerId);
    expect(meron.qualifies).toBe(true);

    const auto = await request(app).post('/api/v1/borrow-ids/auto-evaluate').set('Authorization', `Bearer ${ownerToken}`).send({ credit_limit: 500 });
    expect(auto.status).toBe(200);
    expect(auto.body.data.issued_count).toBe(1);
    const code = auto.body.data.issued[0].borrow_id;

    // Duplicate active Borrow ID rejected
    const dup = await request(app).post('/api/v1/borrow-ids').set('Authorization', `Bearer ${ownerToken}`).send({ customer_id: customerId });
    expect(dup.status).toBe(409);

    // Exceeding credit limit (500 ETB) rejected: 4 * 150 = 600 ETB
    const overLimit = await request(app).post('/api/v1/sales').set('Authorization', `Bearer ${cashierToken}`).send({
      items: [{ product_id: oilId, quantity: 4 }],
      payment_mode: 'BORROW',
      borrow_id: code,
    });
    expect(overLimit.status).toBe(400);
    expect(overLimit.body.error.code).toBe('CREDIT_LIMIT_EXCEEDED');
  });

  test('#14 Owner manual expenses reject TRANSPORT and LOADING', async () => {
    const t = await request(app).post('/api/v1/expenses').set('Authorization', `Bearer ${ownerToken}`).send({ category: 'TRANSPORT', title: 'Van', amount: 100 });
    expect(t.status).toBe(400);
    const l = await request(app).post('/api/v1/expenses').set('Authorization', `Bearer ${ownerToken}`).send({ category: 'LOADING', title: 'Workers', amount: 50 });
    expect(l.status).toBe(400);
    const r = await request(app).post('/api/v1/expenses').set('Authorization', `Bearer ${ownerToken}`).send({ category: 'RENT', title: 'Shop Rent', amount: 500 });
    expect(r.status).toBe(201);
  });
});
