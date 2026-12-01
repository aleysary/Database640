-- The Fitted Joint — customer account setup
-- Run in the Supabase SQL editor after supabase-setup.sql. Safe to run more than once.
-- It adds a password hash to customers and functions for creating an account, signing in
-- and out, keeping the bag with the account and listing past orders.

-- ---------- Small additions to the schema ----------
-- Used to hash passwords (Supabase keeps extensions in the "extensions" schema).
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- A salted bcrypt hash, never the password itself. NULL = customer has no website login.
ALTER TABLE customer
  ADD COLUMN IF NOT EXISTS cust_password_hash TEXT;

-- ---------- Sessions (internal helpers) ----------
-- The browser holds a random session token; login_session only stores its SHA-256 hash.

-- The customer a session token belongs to, or NULL if it is unknown or expired.
CREATE OR REPLACE FUNCTION session_customer(p_session TEXT) RETURNS INT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT cust_id FROM login_session
  WHERE session_token_hash = sha256(convert_to(p_session, 'UTF8')) AND session_expires_at > now();
$$;

-- Starts a 7 day session and returns its token.
CREATE OR REPLACE FUNCTION start_session(p_cust_id INT) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_token TEXT := encode(gen_random_bytes(32), 'hex');
BEGIN
  DELETE FROM login_session WHERE cust_id = p_cust_id AND session_expires_at <= now();
  INSERT INTO login_session (session_token_hash, cust_id, session_created_at, session_expires_at)
  VALUES (sha256(convert_to(v_token, 'UTF8')), p_cust_id, now(), now() + INTERVAL '7 days');
  RETURN v_token;
END $$;

