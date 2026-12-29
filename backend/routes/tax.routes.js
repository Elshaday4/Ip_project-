import { Router } from 'express';
import { body } from 'express-validator';
import * as taxService from '../services/tax.service.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validate.js';
import { getRequestMeta } from '../middleware/audit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { ROLES } from '../config/constants.js';

const router = Router();
router.use(authenticate, authorize(ROLES.OWNER));

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const data = await taxService.getTaxSettings();
    return sendSuccess(res, data);
  })
);

router.put(
  '/',
  [
    body('annual_tax').isFloat({ min: 0 }).withMessage('annual_tax must be non-negative'),
    body('accumulated_reserve').optional().isFloat({ min: 0 }),
    body('add_to_reserve').optional().isFloat({ min: 0 }),
  ],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const data = await taxService.saveTaxSettings(req.body, req.user, getRequestMeta(req));
    return sendSuccess(res, data, 'Annual tax savings reserve updated');
  })
);

router.post(
  '/new-year',
  asyncHandler(async (req, res) => {
    const data = await taxService.startNewTaxYear(req.user, getRequestMeta(req));
    return sendSuccess(res, data, 'New tax year started from Month 1');
  })
);

export default router;
