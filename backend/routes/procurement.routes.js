import { Router } from 'express';
import { body } from 'express-validator';
import * as procurementController from '../controllers/procurement.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors, validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';

const router = Router();
router.use(authenticate, authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER));
router.param('id', validateIdParam);

router.get('/', asyncHandler(procurementController.list));
router.get('/:id', asyncHandler(procurementController.getById));

router.post(
  '/',
  authorize(ROLES.OWNER),
  [
    body('items').optional().isArray({ min: 1 }),
    body('product_id').optional({ nullable: true }).isInt({ min: 1 }),
    body('product_name').optional({ nullable: true }).isString().trim(),
    body('category').optional({ nullable: true }).isString().trim(),
    body('unit').optional({ nullable: true }).isString().trim(),
    body('selling_price').optional().isFloat({ min: 0 }),
    body('reorder_level').optional().isFloat({ min: 0 }),
    body('supplier_id').optional({ nullable: true }).isInt({ min: 1 }),
    body('supplier_name').optional({ nullable: true }).isString().trim(),
    body('company_name').optional({ nullable: true }).isString().trim(),
    body('quantity').optional().isFloat({ gt: 0 }).withMessage('quantity must be greater than zero'),
    body('purchase_cost').optional().isFloat({ min: 0 }),
    body('buy_cost_total').optional().isFloat({ min: 0 }),
    body('transport_expense').optional().isFloat({ min: 0 }),
    body('loading_expense').optional().isFloat({ min: 0 }),
    body('other_expense').optional().isFloat({ min: 0 }),
    body('purchase_date').optional({ nullable: true, checkFalsy: true }).isISO8601(),
  ],
  handleValidationErrors,
  asyncHandler(procurementController.create)
);

router.put(
  '/:id',
  authorize(ROLES.OWNER),
  [
    body('supplier_id').optional({ nullable: true }).isInt({ min: 1 }),
    body('supplier_name').optional({ nullable: true }).isString().trim(),
    body('company_name').optional({ nullable: true }).isString().trim(),
    body('quantity').optional().isFloat({ gt: 0 }),
    body('purchase_cost').optional().isFloat({ min: 0 }),
    body('buy_cost_total').optional().isFloat({ min: 0 }),
    body('transport_expense').optional().isFloat({ min: 0 }),
    body('loading_expense').optional().isFloat({ min: 0 }),
    body('other_expense').optional().isFloat({ min: 0 }),
  ],
  handleValidationErrors,
  asyncHandler(procurementController.update)
);

router.post(
  '/:id/confirm',
  authorize(ROLES.SUPPLIER_MANAGER),
  asyncHandler(procurementController.confirm)
);

router.post(
  '/:id/mismatch',
  authorize(ROLES.SUPPLIER_MANAGER),
  [body('reason').isString().trim().notEmpty().withMessage('Mismatch reason is required')],
  handleValidationErrors,
  asyncHandler(procurementController.mismatch)
);

router.post(
  '/:id/receive',
  authorize(ROLES.SUPPLIER_MANAGER),
  [
    body('receiving_status').isIn(['DELIVERED', 'PARTIALLY_DELIVERED', 'NOT_DELIVERED', 'WRONG_ITEM']),
    body('delivered_quantity').optional({ nullable: true }).isFloat({ min: 0 }),
    body('notes').optional({ nullable: true }).isString().trim(),
  ],
  handleValidationErrors,
  asyncHandler(procurementController.receive)
);

export default router;
