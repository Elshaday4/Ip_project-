/**
 * Read-only live MySQL/MariaDB smoke check for SuqFlow.
 * Usage: npm --workspace=backend run smoke
 */
import { closePool, query, testConnection } from '../config/db.js';
import * as variantModel from '../models/variant.model.js';
import * as creditPurchaseModel from '../models/creditPurchase.model.js';
import * as reportService from '../services/report.service.js';

const EXPECTED_TABLES = [
  'users',
  'suppliers',
  'products',
  'product_variants',
  'customers',
  'sales',
  'sale_items',
  'payments',
  'payment_allocations',
  'debts',
  'debt_repayments',
  'inventory_movements',
  'expenses',
  'notifications',
  'audit_logs',
  'product_requests',
  'borrow_ids',
  'procurement_requests',
  'daily_closings',
  'delivery_requests',
  'tax_settings',
  'password_reset_tokens',
  'product_categories',
  'credit_purchases',
];

async function run() {
  try {
    await testConnection();
    console.log('✓ Database connection established');

    const tableRows = await query(
      'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()'
    );
    const present = new Set(tableRows.map((r) => r.TABLE_NAME));
    const missing = EXPECTED_TABLES.filter((t) => !present.has(t));
    if (missing.length) {
      throw new Error(`Missing expected table(s): ${missing.join(', ')}`);
    }
    console.log(`✓ All ${EXPECTED_TABLES.length} expected tables present`);

    const fkRows = await query(
      `SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME
       FROM information_schema.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL`
    );
    const variantFks = fkRows.filter((r) => r.COLUMN_NAME === 'variant_id' && r.REFERENCED_TABLE_NAME === 'product_variants');
    const cpFks = fkRows.filter((r) => r.TABLE_NAME === 'credit_purchases');
    console.log(`✓ Foreign keys active: ${fkRows.length} total (${variantFks.length} variant_id FKs, ${cpFks.length} credit_purchases FKs)`);

    const varRes = await variantModel.findAll({ status: 'ACTIVE_IN_STOCK', limit: 10, offset: 0 });
    console.log(`✓ variantModel.findAll OK (${varRes.total} active in-stock variants)`);

    const cpRes = await creditPurchaseModel.findAll({ limit: 10, offset: 0 });
    console.log(`✓ creditPurchaseModel.findAll OK (${cpRes.total} credit purchases)`);

    const inv = await reportService.getInventoryReport();
    console.log(`✓ reportService.getInventoryReport OK (low_stock=${inv.valuation.low_stock_count}, out=${inv.valuation.out_of_stock_count}, cost_value=${inv.valuation.cost_value})`);

    const fin = await reportService.getFinancialSummary();
    console.log(`✓ reportService.getFinancialSummary OK (sales=${fin.sales.total_sales}, net_profit=${fin.profitability.net_profit})`);

    console.log('\nSMOKE CHECK PASSED');
  } finally {
    await closePool();
  }
}

run().catch((err) => {
  console.error('✗ SMOKE CHECK FAILED:', err.message);
  process.exit(1);
});
