-- SuqFlow (ሱቅፍሎው) — Sample Seed Data (Development / Demo)
-- Run `npm --workspace=backend run seed` to also create the OWNER user securely with bcrypt.

USE suqflow;

INSERT IGNORE INTO suppliers (name, contact_person, phone, email, address) VALUES
  ('Addis Wholesale Trading', 'Dawit Bekele', '+251911000101', 'dawit@addiswholesale.example', 'Merkato, Addis Ababa'),
  ('Habesha Beverage Distributors', 'Selamawit Girma', '+251911000102', 'selam@habeshabev.example', 'Bole, Addis Ababa'),
  ('Mekelle Household Supply', 'Yonas Tesfaye', '+251911000103', 'yonas@mekellesupply.example', 'Piassa, Addis Ababa');

INSERT IGNORE INTO products (sku, barcode, name, category, unit, cost_price, selling_price, stock_quantity, reorder_level, description)
VALUES
  ('GRC-001', '600100100001', 'Sugar (1kg)', 'Groceries', 'kg', 85.00, 105.00, 50.000, 10.000, 'Refined white sugar'),
  ('GRC-002', '600100100002', 'Cooking Oil (1L)', 'Groceries', 'liter', 180.00, 220.00, 30.000, 8.000, 'Sunflower cooking oil'),
  ('GRC-003', '600100100003', 'Wheat Flour (1kg)', 'Groceries', 'kg', 70.00, 90.00, 40.000, 10.000, 'All-purpose wheat flour'),
  ('BEV-001', '600100200001', 'Bottled Water (1L)', 'Beverages', 'bottle', 18.00, 25.00, 100.000, 20.000, 'Purified mineral water'),
  ('BEV-002', '600100200002', 'Soft Drink (300ml)', 'Beverages', 'bottle', 28.00, 40.00, 60.000, 15.000, 'Carbonated soft drink'),
  ('DRY-001', '600100300001', 'Fresh Milk (500ml)', 'Dairy', 'pack', 45.00, 60.00, 20.000, 6.000, 'Pasteurized milk'),
  ('PC-001', '600100400001', 'Bath Soap (100g)', 'Personal Care', 'pcs', 25.00, 35.00, 45.000, 10.000, 'Antibacterial soap bar'),
  ('HH-001', '600100500001', 'Laundry Detergent (500g)', 'Household', 'pack', 95.00, 125.00, 25.000, 6.000, 'Powder laundry detergent');

INSERT IGNORE INTO customers (full_name, phone, address, notes)
VALUES
  ('Abebe Kebede', '+251911223344', 'Bole Sub-City, Kebele 03', 'Regular neighborhood customer'),
  ('Tigist Alemu', '+251922334455', 'Yeka Sub-City, Kebele 07', 'Monthly household shopper');
