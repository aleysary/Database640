-- The Fitted Joint — Supabase setup
-- Run in the Supabase SQL editor AFTER schema.sql and seed.sql.
-- It adds what the website needs: read access to the catalogue, two views,
-- and functions for the bag, checkout and newsletter. Safe to run more than once.

-- ---------- Small additions to the schema ----------
-- A random, unguessable token per cart, so one visitor can't read or change another's bag.
ALTER TABLE shopping_cart
  ADD COLUMN IF NOT EXISTS cart_token UUID NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS shopping_cart_cart_token_key ON shopping_cart (cart_token);

CREATE TABLE IF NOT EXISTS newsletter_subscriber (
  sub_id         SERIAL PRIMARY KEY,
  sub_email      TEXT NOT NULL UNIQUE,
  sub_created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Row Level Security ----------
-- Every table is locked by default. The catalogue is readable by anyone;
-- carts, orders, customers and sessions are only reachable through the functions below.
ALTER TABLE category              ENABLE ROW LEVEL SECURITY;
ALTER TABLE affiliation           ENABLE ROW LEVEL SECURITY;
ALTER TABLE size_option           ENABLE ROW LEVEL SECURITY;
ALTER TABLE product               ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variant       ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer              ENABLE ROW LEVEL SECURITY;
ALTER TABLE shopping_cart         ENABLE ROW LEVEL SECURITY;
ALTER TABLE cart_item             ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_session         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order"               ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_item            ENABLE ROW LEVEL SECURITY;
ALTER TABLE newsletter_subscriber ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Catalogue is public" ON category;
DROP POLICY IF EXISTS "Catalogue is public" ON affiliation;
DROP POLICY IF EXISTS "Catalogue is public" ON size_option;
DROP POLICY IF EXISTS "Catalogue is public" ON product;
DROP POLICY IF EXISTS "Catalogue is public" ON product_variant;
CREATE POLICY "Catalogue is public" ON category        FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Catalogue is public" ON affiliation     FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Catalogue is public" ON size_option     FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Catalogue is public" ON product         FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Catalogue is public" ON product_variant FOR SELECT TO anon, authenticated USING (true);

GRANT SELECT ON category, affiliation, size_option, product, product_variant TO anon, authenticated;

-- ---------- Views the website reads ----------
-- One row per product, with its category, lowest price and total stock.
CREATE OR REPLACE VIEW product_listing WITH (security_invoker = true) AS
SELECT p.prod_id, p.prod_name, p.prod_desc, p.prod_image_url,
       c.cat_id, c.cat_name, a.aff_name,
       MIN(v.variant_price)         AS price,
       SUM(v.variant_quantity)::INT AS stock
FROM product p
JOIN category c        ON c.cat_id = p.cat_id
LEFT JOIN affiliation a ON a.aff_id = p.aff_id
JOIN product_variant v ON v.prod_id = p.prod_id
GROUP BY p.prod_id, c.cat_id, a.aff_name;

-- One row per size of a product.
CREATE OR REPLACE VIEW variant_detail WITH (security_invoker = true) AS
SELECT v.variant_id, v.prod_id, v.size_id, s.size_label, s.size_type, s.size_system,
       v.variant_price, v.variant_quantity
FROM product_variant v
JOIN size_option s ON s.size_id = v.size_id;

GRANT SELECT ON product_listing, variant_detail TO anon, authenticated;

-- ---------- Bag ----------
CREATE OR REPLACE FUNCTION create_cart() RETURNS UUID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO shopping_cart (cust_id) VALUES (NULL) RETURNING cart_token;
$$;

CREATE OR REPLACE FUNCTION cart_contents(p_token UUID)
RETURNS TABLE (variant_id INT, prod_id INT, prod_name TEXT, prod_image_url TEXT,
               size_label TEXT, unit_price NUMERIC, quantity INT, in_stock INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.variant_id, p.prod_id, p.prod_name, p.prod_image_url, s.size_label,
         v.variant_price, ci.cart_item_quantity, v.variant_quantity
  FROM shopping_cart sc
  JOIN cart_item ci       ON ci.cart_id = sc.cart_id
  JOIN product_variant v  ON v.variant_id = ci.variant_id
  JOIN product p          ON p.prod_id = v.prod_id
  JOIN size_option s      ON s.size_id = v.size_id
  WHERE sc.cart_token = p_token
  ORDER BY ci.cart_item_time_added;
$$;

-- Sets an item's quantity in the bag (0 removes it). Returns the bag's new item count.
CREATE OR REPLACE FUNCTION set_cart_quantity(p_token UUID, p_variant_id INT, p_qty INT)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cart INT; v_stock INT;
BEGIN
  SELECT cart_id INTO v_cart FROM shopping_cart WHERE cart_token = p_token;
  IF v_cart IS NULL THEN RAISE EXCEPTION 'Cart not found'; END IF;
  IF p_qty IS NULL OR p_qty < 0 OR p_qty > 20 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;

  IF p_qty = 0 THEN
    DELETE FROM cart_item WHERE cart_id = v_cart AND variant_id = p_variant_id;
  ELSE
    SELECT variant_quantity INTO v_stock FROM product_variant WHERE variant_id = p_variant_id;
    IF v_stock IS NULL THEN RAISE EXCEPTION 'Unknown item'; END IF;
    IF p_qty > v_stock THEN
      RAISE EXCEPTION 'Only % left in stock', v_stock;
    END IF;
    INSERT INTO cart_item (cart_id, variant_id, cart_item_quantity, cart_item_time_added)
    VALUES (v_cart, p_variant_id, p_qty, now())
    ON CONFLICT (cart_id, variant_id) DO UPDATE SET cart_item_quantity = EXCLUDED.cart_item_quantity;
  END IF;

  RETURN (SELECT COALESCE(SUM(cart_item_quantity), 0)::INT FROM cart_item WHERE cart_id = v_cart);
END $$;

-- Adds to whatever is already in the bag. Returns the bag's new item count.
CREATE OR REPLACE FUNCTION add_to_cart(p_token UUID, p_variant_id INT, p_qty INT DEFAULT 1)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cart INT; v_have INT;
BEGIN
  IF p_qty IS NULL OR p_qty < 1 OR p_qty > 20 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;
  SELECT cart_id INTO v_cart FROM shopping_cart WHERE cart_token = p_token;
  IF v_cart IS NULL THEN RAISE EXCEPTION 'Cart not found'; END IF;
  SELECT cart_item_quantity INTO v_have FROM cart_item WHERE cart_id = v_cart AND variant_id = p_variant_id;
  RETURN set_cart_quantity(p_token, p_variant_id, COALESCE(v_have, 0) + p_qty);
END $$;

-- ---------- Checkout ----------
-- Turns the bag into an order in one transaction: checks stock, copies each item with
-- its current price and partner fee, reduces stock, empties the bag. Returns the order id.
CREATE OR REPLACE FUNCTION checkout(p_token UUID, p_email TEXT, p_address TEXT, p_method TEXT)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cart INT; v_cust INT; v_order INT; v_total NUMERIC(8,2); r RECORD;
BEGIN
  IF p_email IS NULL OR p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address';
  END IF;
  IF COALESCE(btrim(p_address), '') = '' THEN RAISE EXCEPTION 'Enter a shipping address'; END IF;
  IF p_method NOT IN ('Card', 'PayPal', 'Apple Pay', 'Gift card') THEN
    RAISE EXCEPTION 'Choose a payment method';
  END IF;

  SELECT cart_id, cust_id INTO v_cart, v_cust FROM shopping_cart WHERE cart_token = p_token;
  IF v_cart IS NULL THEN RAISE EXCEPTION 'Cart not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM cart_item WHERE cart_id = v_cart) THEN
    RAISE EXCEPTION 'Your bag is empty';
  END IF;

  -- Lock the variants being bought so two checkouts can't oversell the last item.
  FOR r IN
    SELECT ci.cart_item_quantity AS qty, v.variant_quantity AS stock, p.prod_name, s.size_label
    FROM cart_item ci
    JOIN product_variant v ON v.variant_id = ci.variant_id
    JOIN product p         ON p.prod_id = v.prod_id
    JOIN size_option s     ON s.size_id = v.size_id
    WHERE ci.cart_id = v_cart
    FOR UPDATE OF v
  LOOP
    IF r.qty > r.stock THEN
      RAISE EXCEPTION 'Only % left of % (size %)', r.stock, r.prod_name, r.size_label;
    END IF;
  END LOOP;

  SELECT SUM(ci.cart_item_quantity * v.variant_price) INTO v_total
  FROM cart_item ci JOIN product_variant v ON v.variant_id = ci.variant_id
  WHERE ci.cart_id = v_cart;

  INSERT INTO "order" (cust_id, order_date, order_contact_email, order_method,
                       order_total_amt, order_shipping_address, order_fulfilled)
  VALUES (v_cust, now(), lower(btrim(p_email)), p_method, v_total, btrim(p_address), FALSE)
  RETURNING order_id INTO v_order;

  INSERT INTO order_item (order_id, variant_id, order_item_quantity, order_item_unit_price,
                          aff_id, order_aff_percent)
  SELECT v_order, ci.variant_id, ci.cart_item_quantity, v.variant_price, p.aff_id, a.aff_fee_percent
  FROM cart_item ci
  JOIN product_variant v  ON v.variant_id = ci.variant_id
  JOIN product p          ON p.prod_id = v.prod_id
  LEFT JOIN affiliation a ON a.aff_id = p.aff_id
  WHERE ci.cart_id = v_cart;

  UPDATE product_variant v
  SET variant_quantity = v.variant_quantity - ci.cart_item_quantity
  FROM cart_item ci
  WHERE ci.cart_id = v_cart AND ci.variant_id = v.variant_id;

  DELETE FROM cart_item WHERE cart_id = v_cart;
  RETURN v_order;
END $$;

-- ---------- Newsletter ----------
CREATE OR REPLACE FUNCTION subscribe(p_email TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_email IS NULL OR p_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address';
  END IF;
  INSERT INTO newsletter_subscriber (sub_email) VALUES (lower(btrim(p_email)))
  ON CONFLICT (sub_email) DO NOTHING;
  RETURN TRUE;
END $$;

-- Only these functions are callable from the website.
REVOKE EXECUTE ON FUNCTION create_cart(), cart_contents(UUID), set_cart_quantity(UUID, INT, INT),
  add_to_cart(UUID, INT, INT), checkout(UUID, TEXT, TEXT, TEXT), subscribe(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_cart(), cart_contents(UUID), set_cart_quantity(UUID, INT, INT),
  add_to_cart(UUID, INT, INT), checkout(UUID, TEXT, TEXT, TEXT), subscribe(TEXT) TO anon, authenticated;

-- Supabase gives the public roles table privileges by default. Take them away from the
-- private tables (so direct requests are refused, not just filtered) and make the
-- catalogue read-only.
REVOKE ALL ON customer, shopping_cart, cart_item, login_session, "order", order_item, newsletter_subscriber
  FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON category, affiliation, size_option, product, product_variant
  FROM anon, authenticated;