-- ---------- Accounts ----------
-- Creates a customer account and signs it in. Returns the session token.
CREATE OR REPLACE FUNCTION customer_signup(p_email TEXT, p_password TEXT, p_fname TEXT, p_lname TEXT,
                                           p_phone TEXT, p_address TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_email TEXT := lower(btrim(p_email)); v_cust INT;
BEGIN
  IF v_email IS NULL OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address';
  END IF;
  IF p_password IS NULL OR length(p_password) < 8 THEN
    RAISE EXCEPTION 'Password needs at least 8 characters';
  END IF;
  -- bcrypt ignores everything after 72 bytes, so refuse longer passwords.
  IF octet_length(p_password) > 72 THEN RAISE EXCEPTION 'Password is too long'; END IF;
  IF COALESCE(btrim(p_fname), '') = '' THEN RAISE EXCEPTION 'Enter your first name'; END IF;
  IF COALESCE(btrim(p_lname), '') = '' THEN RAISE EXCEPTION 'Enter your last name'; END IF;
  IF COALESCE(btrim(p_phone), '') = '' THEN RAISE EXCEPTION 'Enter a phone number'; END IF;
  IF COALESCE(btrim(p_address), '') = '' THEN RAISE EXCEPTION 'Enter a shipping address'; END IF;
  IF EXISTS (SELECT 1 FROM customer WHERE lower(cust_email_address) = v_email) THEN
    RAISE EXCEPTION 'An account with that email already exists';
  END IF;

  BEGIN
    INSERT INTO customer (cust_email_address, cust_fname, cust_lname, cust_phone, cust_address, cust_password_hash)
    VALUES (v_email, btrim(p_fname), btrim(p_lname), btrim(p_phone), btrim(p_address),
            crypt(p_password, gen_salt('bf', 10)))
    RETURNING cust_id INTO v_cust;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'An account with that email already exists';
  END;

  RETURN start_session(v_cust);
END $$;

-- Checks the email and password. Returns a new session token.
CREATE OR REPLACE FUNCTION customer_login(p_email TEXT, p_password TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_cust INT; v_hash TEXT;
BEGIN
  SELECT cust_id, cust_password_hash INTO v_cust, v_hash
  FROM customer WHERE lower(cust_email_address) = lower(btrim(p_email));

  -- Same message either way, so it doesn't say which part was wrong.
  IF v_hash IS NULL OR p_password IS NULL OR crypt(p_password, v_hash) <> v_hash THEN
    RAISE EXCEPTION 'Wrong email or password';
  END IF;

  RETURN start_session(v_cust);
END $$;

-- Ends a session.
CREATE OR REPLACE FUNCTION customer_logout(p_session TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM login_session WHERE session_token_hash = sha256(convert_to(p_session, 'UTF8'));
  RETURN FOUND;
END $$;

-- The signed-in customer's details, or NULL if the session is no longer valid.
CREATE OR REPLACE FUNCTION customer_profile(p_session TEXT) RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'cust_email_address', cust_email_address, 'cust_fname', cust_fname, 'cust_lname', cust_lname,
    'cust_phone', cust_phone, 'cust_address', cust_address)
  FROM customer WHERE cust_id = session_customer(p_session);
$$;

-- ---------- Bag ----------
-- Returns the token of the bag saved to the signed-in customer, so cust_id is filled in on
-- the cart (checkout() then copies it to the order). p_token is the browser's current bag:
-- a guest bag becomes the customer's, or its items are moved into the one they already have.
CREATE OR REPLACE FUNCTION customer_cart(p_session TEXT, p_token UUID DEFAULT NULL) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cust INT := session_customer(p_session); v_cart INT; v_guest INT;
BEGIN
  IF v_cust IS NULL THEN RAISE EXCEPTION 'Please sign in again'; END IF;
  -- One call at a time per customer, so two open tabs can't each create a bag.
  PERFORM 1 FROM customer WHERE cust_id = v_cust FOR UPDATE;

  SELECT cart_id INTO v_cart FROM shopping_cart WHERE cust_id = v_cust ORDER BY cart_id LIMIT 1;
  SELECT cart_id INTO v_guest FROM shopping_cart WHERE cart_token = p_token AND cust_id IS NULL FOR UPDATE;

  IF v_cart IS NULL THEN
    IF v_guest IS NULL THEN
      INSERT INTO shopping_cart (cust_id) VALUES (v_cust) RETURNING cart_id INTO v_cart;
    ELSE
      UPDATE shopping_cart SET cust_id = v_cust WHERE cart_id = v_guest;
      v_cart := v_guest;
    END IF;
  ELSIF v_guest IS NOT NULL THEN
    -- Quantities of the same item are added together, limited by stock and the 20 per item maximum.
    INSERT INTO cart_item AS ci (cart_id, variant_id, cart_item_quantity, cart_item_time_added)
    SELECT v_cart, g.variant_id, g.cart_item_quantity, g.cart_item_time_added
    FROM cart_item g WHERE g.cart_id = v_guest
    ON CONFLICT (cart_id, variant_id) DO UPDATE
    SET cart_item_quantity = LEAST(
      ci.cart_item_quantity + EXCLUDED.cart_item_quantity, 20,
      GREATEST((SELECT v.variant_quantity FROM product_variant v WHERE v.variant_id = ci.variant_id), 1));

    DELETE FROM cart_item WHERE cart_id = v_guest;
    DELETE FROM shopping_cart WHERE cart_id = v_guest;
  END IF;

  RETURN (SELECT cart_token FROM shopping_cart WHERE cart_id = v_cart);
END $$;

-- ---------- Order history ----------
-- The signed-in customer's orders, newest first, each with its items.
CREATE OR REPLACE FUNCTION customer_orders(p_session TEXT) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cust INT := session_customer(p_session); result JSONB;
BEGIN
  IF v_cust IS NULL THEN RAISE EXCEPTION 'Please sign in again'; END IF;

  SELECT COALESCE(jsonb_agg(h ORDER BY h.order_date DESC), '[]'::jsonb) INTO result FROM (
    SELECT o.order_id, o.order_date, o.order_method, o.order_total_amt,
           o.order_shipping_address, o.order_fulfilled,
           (SELECT COALESCE(jsonb_agg(l ORDER BY l.prod_name, l.size_label), '[]'::jsonb) FROM (
              SELECT p.prod_id, p.prod_name, p.prod_image_url, s.size_label,
                     i.order_item_quantity, i.order_item_unit_price
              FROM order_item i
              JOIN product_variant v ON v.variant_id = i.variant_id
              JOIN product p         ON p.prod_id = v.prod_id
              JOIN size_option s     ON s.size_id = v.size_id
              WHERE i.order_id = o.order_id) l) AS items
    FROM "order" o
    WHERE o.cust_id = v_cust) h;

  RETURN result;
END $$;

-- The session helpers are internal: nobody can call them from the website.
-- (Supabase grants new functions to anon and authenticated by default, so name them here.)
REVOKE EXECUTE ON FUNCTION session_customer(TEXT), start_session(INT) FROM PUBLIC, anon, authenticated;

-- Only these functions are callable from the website.
REVOKE EXECUTE ON FUNCTION customer_signup(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT), customer_login(TEXT, TEXT),
  customer_logout(TEXT), customer_profile(TEXT), customer_cart(TEXT, UUID), customer_orders(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION customer_signup(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT), customer_login(TEXT, TEXT),
  customer_logout(TEXT), customer_profile(TEXT), customer_cart(TEXT, UUID), customer_orders(TEXT) TO anon, authenticated;

-- ---------- Optional, for testing ----------
-- The customers in seed.sql have no password. To sign in as one and see their past orders,
-- remove the dashes below, choose a password and run just these two lines.
-- UPDATE customer SET cust_password_hash = extensions.crypt('choose-a-password', extensions.gen_salt('bf', 10))
-- WHERE cust_email_address = 'maya.patel@example.com';
