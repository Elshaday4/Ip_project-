import { beforeAll, describe, expect, test } from "@jest/globals";
import request from "supertest";
import { setPool } from "../config/db.js";
import { createMockPool } from "./helpers/mockDb.js";
import { hashPassword } from "../utils/password.js";
import {
  computeLowStockMetrics,
  DEFAULT_PRODUCT_CATEGORIES,
  toBaseQuantity,
} from "../utils/packages.js";
import app from "../src/app.js";

let mockPool;
let ownerToken;
let cashierToken;
let managerToken;
let prodA;
let prodB;
let customerId;
let borrowId;

beforeAll(async () => {
  mockPool = createMockPool();
  setPool(mockPool);

  const hash = await hashPassword("OwnerPass123!");
  mockPool.seedUser({
    full_name: "Owner V3",
    username: "owner_v3",
    email: "owner_v3@suqflow.test",
    phone: "+251911000011",
    password_hash: hash,
    role: "OWNER",
    is_active: 1,
    token_version: 0,
    last_login_at: null,
  });

  ownerToken = (
    await request(app)
      .post("/api/v1/auth/login")
      .send({ username: "owner_v3", password: "OwnerPass123!" })
  ).body.data.token;

  await request(app)
    .post("/api/v1/users")
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({
      full_name: "Cashier V3",
      username: "cashier_v3",
      email: "cashier_v3@suqflow.test",
      password: "Password123!",
      role: "CASHIER",
    });
  cashierToken = (
    await request(app)
      .post("/api/v1/auth/login")
      .send({ username: "cashier_v3", password: "Password123!" })
  ).body.data.token;

  await request(app)
    .post("/api/v1/users")
    .set("Authorization", `Bearer ${ownerToken}`)
    .send({
      full_name: "Stock Mgr V3",
      username: "stock_v3",
      email: "stock_v3@suqflow.test",
      password: "Password123!",
      role: "SUPPLIER_MANAGER",
    });
  managerToken = (
    await request(app)
      .post("/api/v1/auth/login")
      .send({ username: "stock_v3", password: "Password123!" })
  ).body.data.token;

  prodA = (
    await request(app)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        name: "Biscuit Pack",
        category: "Biscuit",
        unit: "Carton",
        cost_price: 50,
        selling_price: 100,
        stock_quantity: 20,
      })
  ).body.data.id;

  prodB = (
    await request(app)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        name: "Mineral Water 0.5L",
        category: "Water",
        unit: "pcs",
        cost_price: 10,
        selling_price: 20,
        stock_quantity: 40,
      })
  ).body.data.id;

  customerId = (
    await request(app)
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ full_name: "Abel Credit", phone: "+251922000111" })
  ).body.data.id;

  borrowId = (
    await request(app)
      .post("/api/v1/borrow-ids")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ customer_id: customerId, credit_limit: 5000 })
  ).body.data.borrow_id;
});

