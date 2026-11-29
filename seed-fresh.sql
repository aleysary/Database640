-- The Fitted Joint — fresh-start data (PostgreSQL)
-- Matches the live shop as of 29 Nov 2026: the full catalogue (6 categories, 4 partner brands,
-- 31 sizes, 18 products with pictures, 92 sizes-with-stock) and NO orders, customers, carts,
-- login sessions or newsletter signups.
--
-- Use this instead of seed.sql when you want an empty shop ready for real orders.
-- Order of files on a new database:
--   1. schema.sql
--   2. seed-fresh.sql          (this file)
--   3. docs/supabase-setup.sql
--   4. docs/owner-setup.sql

BEGIN;

INSERT INTO category (cat_id, cat_name, cat_desc) VALUES
  (1, 'Outerwear', 'Coats, jackets and overshirts built for cold and wet days.'),
  (2, 'Knitwear', 'Sweaters and cardigans in wool, merino and cotton.'),
  (3, 'Trousers', 'Tailored, pleated and wide-leg trousers.'),
  (4, 'Shirts', 'Oxford, flannel and poplin shirts.'),
  (5, 'T-Shirts', 'Heavyweight and everyday cotton tees.'),
  (6, 'Footwear', 'Boots and leather shoes.');

INSERT INTO affiliation (aff_id, aff_name, aff_logo_url, aff_fee_percent) VALUES
  (1, 'Northloom Mills', 'https://cdn.example.com/aff/northloom.png', 0.12),
  (2, 'Brightwater Textiles', 'https://cdn.example.com/aff/brightwater.png', 0.10),
  (3, 'Kestrel Leatherworks', NULL, 0.15),
  (4, 'Hollow Pine Collective', 'https://cdn.example.com/aff/hollowpine.png', 0.08);

INSERT INTO size_option (size_id, cat_id, size_label, size_type, size_system) VALUES
  (1, 1, 'XS', 'Alpha', 'International'),
  (2, 1, 'S', 'Alpha', 'International'),
  (3, 1, 'M', 'Alpha', 'International'),
  (4, 1, 'L', 'Alpha', 'International'),
  (5, 1, 'XL', 'Alpha', 'International'),
  (6, 2, 'XS', 'Alpha', 'International'),
  (7, 2, 'S', 'Alpha', 'International'),
  (8, 2, 'M', 'Alpha', 'International'),
  (9, 2, 'L', 'Alpha', 'International'),
  (10, 2, 'XL', 'Alpha', 'International'),
  (11, 4, 'XS', 'Alpha', 'International'),
  (12, 4, 'S', 'Alpha', 'International'),
  (13, 4, 'M', 'Alpha', 'International'),
  (14, 4, 'L', 'Alpha', 'International'),
  (15, 4, 'XL', 'Alpha', 'International'),
  (16, 5, 'XS', 'Alpha', 'International'),
  (17, 5, 'S', 'Alpha', 'International'),
  (18, 5, 'M', 'Alpha', 'International'),
  (19, 5, 'L', 'Alpha', 'International'),
  (20, 5, 'XL', 'Alpha', 'International'),
  (21, 3, 'W28', 'Waist', 'US'),
  (22, 3, 'W30', 'Waist', 'US'),
  (23, 3, 'W32', 'Waist', 'US'),
  (24, 3, 'W34', 'Waist', 'US'),
  (25, 3, 'W36', 'Waist', 'US'),
  (26, 6, '7', 'Shoe', 'US Men''s'),
  (27, 6, '8', 'Shoe', 'US Men''s'),
  (28, 6, '9', 'Shoe', 'US Men''s'),
  (29, 6, '10', 'Shoe', 'US Men''s'),
  (30, 6, '11', 'Shoe', 'US Men''s'),
  (31, 6, '12', 'Shoe', 'US Men''s');

