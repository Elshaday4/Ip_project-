process.env.NODE_ENV = 'test';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { roundMoney, roundQty, sumAmounts } from '../utils/money.js';
import { parsePagination, parseSort } from '../utils/pagination.js';
import { generateReceiptNumber } from '../utils/receipt.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { signToken, verifyToken } from '../utils/token.js';
import { validateCreateSale } from '../validators/sale.validator.js';
import { validateCreateProduct } from '../validators/product.validator.js';
import { validateCreateDebt, validateDebtPayment } from '../validators/debt.validator.js';

describe('Unit utilities', () => {
  it('rounds money and quantities accurately', () => {
    assert.equal(roundMoney(0.1 + 0.2), 0.3);
    assert.equal(roundMoney(19.999), 20);
    assert.equal(roundQty(1.23456), 1.235);
    assert.equal(sumAmounts([10.1, 20.2, 0.3]), 30.6);
  });

  it('parses pagination and sort safely', () => {
    assert.deepEqual(parsePagination({ page: '2', limit: '50' }), { page: 2, limit: 50, offset: 50 });
    assert.deepEqual(parsePagination({ page: '-5', limit: '999' }), { page: 1, limit: 100, offset: 0 });
    assert.deepEqual(parseSort({ sortBy: 'evil_col', sortOrder: 'asc' }, ['name', 'sku'], 'name'), {
      field: 'name',
      order: 'ASC',
    });
  });

  it('generates formatted unique receipt numbers', () => {
    const r1 = generateReceiptNumber(new Date('2026-12-24T00:00:00Z'));
    const r2 = generateReceiptNumber(new Date('2026-12-24T00:00:00Z'));
    assert.match(r1, /^SQF-20261224-[0-9A-F]{6}$/);
    assert.notEqual(r1, r2);
  });

  it('hashes and verifies passwords with bcrypt', async () => {
    const hash = await hashPassword('SecretPass123!');
    assert.notEqual(hash, 'SecretPass123!');
    assert.equal(await comparePassword('SecretPass123!', hash), true);
    assert.equal(await comparePassword('WrongPass', hash), false);
  });

  it('signs and verifies JWT tokens', () => {
    const token = signToken({ sub: 7, role: 'owner', username: 'owner1' });
    const decoded = verifyToken(token);
    assert.equal(decoded.sub, 7);
    assert.equal(decoded.role, 'owner');
    assert.equal(decoded.username, 'owner1');
  });
});

describe('Validators', () => {
  it('validates product creation', () => {
    assert.ok(validateCreateProduct({}).length >= 4);
    assert.equal(
      validateCreateProduct({
        sku: 'SKU-1',
        name: 'Sugar',
        cost_price: 80,
        selling_price: 100,
      }).length,
      0
    );
  });

  it('validates sale creation and split payments', () => {
    assert.ok(validateCreateSale({ items: [] }).length > 0);
    assert.ok(
      validateCreateSale({
        items: [{ product_id: 1, quantity: 2 }],
        payments: [{ payment_method: 'crypto', amount: 100 }],
      }).length > 0
    );
    assert.equal(
      validateCreateSale({
        items: [{ product_id: 1, quantity: 2 }],
        payments: [
          { payment_method: 'cash', amount: 100 },
          { payment_method: 'telebirr', amount: 100 },
        ],
      }).length,
      0
    );
  });

  it('rejects borrow as a debt repayment method', () => {
    assert.equal(validateCreateDebt({ customer_id: 1, principal_amount: 500 }).length, 0);
    assert.ok(validateDebtPayment({ amount: 100, payment_method: 'borrow' }).length > 0);
    assert.equal(validateDebtPayment({ amount: 100, payment_method: 'telebirr' }).length, 0);
  });
});
