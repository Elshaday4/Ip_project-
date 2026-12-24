import { describe, expect, test } from '@jest/globals';
import { roundMoney, roundQty, sumAmounts } from '../utils/money.js';
import { parsePagination, parseSort } from '../utils/pagination.js';
import { generateBorrowId, generateReceiptNumber } from '../utils/receipt.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { signToken, verifyToken } from '../utils/token.js';

describe('Unit utilities', () => {
  test('rounds money and quantities accurately', () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(19.999)).toBe(20);
    expect(roundQty(1.23456)).toBe(1.235);
    expect(sumAmounts([10.1, 20.2, 0.3])).toBe(30.6);
  });

  test('parses pagination and sort safely', () => {
    expect(parsePagination({ page: '2', limit: '50' })).toEqual({ page: 2, limit: 50, offset: 50 });
    expect(parsePagination({ page: '-5', limit: '999' })).toEqual({ page: 1, limit: 100, offset: 0 });
    expect(parseSort({ sortBy: 'evil_col', sortOrder: 'asc' }, ['name', 'sku'], 'name')).toEqual({
      field: 'name',
      order: 'ASC',
    });
  });

  test('generates unique receipt numbers and borrow IDs', () => {
    const r1 = generateReceiptNumber(new Date('2026-12-24T00:00:00Z'));
    const r2 = generateReceiptNumber(new Date('2026-12-24T00:00:00Z'));
    expect(r1).toMatch(/^SQF-20261224-[0-9A-F]{6}$/);
    expect(r1).not.toBe(r2);

    const b1 = generateBorrowId(new Date('2026-12-24T00:00:00Z'));
    const b2 = generateBorrowId(new Date('2026-12-24T00:00:00Z'));
    expect(b1).toMatch(/^BRW-20261224-[0-9A-F]{6}$/);
    expect(b1).not.toBe(b2);
  });

  test('hashes and verifies passwords with bcrypt', async () => {
    const hash = await hashPassword('SecretPass123!');
    expect(hash).not.toBe('SecretPass123!');
    expect(await comparePassword('SecretPass123!', hash)).toBe(true);
    expect(await comparePassword('WrongPass', hash)).toBe(false);
  });

  test('signs and verifies JWT tokens', () => {
    const token = signToken({ sub: 7, role: 'OWNER', username: 'owner1', tv: 0 });
    const decoded = verifyToken(token);
    expect(decoded.sub).toBe(7);
    expect(decoded.role).toBe('OWNER');
    expect(decoded.tv).toBe(0);
  });
});
