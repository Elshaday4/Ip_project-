-- SuqFlow (ሱቅፍሎው) — Sample Seed Data (Development / Demo)
-- NOTE: For user accounts with hashed passwords, run `npm --workspace=backend run seed`
-- which creates default users using bcrypt securely from environment variables.

USE suqflow;

INSERT IGNORE INTO categories (name, description) VALUES
  ('Groceries', 'Dry goods, grains, oil, sugar, flour, and pantry staples'),
  ('Beverages', 'Soft drinks, bottled water, juice, tea, and coffee'),
  ('Dairy', 'Milk, yogurt, butter, and cheese'),
  ('Personal Care', 'Soap, toothpaste, shampoo, and hygiene items'),
  ('Household', 'Detergents, cleaning supplies, candles, and paper products');

INSERT IGNORE INTO suppliers (name, contact_person, phone, email, address) VALUES
  ('Addis Wholesale Trading', 'Dawit Bekele', '+251911000101', 'dawit@addiswholesale.example', 'Merkato, Addis Ababa'),
  ('Habesha Beverage Distributors', 'Selamawit Girma', '+251911000102', 'selam@habeshabev.example', 'Bole, Addis Ababa'),
  ('Mekelle Household Supply', 'Yonas Tesfaye', '+251911000103', 'yonas@mekellesupply.example', 'Piassa, Addis Ababa');

INSERT IGNORE INTO products (sku, barcode, name, category_id, supplier_id, unit, cost_price, selling_price, stock_quantity, reorder_level, description)
VALUES
  ('GRC-001', '600100100001', 'Sugar (1kg)', 1, 1, 'kg', 85.00, 105.00, 50.000, 10.000, 'Refined white sugar'),
  ('GRC-002', '600100100002', 'Cooking Oil (1L)', 1, 1, 'liter', 180.00, 220.00, 30.000, 8.000, 'Sunflower cooking oil'),
  ('GRC-003', '600100100003', 'Wheat Flour (1kg)', 1, 1, 'kg', 70.00, 90.00, 40.000, 10.000, 'All-purpose wheat flour'),
  ('BEV-001', '600100200001', 'Bottled Water (1L)', 2, 2, 'bottle', 18.00, 25.00, 100.000, 20.000, 'Purified mineral water'),
  ('BEV-002', '600100200002', 'Soft Drink (300ml)', 2, 2, 'bottle', 28.00, 40.00, 60.000, 15.000, 'Carbonated soft drink'),
  ('DRY-001', '600100300001', 'Fresh Milk (500ml)', 3, 1, 'pack', 45.00, 60.00, 20.000, 6.000, 'Pasteurized milk'),
  ('PC-001', '600100400001', 'Bath Soap (100g)', 4, 3, 'pcs', 25.00, 35.00, 45.000, 10.000, 'Antibacterial soap bar'),
  ('HH-001', '600100500001', 'Laundry Detergent (500g)', 5, 3, 'pack', 95.00, 125.00, 25.000, 6.000, 'Powder laundry detergent');

INSERT IGNORE INTO customers (full_name, phone, address, credit_limit, current_debt, notes)
VALUES
  ('Abebe Kebede', '+251911223344', 'Bole Sub-City, Kebele 03', 5000.00, 0.00, 'Regular neighborhood customer'),
  ('Tigist Alemu', '+251922334455', 'Yeka Sub-City, Kebele 07', 3000.00, 0.00, 'Monthly household shopper'),
  ('Walk-in Customer', '+251900000000', 'Store Counter', 0.00, 0.00, 'Default cash customer');
