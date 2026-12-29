import { Router } from 'express';
import { body } from 'express-validator';
import * as borrowIdController from '../controllers/borrowId.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors, validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { BORROW_ID_STATUSES, ROLES } from '../config/constants.js';

const router = Router();
router.use(authenticate);
router.param('id', validateIdParam);

// Both CASHIER and OWNER can validate a Borrow ID during POS checkout
router.get('/validate/:code', authorize(ROLES.OWNER, ROLES.CASHIER), asyncHandler(borrowIdController.validateCode));

// Only OWNER can list, view, predict, issue, activate, deactivate, or revoke Borrow IDs
router.get('/predictions', authorize(ROLES.OWNER), asyncHandler(borrowIdController.predictions));
router.post('/auto-evaluate', authorize(ROLES.OWNER), asyncHandler(borrowIdController.autoEvaluate));
router.get('/', authorize(ROLES.OWNER), asyncHandler(borrowIdController.list));
router.get('/:id', authorize(ROLES.OWNER), asyncHandler(borrowIdController.getById));
router.post(
  '/',
  authorize(ROLES.OWNER),
  [
    body('customer_id').isInt({ min: 1 }).withMessage('customer_id must be a positive integer'),
    body('credit_limit').optional().isFloat({ min: 0 }),
    body('notes').optional({ nullable: true }).isString().trim(),
  ],
  handleValidationErrors,
  asyncHandler(borrowIdController.issue)
);
router.patch(
  '/:id/status',
  authorize(ROLES.OWNER),
  [
    body('status').isIn(BORROW_ID_STATUSES).withMessage(`status must be one of: ${BORROW_ID_STATUSES.join(', ')}`),
    body('credit_limit').optional().isFloat({ min: 0 }),
    body('notes').optional({ nullable: true }).isString().trim(),
  ],
  handleValidationErrors,
  asyncHandler(borrowIdController.updateStatus)
);

export default router;