INSERT INTO product (prod_id, cat_id, aff_id, prod_name, prod_desc, prod_image_url) VALUES
  (1, 1, 1, 'Arden Wool Overcoat', 'Long relaxed overcoat in heavyweight brushed wool.', 'https://aleysary.github.io/Database640/images/products/arden-wool-overcoat.jpg'),
  (2, 1, 2, 'Rook Waxed Jacket', 'Waxed cotton field jacket with corduroy collar.', 'https://aleysary.github.io/Database640/images/products/rook-waxed-jacket.jpg'),
  (3, 1, NULL, 'Tor Flannel Overshirt', 'Heavy flannel overshirt with chest pockets.', 'https://aleysary.github.io/Database640/images/products/tor-flannel-overshirt.jpg'),
  (4, 1, 1, 'Bram Quilted Liner', 'Lightweight quilted liner jacket.', 'https://aleysary.github.io/Database640/images/products/bram-quilted-liner.jpg'),
  (5, 2, 1, 'Fell Cable Knit', 'Chunky cable-knit crewneck in lambswool.', 'https://aleysary.github.io/Database640/images/products/fell-cable-knit.jpg'),
  (6, 2, NULL, 'Wren Merino Crew', 'Fine-gauge merino crewneck.', 'https://aleysary.github.io/Database640/images/products/wren-merino-crew.jpg'),
  (7, 2, 4, 'Moor Shawl Cardigan', 'Shawl-collar cardigan in brushed wool.', 'https://aleysary.github.io/Database640/images/products/moor-shawl-cardigan.jpg'),
  (8, 3, 2, 'Loma Pleated Trouser', 'Double-pleated wool-blend trouser.', 'https://aleysary.github.io/Database640/images/products/loma-pleated-trouser.jpg'),
  (9, 3, NULL, 'Ash Wide-Leg Trouser', 'Wide-leg cotton twill trouser.', 'https://aleysary.github.io/Database640/images/products/ash-wide-leg-trouser.jpg'),
  (10, 3, 2, 'Dale Fatigue Pant', 'Relaxed cotton ripstop fatigue pant.', 'https://aleysary.github.io/Database640/images/products/dale-fatigue-pant.jpg'),
  (11, 4, 2, 'Hale Oxford Shirt', 'Button-down shirt in washed oxford cloth.', 'https://aleysary.github.io/Database640/images/products/hale-oxford-shirt.jpg'),
  (12, 4, NULL, 'Coll Poplin Shirt', 'Crisp cotton poplin shirt.', 'https://aleysary.github.io/Database640/images/products/coll-poplin-shirt.jpg'),
  (13, 4, 4, 'Ridge Chambray Shirt', 'Workwear chambray shirt.', 'https://aleysary.github.io/Database640/images/products/ridge-chambray-shirt.jpg'),
  (14, 5, NULL, 'Base Heavyweight Tee', 'Boxy 280gsm cotton tee.', 'https://aleysary.github.io/Database640/images/products/base-heavyweight-tee.jpg'),
  (15, 5, 4, 'Pocket Tee', 'Everyday cotton tee with chest pocket.', 'https://aleysary.github.io/Database640/images/products/pocket-tee.jpg'),
  (16, 5, NULL, 'Loop Long-Sleeve Tee', 'Loopwheel long-sleeve tee.', 'https://aleysary.github.io/Database640/images/products/loop-long-sleeve-tee.jpg'),
  (17, 6, 3, 'Fen Leather Boot', 'Goodyear-welted leather lace-up boot.', 'https://aleysary.github.io/Database640/images/products/fen-leather-boot.jpg'),
  (18, 6, 3, 'Pell Suede Derby', 'Suede derby with crepe sole.', 'https://aleysary.github.io/Database640/images/products/pell-suede-derby.jpg');

