-- Migration 009: Add foreign key constraints on variant_id columns
-- Additive & idempotent. Cleans any orphaned variant_id references safely before adding FKs.

UPDATE sale_items si
LEFT JOIN product_variants pv ON pv.id = si.variant_id
SET si.variant_id = NULL
WHERE si.variant_id IS NOT NULL AND pv.id IS NULL;

UPDATE inventory_movements im
LEFT JOIN product_variants pv ON pv.id = im.variant_id
SET im.variant_id = NULL
WHERE im.variant_id IS NOT NULL AND pv.id IS NULL;

UPDATE procurement_requests pr
LEFT JOIN product_variants pv ON pv.id = pr.variant_id
SET pr.variant_id = NULL
WHERE pr.variant_id IS NOT NULL AND pv.id IS NULL;

UPDATE product_requests req
LEFT JOIN product_variants pv ON pv.id = req.variant_id
SET req.variant_id = NULL
WHERE req.variant_id IS NOT NULL AND pv.id IS NULL;

ALTER TABLE sale_items
  ADD CONSTRAINT fk_sale_items_variant FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE SET NULL;

ALTER TABLE inventory_movements
  ADD CONSTRAINT fk_inventory_movements_variant FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE SET NULL;

ALTER TABLE procurement_requests
  ADD CONSTRAINT fk_procurement_requests_variant FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE SET NULL;

ALTER TABLE product_requests
  ADD CONSTRAINT fk_product_requests_variant FOREIGN KEY (variant_id) REFERENCES product_variants (id) ON DELETE SET NULL;
