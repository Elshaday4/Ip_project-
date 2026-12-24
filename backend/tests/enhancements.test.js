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
let supplierId;
let autoProductId;
let autoProductSku;
let customerId;
let issuedBorrowCode;
let issuedBorrowRecordId;
let procurementId;
let saleId;
let deliveryId;

beforeAll(async () => {
  mockPool = createMockPool();
  setPool(mockPool);

  const hash = await hashPassword('OwnerPass123!');
  mockPool.seedUser({
    full_name: 'Owner Enh',
    username: 'owner_enh',
    email: 'owner_enh@suqflow.test',
    phone: '+251911000088',
    password_hash: hash,
    role: 'OWNER',
    is_active: 1,
    token_version: 0,
    last_login_at: null,
  });

  ownerToken = (
    await request(app).post('/api/v1/auth/login').send({ username: 'owner_enh', password: 'OwnerPass123!' })
  ).body.data.token;

  await request(app)
    .post('/api/v1/users')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ full_name: 'Cashier Enh', username: 'cashier_enh', password: 'Password123!', role: 'CASHIER' });
  cashierToken = (
    await request(app).post('/api/v1/auth/login').send({ username: 'cashier_enh', password: 'Password123!' })
  ).body.data.token;

  await request(app)
    .post('/api/v1/users')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ full_name: 'Manager Enh', username: 'manager_enh', password: 'Password123!', role: 'SUPPLIER_MANAGER' });
  managerToken = (
    await request(app).post('/api/v1/auth/login').send({ username: 'manager_enh', password: 'Password123!' })
  ).body.data.token;

  supplierId = (
    await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ name: 'Enhancement Supplier', phone: '+251911333444' })
  ).body.data.id;

  customerId = (
    await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ full_name: 'Abebe Credit', phone: '+251922333444' })
  ).body.data.id;
});

