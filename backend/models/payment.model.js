import { query } from '../config/db.js';

export async function createPayment(data, connection = null) {
  const result = await query(
    `INSERT INTO payments (sale_id, payment_mode, total_amount, status, received_by)
     VALUES (?, ?, ?, 'COMPLETED', ?)`,
    [data.sale_id, data.payment_mode, data.total_amount, data.received_by],
    connection
  );
  return result.insertId;
}

export async function createAllocation(data, connection = null) {
  const result = await query(
    `INSERT INTO payment_allocations (
      payment_id, sale_id, method, amount, customer_id, reference_code, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, 'COMPLETED', ?)`,
    [
      data.payment_id,
      data.sale_id,
      data.method,
      data.amount,
      data.customer_id || null,
      data.reference_code || null,
      data.notes || null,
    ],
    connection
  );
  return result.insertId;
}

export async function findAllocationsBySaleId(saleId, connection = null) {
  return query(
    `SELECT pa.*, c.full_name AS customer_name
     FROM payment_allocations pa
     LEFT JOIN customers c ON c.id = pa.customer_id
     WHERE pa.sale_id = ?
     ORDER BY pa.id ASC`,
    [saleId],
    connection
  );
}

export async function reverseBySaleId(saleId, connection = null) {
  await query(
    `UPDATE payments SET status = 'REVERSED', reversed_at = NOW() WHERE sale_id = ?`,
    [saleId],
    connection
  );
  await query(
    `UPDATE payment_allocations SET status = 'REVERSED' WHERE sale_id = ?`,
    [saleId],
    connection
  );
}