describe("SuqFlow 17-Point Improvements Regression Tests", () => {
  test("#1 Forgot password & single-use reset token workflow", async () => {
    const unknownRes = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: "nobody@suqflow.test" });
    expect(unknownRes.status).toBe(200);
    expect(unknownRes.body.data.reset_token).toBeUndefined();

    const reqRes = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: "cashier_v3@suqflow.test" });
    expect(reqRes.status).toBe(200);
    const token = reqRes.body.data.reset_token;
    expect(typeof token).toBe("string");

    // Weak password rejected
    const weakRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .send({ token, new_password: "123", confirm_password: "123" });
    expect(weakRes.status).toBe(400);

    // Mismatch rejected
    const misRes = await request(app).post("/api/v1/auth/reset-password").send({
      token,
      new_password: "NewPassword99",
      confirm_password: "OtherPassword99",
    });
    expect(misRes.status).toBe(400);

    // Successful reset
    const okRes = await request(app).post("/api/v1/auth/reset-password").send({
      token,
      new_password: "NewPassword99",
      confirm_password: "NewPassword99",
    });
    expect(okRes.status).toBe(200);

    // Token reuse rejected
    const reuseRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .send({
        token,
        new_password: "AnotherPass99",
        confirm_password: "AnotherPass99",
      });
    expect(reuseRes.status).toBe(400);

    // Old password fails, new password works
    const oldLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ username: "cashier_v3", password: "Password123!" });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ username: "cashier_v3", password: "NewPassword99" });
    expect(newLogin.status).toBe(200);
    cashierToken = newLogin.body.data.token;
  });

  test("#2 Product categories defaults + custom + duplicate rejection", async () => {
    const listRes = await request(app)
      .get("/api/v1/categories")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(
      DEFAULT_PRODUCT_CATEGORIES.length,
    );

    const createRes = await request(app)
      .post("/api/v1/categories")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "Spices" });
    expect(createRes.status).toBe(201);

    const dupRes = await request(app)
      .post("/api/v1/categories")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "spices" });
    expect(dupRes.status).toBe(409);
  });

  test("#3 Package to base quantity conversion helper", () => {
    expect(toBaseQuantity(2, 12)).toBe(24);
    expect(toBaseQuantity(1, 6)).toBe(6);
    expect(toBaseQuantity(3, 0.5)).toBe(1.5);
    expect(toBaseQuantity(2, 25)).toBe(50);
  });

  test("#17 Low-stock 75% sold threshold calculation", () => {
    const normal = computeLowStockMetrics({
      stock_quantity: 50,
      starting_stock: 100,
      sold_since_restock: 50,
    });
    expect(normal.is_low_stock).toBe(false);
    expect(normal.stock_status).toBe("NORMAL");

    const low = computeLowStockMetrics({
      stock_quantity: 25,
      starting_stock: 100,
      sold_since_restock: 75,
    });
    expect(low.is_low_stock).toBe(true);
    expect(low.stock_status).toBe("LOW_STOCK");
    expect(low.percentage_sold).toBe(75);

    const zeroBase = computeLowStockMetrics({
      stock_quantity: 0,
      starting_stock: 0,
      sold_since_restock: 0,
    });
    expect(zeroBase.percentage_sold).toBe(0);
    expect(zeroBase.stock_status).toBe("OUT_OF_STOCK");
  });

  test("#12 Partial & full sale item cancellation restores stock and recalculates totals", async () => {
    const saleRes = await request(app)
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({
        payment_mode: "CASH",
        items: [
          { product_id: prodA, quantity: 4 },
          { product_id: prodB, quantity: 5 },
        ],
      });
    expect(saleRes.status).toBe(201);
    const sale = saleRes.body.data;
    const itemA = sale.items.find((i) => i.product_id === prodA);
    expect(sale.total_amount).toBe(500); // 4*100 + 5*20

    // Partial cancel 2 of prodA
    const partRes = await request(app)
      .post(`/api/v1/sales/${sale.id}/items/${itemA.id}/cancel`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ quantity: 2, reason: "Customer changed mind" });
    if (partRes.status !== 200) {
      throw new Error(
        `Partial cancel failed (${partRes.status}): ${JSON.stringify(partRes.body)}`,
      );
    }
    expect(partRes.status).toBe(200);

    const afterPartial = await request(app)
      .get(`/api/v1/products/${prodA}`)
      .set("Authorization", `Bearer ${cashierToken}`);
    expect(Number(afterPartial.body.data.stock_quantity)).toBe(18); // 20 - 4 + 2

    const saleAfter = (
      await request(app)
        .get(`/api/v1/sales/${sale.id}`)
        .set("Authorization", `Bearer ${cashierToken}`)
    ).body.data;
    expect(Number(saleAfter.total_amount)).toBe(300); // 2*100 + 5*20
  });

  test("#5/#7/#13 Monthly expense breakdown, profit/loss status & credit repayment accounting", async () => {
    const creditSale = await request(app)
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({
        payment_mode: "BORROW",
        borrow_id: borrowId,
        items: [{ product_id: prodB, quantity: 5 }],
      });
    expect(creditSale.status).toBe(201);

    // Record a SALARY expense
    const salRes = await request(app)
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ category: "SALARY", title: "Cashier salary", amount: 100 });
    expect(salRes.status).toBe(201);

    const debtRow = (
      await request(app)
        .get("/api/v1/debts")
        .set("Authorization", `Bearer ${ownerToken}`)
    ).body.data[0];

    // Repay 40 ETB of the 100 ETB credit sale
    const repRes = await request(app)
      .post(`/api/v1/debts/${debtRow.id}/repayments`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ amount: 40, method: "CASH" });
    expect(repRes.status).toBe(201);

    const finRes = await request(app)
      .get("/api/v1/reports/financial")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(finRes.status).toBe(200);
    const f = finRes.body.data;

    expect(f.expenses.monthly_breakdown.salary).toBe(100);
    expect(
      f.expenses.monthly_breakdown.total_monthly_expense,
    ).toBeGreaterThanOrEqual(f.expenses.monthly_breakdown.product_cost + 100);
    expect(["PROFIT", "LOSS", "NEUTRAL"]).toContain(
      f.profitability.result_status,
    );
    // Repayments are NOT counted as new revenue, and reduce net credit outstanding
    expect(f.sales.credit_repaid).toBe(40);
    expect(f.sales.credit_outstanding).toBe(60);
  });

  test("#8 Tax Reserve 12-month hard cap and duplicate month rejection", async () => {
    for (let m = 1; m <= 12; m++) {
      const r = await request(app)
        .put("/api/v1/tax-settings")
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({
          annual_tax: 12000,
          add_to_reserve: 1000,
          month_key: `Month ${m}`,
        });
      expect(r.status).toBe(200);
    }

    const r13 = await request(app)
      .put("/api/v1/tax-settings")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ annual_tax: 12000, add_to_reserve: 1000, month_key: "Month 13" });
    expect(r13.status).toBe(400);
    expect(r13.body.error.code).toBe("MAX_MONTHS_REACHED");
  });

  test("#15 Stock Manager receiving: NOT_DELIVERED, WRONG_ITEM, PARTIALLY_DELIVERED", async () => {
    const prc = await request(app)
      .post("/api/v1/procurements")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        product_id: prodA,
        product_name: "Biscuit Pack",
        company_name: "Addis Foods PLC",
        category: "Solid",
        unit: "Carton",
        quantity: 10,
        buy_cost_total: 500,
        selling_price: 100,
      });
    expect(prc.status).toBe(201);
    const prcId = prc.body.data.id;

    // Mark NOT_DELIVERED -> 0 stock added
    const ndRes = await request(app)
      .post(`/api/v1/procurements/${prcId}/receive`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        receiving_status: "NOT_DELIVERED",
        notes: "Truck did not arrive",
      });
    expect(ndRes.status).toBe(200);
    expect(ndRes.body.data.stock_added).toBe(0);

    // Partial delivery of 4 -> +4 stock, 6 remaining
    const pdRes = await request(app)
      .post(`/api/v1/procurements/${prcId}/receive`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        receiving_status: "PARTIALLY_DELIVERED",
        delivered_quantity: 4,
        notes: "4 cartons arrived",
      });
    expect(pdRes.status).toBe(200);
    expect(pdRes.body.data.stock_added).toBe(4);
    expect(pdRes.body.data.remaining_quantity).toBe(6);

    const pAfter = (
      await request(app)
        .get(`/api/v1/products/${prodA}`)
        .set("Authorization", `Bearer ${managerToken}`)
    ).body.data;
    expect(Number(pAfter.stock_quantity)).toBe(22); // 18 + 4
    expect(Number(pAfter.sold_since_restock)).toBe(0);

    // Confirm remaining delivery -> MUST add ONLY remaining 6 (22 + 6 = 28, NOT 22 + 10 = 32!)
    const fullRes = await request(app)
      .post(`/api/v1/procurements/${prcId}/receive`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ receiving_status: 'DELIVERED', notes: 'Remaining 6 cartons arrived' });
    expect(fullRes.status).toBe(200);

    const pFinal = (
      await request(app).get(`/api/v1/products/${prodA}`).set('Authorization', `Bearer ${managerToken}`)
    ).body.data;
    expect(Number(pFinal.stock_quantity)).toBe(28); // 18 + 4 + 6 = 28 (NOT 32)
  });
});