describe('SuqFlow 9 Feature Enhancements Tests', () => {
  test('#1 Auto-generates unique permanent Product ID without manual SKU', async () => {
    const res1 = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Biscuit Pack', category: 'Snacks', unit: 'pack', cost_price: 12, selling_price: 20, stock_quantity: 20 });
    expect(res1.status).toBe(201);
    expect(res1.body.data.sku).toMatch(/^PRD-\d{8}-[0-9A-F]{6}$/);
    autoProductId = res1.body.data.id;
    autoProductSku = res1.body.data.sku;

    const res2 = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Cooking Oil 1L', category: 'Groceries', unit: 'liter', cost_price: 90, selling_price: 120, stock_quantity: 10 });
    expect(res2.status).toBe(201);
    expect(res2.body.data.sku).not.toBe(autoProductSku);
  });

  test('#5 Procurement workflow: mismatch blocks stock; resubmit + confirm adds stock once', async () => {
    const createRes = await request(app)
      .post('/api/v1/procurements')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        product_id: autoProductId,
        supplier_id: supplierId,
        quantity: 10,
        purchase_cost: 12,
        transport_expense: 30,
        loading_expense: 10,
        other_expense: 5,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.status).toBe('PENDING');
    expect(createRes.body.data.total_acquisition_cost).toBe(165);
    procurementId = createRes.body.data.id;

    // Report mismatch -> stock stays 20
    const mm = await request(app)
      .post(`/api/v1/procurements/${procurementId}/mismatch`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ reason: 'Only 8 packs arrived' });
    expect(mm.status).toBe(200);
    expect(mm.body.data.status).toBe('MISMATCH');

    const prodAfterMm = await request(app).get(`/api/v1/products/${autoProductId}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(prodAfterMm.body.data.stock_quantity).toBe(20);

    // Owner updates quantity to 8 & resubmits -> PENDING
    const resub = await request(app)
      .put(`/api/v1/procurements/${procurementId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ quantity: 8 });
    expect(resub.status).toBe(200);
    expect(resub.body.data.status).toBe('PENDING');

    // Supplier Manager confirms -> stock 20 -> 28
    const conf = await request(app)
      .post(`/api/v1/procurements/${procurementId}/confirm`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(conf.status).toBe(200);
    expect(conf.body.data.product.stock_quantity).toBe(28);

    // Duplicate confirmation rejected
    const dupConf = await request(app)
      .post(`/api/v1/procurements/${procurementId}/confirm`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(dupConf.status).toBe(409);
  });

  test('#6 Owner-issued Borrow IDs: Cashier cannot issue; invalid/revoked rejected; active accepted', async () => {
    // Cashier cannot issue Borrow ID
    const denied = await request(app)
      .post('/api/v1/borrow-ids')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ customer_id: customerId });
    expect(denied.status).toBe(403);

    // Owner issues Borrow ID
    const issued = await request(app)
      .post('/api/v1/borrow-ids')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ customer_id: customerId, notes: 'Approved credit' });
    expect(issued.status).toBe(201);
    expect(issued.body.data.borrow_id).toMatch(/^BRW-/);
    issuedBorrowCode = issued.body.data.borrow_id;
    issuedBorrowRecordId = issued.body.data.id;

    // Invalid Borrow ID rejected
    const badSale = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ items: [{ product_id: autoProductId, quantity: 1 }], payment_mode: 'BORROW', borrow_id: 'BRW-FAKE-000000' });
    expect(badSale.status).toBe(400);
    expect(badSale.body.error.code).toBe('INVALID_BORROW_ID');

    // Valid Borrow sale succeeds and stores issued_borrow_code separately from debt code DBT-...
    const goodSale = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        items: [{ product_id: autoProductId, quantity: 3 }, { product_id: 2, quantity: 2 }],
        payment_mode: 'BORROW',
        borrow_id: issuedBorrowCode,
      });
    expect(goodSale.status).toBe(201);
    expect(goodSale.body.data.total_amount).toBe(300);
    expect(goodSale.body.data.debts[0].borrow_id).toMatch(/^DBT-/);
    expect(goodSale.body.data.debts[0].issued_borrow_code).toBe(issuedBorrowCode);
    saleId = goodSale.body.data.id;

    // Revoke Borrow ID -> future Borrow sales rejected
    await request(app)
      .patch(`/api/v1/borrow-ids/${issuedBorrowRecordId}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'REVOKED' });
    const revSale = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ items: [{ product_id: autoProductId, quantity: 1 }], payment_mode: 'BORROW', borrow_id: issuedBorrowCode });
    expect(revSale.status).toBe(400);
    expect(revSale.body.error.code).toBe('BORROW_ID_NOT_ACTIVE');
  });

  test('#7 Sales History returns separate product records linked by transaction ID', async () => {
    const hist = await request(app)
      .get('/api/v1/sales/items')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(hist.status).toBe(200);
    expect(hist.body.data.length).toBe(2);
    expect(hist.body.data[0].sale_id).toBe(saleId);
    expect(hist.body.data[1].sale_id).toBe(saleId);
    expect(hist.body.data[0].product_sku).toBe(autoProductSku);
    expect(hist.body.data[0].customer_name).toBe('Abebe Credit');
  });

  test('#9 Delivery request auto-created on sale and confirmed by Supplier Manager without double stock deduction', async () => {
    const dlvs = await request(app).get('/api/v1/deliveries').set('Authorization', `Bearer ${managerToken}`);
    expect(dlvs.status).toBe(200);
    expect(dlvs.body.data.length).toBe(1);
    expect(dlvs.body.data[0].customer_name).toBe('Abebe Credit');
    deliveryId = dlvs.body.data[0].id;

    const beforeStock = (await request(app).get(`/api/v1/products/${autoProductId}`).set('Authorization', `Bearer ${ownerToken}`)).body.data.stock_quantity;

    const confirm = await request(app)
      .patch(`/api/v1/deliveries/${deliveryId}/status`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ status: 'DELIVERED' });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.status).toBe('DELIVERED');

    const afterStock = (await request(app).get(`/api/v1/products/${autoProductId}`).set('Authorization', `Bearer ${ownerToken}`)).body.data.stock_quantity;
    expect(afterStock).toBe(beforeStock);
  });

  test('#8 Daily Closing: Cashier previews, submits once, duplicate rejected, Owner downloads CSV', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const preview = await request(app)
      .get(`/api/v1/daily-closings/preview?date=${today}`)
      .set('Authorization', `Bearer ${cashierToken}`);
    expect(preview.status).toBe(200);
    expect(preview.body.data.already_submitted).toBe(false);
    expect(preview.body.data.summary.role).toBe('CASHIER');

    const submit = await request(app)
      .post('/api/v1/daily-closings/submit')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ closing_date: today, notes: 'End of shift closing' });
    expect(submit.status).toBe(201);
    expect(submit.body.data.closing_code).toMatch(/^CLS-/);
    const closingId = submit.body.data.id;

    // Duplicate submission rejected
    const dup = await request(app)
      .post('/api/v1/daily-closings/submit')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ closing_date: today });
    expect(dup.status).toBe(409);

    // Owner views & downloads CSV report
    const list = await request(app)
      .get('/api/v1/daily-closings')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data.length).toBeGreaterThanOrEqual(1);

    const download = await request(app)
      .get(`/api/v1/daily-closings/${closingId}/download`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toContain('text/csv');
    expect(download.text).toContain(submit.body.data.closing_code);
  });
});
