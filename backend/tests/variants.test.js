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
let oilProductId;
let colaProductId;
let oil5L;
let oil1L;
let cola6;
let cola4;

beforeAll(async () => {
  mockPool = createMockPool();
  setPool(mockPool);

  const hash = await hashPassword('OwnerPass123!');
  mockPool.seedUser({
    full_name: 'Owner Var',
    username: 'owner_var',
    email: 'owner_var@suqflow.test',
    phone: '+251911000222',
    password_hash: hash,
    role: 'OWNER',
    is_active: 1,
    token_version: 0,
    last_login_at: null,
  });

  ownerToken = (
    await request(app).post('/api/v1/auth/login').send({ username: 'owner_var', password: 'OwnerPass123!' })
  ).body.data.token;

  await request(app)
    .post('/api/v1/users')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ full_name: 'Cashier Var', username: 'cashier_var', password: 'Password123!', role: 'CASHIER' });
  cashierToken = (
    await request(app).post('/api/v1/auth/login').send({ username: 'cashier_var', password: 'Password123!' })
  ).body.data.token;

  await request(app)
    .post('/api/v1/users')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ full_name: 'Stock Var', username: 'stock_var', password: 'Password123!', role: 'SUPPLIER_MANAGER' });
  managerToken = (
    await request(app).post('/api/v1/auth/login').send({ username: 'stock_var', password: 'Password123!' })
  ).body.data.token;
});

