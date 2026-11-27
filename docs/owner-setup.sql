-- The Fitted Joint — owner dashboard setup
-- Run in the Supabase SQL editor after supabase-setup.sql.
-- Only signed-in users whose (confirmed) email is in store_owner can call these functions.

CREATE TABLE IF NOT EXISTS store_owner (
  owner_email TEXT PRIMARY KEY
);
ALTER TABLE store_owner ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON store_owner FROM anon, authenticated;

INSERT INTO store_owner (owner_email) VALUES ('aleysary4@gmail.com')
ON CONFLICT DO NOTHING;

-- True only for a signed-in user with a confirmed email that is on the owner list.
CREATE OR REPLACE FUNCTION is_owner() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    JOIN store_owner o ON lower(o.owner_email) = lower(u.email)
    WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL
  );
$$;

-- Everything the dashboard shows, in one call.
CREATE OR REPLACE FUNCTION owner_dashboard() RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE result JSONB;
BEGIN
  IF NOT is_owner() THEN
    RAISE EXCEPTION 'This account is not the store owner' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'generated_at', now(),
    'kpis', (
      SELECT jsonb_build_object(
        'revenue',      COALESCE(SUM(order_total_amt), 0),
        'orders',       COUNT(*),
        'avg_order',    COALESCE(ROUND(AVG(order_total_amt), 2), 0),
        'to_ship',      COUNT(*) FILTER (WHERE NOT order_fulfilled),
        'revenue_30d',  COALESCE(SUM(order_total_amt) FILTER (WHERE order_date >= now() - INTERVAL '30 days'), 0),
        'orders_30d',   COUNT(*) FILTER (WHERE order_date >= now() - INTERVAL '30 days')
      ) FROM "order"),
    'units_sold',   (SELECT COALESCE(SUM(order_item_quantity), 0) FROM order_item),
    'partner_fees', (SELECT COALESCE(ROUND(SUM(order_item_quantity * order_item_unit_price * order_aff_percent), 2), 0)
                     FROM order_item WHERE aff_id IS NOT NULL),
    'customers',    (SELECT COUNT(*) FROM customer),
    'subscribers',  (SELECT COUNT(*) FROM newsletter_subscriber),
    'monthly', (
      SELECT COALESCE(jsonb_agg(m ORDER BY m.month), '[]'::jsonb) FROM (
        SELECT to_char(date_trunc('month', order_date AT TIME ZONE 'America/New_York'), 'YYYY-MM') AS month,
               SUM(order_total_amt) AS revenue, COUNT(*) AS orders
        FROM "order" GROUP BY 1) m),
    'by_category', (
      SELECT COALESCE(jsonb_agg(c ORDER BY c.revenue DESC), '[]'::jsonb) FROM (
        SELECT cat.cat_name, SUM(i.order_item_quantity * i.order_item_unit_price) AS revenue,
               SUM(i.order_item_quantity) AS units
        FROM order_item i
        JOIN product_variant v ON v.variant_id = i.variant_id
        JOIN product p         ON p.prod_id = v.prod_id
        JOIN category cat      ON cat.cat_id = p.cat_id
        GROUP BY cat.cat_name) c),
    'top_products', (
      SELECT COALESCE(jsonb_agg(t ORDER BY t.revenue DESC), '[]'::jsonb) FROM (
        SELECT p.prod_id, p.prod_name, SUM(i.order_item_quantity) AS units,
               SUM(i.order_item_quantity * i.order_item_unit_price) AS revenue
        FROM order_item i
        JOIN product_variant v ON v.variant_id = i.variant_id
        JOIN product p         ON p.prod_id = v.prod_id
        GROUP BY p.prod_id, p.prod_name
        ORDER BY revenue DESC LIMIT 6) t),
    'partners', (
      SELECT COALESCE(jsonb_agg(a ORDER BY a.fee DESC), '[]'::jsonb) FROM (
        SELECT af.aff_name, SUM(i.order_item_quantity * i.order_item_unit_price) AS sales,
               ROUND(SUM(i.order_item_quantity * i.order_item_unit_price * i.order_aff_percent), 2) AS fee
        FROM order_item i JOIN affiliation af ON af.aff_id = i.aff_id
        GROUP BY af.aff_name) a),
    'low_stock', (
      SELECT COALESCE(jsonb_agg(l ORDER BY l.variant_quantity, l.prod_name), '[]'::jsonb) FROM (
        SELECT v.variant_id, p.prod_id, p.prod_name, s.size_label, v.variant_quantity
        FROM product_variant v
        JOIN product p     ON p.prod_id = v.prod_id
        JOIN size_option s ON s.size_id = v.size_id
        WHERE v.variant_quantity <= 2) l),
    'recent_orders', (
      SELECT COALESCE(jsonb_agg(r ORDER BY r.order_date DESC), '[]'::jsonb) FROM (
        SELECT o.order_id, o.order_date, o.order_contact_email, o.order_method, o.order_total_amt,
               o.order_fulfilled, o.order_shipping_address,
               NULLIF(btrim(COALESCE(c.cust_fname, '') || ' ' || COALESCE(c.cust_lname, '')), '') AS customer_name,
               (SELECT SUM(order_item_quantity) FROM order_item i WHERE i.order_id = o.order_id) AS items
        FROM "order" o LEFT JOIN customer c ON c.cust_id = o.cust_id
        ORDER BY o.order_date DESC LIMIT 20) r)
  ) INTO result;

  RETURN result;
END $$;

-- Mark an order shipped / not shipped.
CREATE OR REPLACE FUNCTION owner_set_fulfilled(p_order_id INT, p_fulfilled BOOLEAN) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_owner() THEN
    RAISE EXCEPTION 'This account is not the store owner' USING ERRCODE = '42501';
  END IF;
  UPDATE "order" SET order_fulfilled = p_fulfilled WHERE order_id = p_order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order % not found', p_order_id; END IF;
  RETURN p_fulfilled;
END $$;

-- Set the stock count for one size of a product.
CREATE OR REPLACE FUNCTION owner_set_stock(p_variant_id INT, p_qty INT) RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_owner() THEN
    RAISE EXCEPTION 'This account is not the store owner' USING ERRCODE = '42501';
  END IF;
  IF p_qty IS NULL OR p_qty < 0 OR p_qty > 9999 THEN RAISE EXCEPTION 'Stock must be between 0 and 9999'; END IF;
  UPDATE product_variant SET variant_quantity = p_qty WHERE variant_id = p_variant_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item % not found', p_variant_id; END IF;
  RETURN p_qty;
END $$;

-- Signed-in users only (each function also checks is_owner()).
REVOKE EXECUTE ON FUNCTION is_owner(), owner_dashboard(), owner_set_fulfilled(INT, BOOLEAN), owner_set_stock(INT, INT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_owner(), owner_dashboard(), owner_set_fulfilled(INT, BOOLEAN), owner_set_stock(INT, INT)
  TO authenticated;