-- (variant_id, prod_id, size_id, price, stock) — stock as it is in the live shop
INSERT INTO product_variant (variant_id, prod_id, size_id, variant_price, variant_quantity) VALUES
  (1, 1, 1, 289.00, 1),
  (2, 1, 2, 289.00, 0),
  (3, 1, 3, 289.00, 12),
  (4, 1, 4, 289.00, 8),
  (5, 1, 5, 289.00, 8),
  (6, 2, 1, 229.00, 5),
  (7, 2, 2, 229.00, 2),
  (8, 2, 3, 229.00, 30),
  (9, 2, 4, 229.00, 2),
  (10, 2, 5, 229.00, 20),
  (11, 3, 1, 129.00, 0),
  (12, 3, 2, 129.00, 0),
  (13, 3, 3, 129.00, 0),
  (14, 3, 4, 129.00, 8),
  (15, 3, 5, 129.00, 8),
  (16, 4, 1, 149.00, 30),
  (17, 4, 2, 149.00, 0),
  (18, 4, 3, 149.00, 30),
  (19, 4, 4, 149.00, 8),
  (20, 4, 5, 149.00, 30),
  (21, 5, 6, 159.00, 20),
  (22, 5, 7, 159.00, 8),
  (23, 5, 8, 159.00, 25),
  (24, 5, 9, 159.00, 12),
  (25, 5, 10, 159.00, 0),
  (26, 6, 6, 109.00, 5),
  (27, 6, 7, 109.00, 20),
  (28, 6, 8, 109.00, 15),
  (29, 6, 9, 109.00, 12),
  (30, 6, 10, 109.00, 5),
  (31, 7, 6, 179.00, 8),
  (32, 7, 7, 179.00, 15),
  (33, 7, 8, 179.00, 2),
  (34, 7, 9, 179.00, 2),
  (35, 7, 10, 179.00, 20),
  (36, 8, 21, 139.00, 2),
  (37, 8, 22, 139.00, 15),
  (38, 8, 23, 139.00, 15),
  (39, 8, 24, 139.00, 12),
  (40, 8, 25, 139.00, 0),
  (41, 9, 21, 119.00, 25),
  (42, 9, 22, 119.00, 30),
  (43, 9, 23, 119.00, 2),
  (44, 9, 24, 119.00, 20),
  (45, 9, 25, 119.00, 2),
  (46, 10, 21, 109.00, 30),
  (47, 10, 22, 109.00, 12),
  (48, 10, 23, 109.00, 15),
  (49, 10, 24, 109.00, 8),
  (50, 10, 25, 109.00, 2),
  (51, 11, 11, 89.00, 0),
  (52, 11, 12, 89.00, 8),
  (53, 11, 13, 89.00, 12),
  (54, 11, 14, 89.00, 2),
  (55, 11, 15, 89.00, 8),
  (56, 12, 11, 85.00, 2),
  (57, 12, 12, 85.00, 20),
  (58, 12, 13, 85.00, 12),
  (59, 12, 14, 85.00, 25),
  (60, 12, 15, 85.00, 15),
  (61, 13, 11, 95.00, 5),
  (62, 13, 12, 95.00, 15),
  (63, 13, 13, 95.00, 15),
  (64, 13, 14, 95.00, 8),
  (65, 13, 15, 95.00, 12),
  (66, 14, 16, 45.00, 2),
  (67, 14, 17, 45.00, 5),
  (68, 14, 18, 45.00, 30),
  (69, 14, 19, 45.00, 8),
  (70, 14, 20, 45.00, 5),
  (71, 15, 16, 38.00, 25),
  (72, 15, 17, 38.00, 20),
  (73, 15, 18, 38.00, 12),
  (74, 15, 19, 38.00, 30),
  (75, 15, 20, 38.00, 8),
  (76, 16, 16, 55.00, 15),
  (77, 16, 17, 55.00, 0),
  (78, 16, 18, 55.00, 8),
  (79, 16, 19, 55.00, 0),
  (80, 16, 20, 55.00, 15),
  (81, 17, 26, 329.00, 20),
  (82, 17, 27, 329.00, 12),
  (83, 17, 28, 329.00, 2),
  (84, 17, 29, 329.00, 8),
  (85, 17, 30, 329.00, 15),
  (86, 17, 31, 329.00, 8),
  (87, 18, 26, 249.00, 25),
  (88, 18, 27, 249.00, 20),
  (89, 18, 28, 249.00, 25),
  (90, 18, 29, 249.00, 5),
  (91, 18, 30, 249.00, 12),
  (92, 18, 31, 249.00, 5);

-- Keep the SERIAL counters after the inserted ids, and start orders/customers/carts at 1.
SELECT setval(pg_get_serial_sequence('category', 'cat_id'), (SELECT MAX(cat_id) FROM category));
SELECT setval(pg_get_serial_sequence('affiliation', 'aff_id'), (SELECT MAX(aff_id) FROM affiliation));
SELECT setval(pg_get_serial_sequence('size_option', 'size_id'), (SELECT MAX(size_id) FROM size_option));
SELECT setval(pg_get_serial_sequence('product', 'prod_id'), (SELECT MAX(prod_id) FROM product));
SELECT setval(pg_get_serial_sequence('product_variant', 'variant_id'), (SELECT MAX(variant_id) FROM product_variant));
SELECT setval(pg_get_serial_sequence('"order"', 'order_id'), 1, false);
SELECT setval(pg_get_serial_sequence('customer', 'cust_id'), 1, false);
SELECT setval(pg_get_serial_sequence('shopping_cart', 'cart_id'), 1, false);

COMMIT;