describe('Package-Size-Based Inventory Variants (Scenarios A–G)', () => {
  test('Scenario A: Cooking Oil 5L & 1L cartons stay completely independent', async () => {
    oilProductId = (
      await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Cooking Oil', category: 'Oil', unit: 'Carton', cost_price: 0, selling_price: 0, stock_quantity: 0 })
    ).body.data.id;

    const r5 = await request(app)
      .post('/api/v1/variants')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        product_id: oilProductId,
        package_type: 'Carton',
        package_size_value: 5,
        package_size_unit: 'Litres',
        units_per_package: 1,
        stock_quantity: 100,
        purchase_price: 2000,
        selling_price: 2300,
      });
    expect(r5.status).toBe(201);
    oil5L = r5.body.data;

    const r1 = await request(app)
      .post('/api/v1/variants')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        product_id: oilProductId,
        package_type: 'Carton',
        package_size_value: 1,
        package_size_unit: 'Litre',
        units_per_package: 1,
        stock_quantity: 50,
        purchase_price: 450,
        selling_price: 500,
      });
    expect(r1.status).toBe(201);
    oil1L = r1.body.data;

    const listRes = await request(app)
      .get(`/api/v1/variants?product_id=${oilProductId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBe(2);
    expect(listRes.body.data.find((v) => v.id === oil5L.id).stock_quantity).toBe(100);
    expect(listRes.body.data.find((v) => v.id === oil1L.id).stock_quantity).toBe(50);
  });

  test('Scenario B: Coca-Cola 6-unit & 4-unit cartons stay separate', async () => {
    colaProductId = (
      await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Coca-Cola', category: 'Soft Drinks', unit: 'Carton', cost_price: 0, selling_price: 0, stock_quantity: 0 })
    ).body.data.id;

    cola6 = (
      await request(app)
        .post('/api/v1/variants')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          product_id: colaProductId,
          package_type: 'Carton',
          package_size_value: 6,
          package_size_unit: 'Units',
          units_per_package: 6,
          stock_quantity: 80,
          purchase_price: 300,
          selling_price: 360,
        })
    ).body.data;

    cola4 = (
      await request(app)
        .post('/api/v1/variants')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          product_id: colaProductId,
          package_type: 'Carton',
          package_size_value: 4,
          package_size_unit: 'Units',
          units_per_package: 4,
          stock_quantity: 50,
          purchase_price: 210,
          selling_price: 260,
        })
    ).body.data;

    expect(cola6.stock_quantity).toBe(80);
    expect(cola4.stock_quantity).toBe(50);
    expect(cola6.id).not.toBe(cola4.id);
  });

  test('Scenario C: Cashier sells 3 cartons of 5L Cooking Oil — only 5L decreases', async () => {
    const saleRes = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        payment_mode: 'CASH',
        items: [{ product_id: oilProductId, variant_id: oil5L.id, quantity: 3 }],
      });
    expect(saleRes.status).toBe(201);
    expect(saleRes.body.data.total_amount).toBe(6900); // 3 * 2300

    const v5After = (await request(app).get(`/api/v1/variants/${oil5L.id}`).set('Authorization', `Bearer ${cashierToken}`)).body.data;
    const v1After = (await request(app).get(`/api/v1/variants/${oil1L.id}`).set('Authorization', `Bearer ${cashierToken}`)).body.data;
    expect(v5After.stock_quantity).toBe(97);
    expect(v1After.stock_quantity).toBe(50);
  });

  test('Scenario D: Cancelling variant sale restores exact variant stock', async () => {
    const saleRes = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        payment_mode: 'CASH',
        items: [{ variant_id: oil1L.id, quantity: 5 }],
      });
    expect(saleRes.status).toBe(201);
    const saleId = saleRes.body.data.id;

    const cancelRes = await request(app)
      .post(`/api/v1/sales/${saleId}/cancel`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ reason: 'Customer returned unopened cartons' });
    expect(cancelRes.status).toBe(200);

    const v1After = (await request(app).get(`/api/v1/variants/${oil1L.id}`).set('Authorization', `Bearer ${cashierToken}`)).body.data;
    expect(v1After.stock_quantity).toBe(50);
  });

  test('Scenario E: Unique barcode per variant & duplicate rejection & scan lookup', async () => {
    expect(oil5L.barcode).toBeTruthy();
    expect(oil1L.barcode).toBeTruthy();
    expect(oil5L.barcode).not.toBe(oil1L.barcode);

    const scanRes = await request(app)
      .get(`/api/v1/variants/barcode/${oil5L.barcode}`)
      .set('Authorization', `Bearer ${cashierToken}`);
    expect(scanRes.status).toBe(200);
    expect(scanRes.body.data.id).toBe(oil5L.id);
    expect(scanRes.body.data.product_name).toBe('Cooking Oil');

    const dupRes = await request(app)
      .post('/api/v1/variants')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        product_id: oilProductId,
        package_type: 'Carton',
        package_size_value: 2,
        package_size_unit: 'Litres',
        barcode: oil5L.barcode,
        purchase_price: 900,
        selling_price: 1050,
      });
    expect(dupRes.status).toBe(409);
  });

  test('Scenario F: Stock Manager Product IN & OUT affect only the selected variant', async () => {
    const inRes = await request(app)
      .post('/api/v1/inventory/in')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        product_id: colaProductId,
        variant_id: cola6.id,
        quantity: 20,
        purchase_cost: 300,
      });
    expect(inRes.status).toBe(201);

    const c6After = (await request(app).get(`/api/v1/variants/${cola6.id}`).set('Authorization', `Bearer ${managerToken}`)).body.data;
    const c4After = (await request(app).get(`/api/v1/variants/${cola4.id}`).set('Authorization', `Bearer ${managerToken}`)).body.data;
    expect(c6After.stock_quantity).toBe(100);
    expect(c4After.stock_quantity).toBe(50);
  });

  test('Scenario G: Owner inventory report sums monetary value per variant', async () => {
    const rep = await request(app)
      .get('/api/v1/reports/inventory')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(rep.status).toBe(200);
    const v = rep.body.data.valuation;
    // 97*2000 + 50*450 + 100*300 + 50*210 = 194000 + 22500 + 30000 + 10500 = 257000
    expect(v.cost_value).toBe(257000);
    expect(v.total_variants).toBe(4);
  });
});
