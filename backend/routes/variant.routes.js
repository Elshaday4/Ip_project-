import { Router } from 'express';
import * as variantService from '../services/variant.service.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { getRequestMeta } from '../middleware/audit.js';
import { validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination, parseSort } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';
import { ROLES } from '../config/constants.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.query);
    const sort = parseSort(
      req.query,
      ['product_name', 'package_label', 'quantity', 'stock_quantity', 'stock_value', 'purchase_price', 'selling_price'],
      'product_name',
      'ASC'
    );
    const { rows, total } = await variantService.listVariants(
      {
        search: req.query.search,
        productId: req.query.product_id,
        category: req.query.category,
        packageSize: req.query.package_size,
        lowStock: req.query.low_stock,
        isActive: req.query.is_active,
        status: req.query.status,
      },
      pagination,
      sort
    );
    return sendPaginated(res, rows, total, pagination.page, pagination.limit);
  })
);

router.get(
  '/low-stock',
  asyncHandler(async (_req, res) => {
    const items = await variantService.getLowStockVariants();
    return sendSuccess(res, items);
  })
);

router.get(
  '/barcode/:barcode',
  asyncHandler(async (req, res) => {
    const variant = await variantService.getVariantByBarcode(req.params.barcode);
    return sendSuccess(res, variant);
  })
);

router.param('id', validateIdParam);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const variant = await variantService.getVariantById(Number(req.params.id));
    return sendSuccess(res, variant);
  })
);

router.post(
  '/',
  authorize(ROLES.OWNER),
  asyncHandler(async (req, res) => {
    const variant = await variantService.createVariant(req.body, req.user, getRequestMeta(req));
    return sendCreated(res, variant, 'Package variant created successfully');
  })
);

router.put(
  '/:id',
  authorize(ROLES.OWNER),
  asyncHandler(async (req, res) => {
    const variant = await variantService.updateVariant(Number(req.params.id), req.body, req.user, getRequestMeta(req));
    return sendSuccess(res, variant, 'Package variant updated successfully');
  })
);

router.patch(
  '/:id/activate',
  authorize(ROLES.OWNER),
  asyncHandler(async (req, res) => {
    const variant = await variantService.activateVariant(Number(req.params.id), req.user, getRequestMeta(req));
    return sendSuccess(res, variant, 'Package variant reactivated successfully');
  })
);

router.delete(
  '/:id',
  authorize(ROLES.OWNER),
  asyncHandler(async (req, res) => {
    const variant = await variantService.deactivateVariant(Number(req.params.id), req.user, getRequestMeta(req));
    return sendSuccess(res, variant, 'Package variant deactivated successfully');
  })
);

export default router;
