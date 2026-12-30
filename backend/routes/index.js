import { Router } from 'express';
import { testConnection } from '../config/db.js';
import authRoutes from './auth.routes.js';
import userRoutes from './user.routes.js';
import productRoutes from './product.routes.js';
import customerRoutes from './customer.routes.js';
import supplierRoutes from './supplier.routes.js';
import inventoryRoutes from './inventory.routes.js';
import saleRoutes from './sale.routes.js';
import debtRoutes from './debt.routes.js';
import expenseRoutes from './expense.routes.js';
import productRequestRoutes from './productRequest.routes.js';
import notificationRoutes from './notification.routes.js';
import auditLogRoutes from './auditLog.routes.js';
import reportRoutes from './report.routes.js';
import borrowIdRoutes from './borrowId.routes.js';
import procurementRoutes from './procurement.routes.js';
import deliveryRoutes from './delivery.routes.js';
import dailyClosingRoutes from './dailyClosing.routes.js';
import taxRoutes from './tax.routes.js';
import categoryRoutes from './category.routes.js';
import variantRoutes from './variant.routes.js';
import creditPurchaseRoutes from './creditPurchase.routes.js';

const router = Router();

router.get('/health', async (_req, res) => {
  try {
    await testConnection();
    return res.status(200).json({ status: 'ok', service: 'SuqFlow API', version: 'v1', database: 'connected' });
  } catch {
    return res.status(503).json({ status: 'degraded', service: 'SuqFlow API', version: 'v1', database: 'disconnected' });
  }
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/products', productRoutes);
router.use('/customers', customerRoutes);
router.use('/suppliers', supplierRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/sales', saleRoutes);
router.use('/debts', debtRoutes);
router.use('/borrow-ids', borrowIdRoutes);
router.use('/procurements', procurementRoutes);
router.use('/deliveries', deliveryRoutes);
router.use('/daily-closings', dailyClosingRoutes);
router.use('/tax-settings', taxRoutes);
router.use('/categories', categoryRoutes);
router.use('/variants', variantRoutes);
router.use('/credit-purchases', creditPurchaseRoutes);
router.use('/expenses', expenseRoutes);
router.use('/product-requests', productRequestRoutes);
router.use('/notifications', notificationRoutes);
router.use('/audit-logs', auditLogRoutes);
router.use('/reports', reportRoutes);

export default router;
