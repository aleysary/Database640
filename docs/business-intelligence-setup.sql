-- The Fitted Joint — business intelligence setup
-- Run in the Supabase SQL editor after owner-setup.sql (it needs is_owner()). Safe to run more than once.
-- Adds three reports for the owner dashboard. Anyone not on the owner list gets no rows.

-- ---------- Restock forecast ----------
-- For each size: units sold in the last p_days days, how many days the stock will last at
-- that rate, and how many to reorder to cover the next p_cover_days days.
CREATE OR REPLACE FUNCTION restock_forecast(p_days INT DEFAULT 90, p_cover_days INT DEFAULT 30)
RETURNS TABLE (variant_id INT, prod_name TEXT, size_label TEXT, in_stock INT,
               units_sold BIGINT, avg_daily_sales NUMERIC, days_of_stock NUMERIC,
               suggested_reorder INT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH sales AS (
    SELECT i.variant_id, SUM(i.order_item_quantity) AS units
    FROM order_item i
    JOIN "order" o ON o.order_id = i.order_id
    WHERE o.order_date >= now() - make_interval(days => GREATEST(p_days, 1))
    GROUP BY i.variant_id
  ),
  rates AS (
    SELECT v.variant_id, p.prod_name, s.size_label, v.variant_quantity AS stock,
           COALESCE(x.units, 0) AS units,
           COALESCE(x.units, 0)::NUMERIC / GREATEST(p_days, 1) AS daily
    FROM product_variant v
    JOIN product p     ON p.prod_id = v.prod_id
    JOIN size_option s ON s.size_id = v.size_id
    LEFT JOIN sales x  ON x.variant_id = v.variant_id
  )
  SELECT r.variant_id, r.prod_name, r.size_label, r.stock, r.units,
         ROUND(r.daily, 3),
         ROUND(r.stock / NULLIF(r.daily, 0), 1),
         GREATEST(CEIL(r.units::NUMERIC * p_cover_days / GREATEST(p_days, 1)) - r.stock, 0)::INT
  FROM rates r
  WHERE is_owner()
  ORDER BY r.stock / NULLIF(r.daily, 0) NULLS LAST, r.prod_name, r.size_label;
$$;

-- ---------- Frequently bought together (market basket analysis) ----------
-- Product pairs found in at least p_min_orders orders, listed in both directions.
--   support    = share of all orders containing both
--   confidence = share of orders with product_a that also contain product_b
--   lift       = confidence compared with how often product_b sells anyway (above 1 = linked)
CREATE OR REPLACE FUNCTION frequently_bought_together(p_min_orders INT DEFAULT 2)
RETURNS TABLE (product_a TEXT, product_b TEXT, orders_together BIGINT,
               support NUMERIC, confidence NUMERIC, lift NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH basket AS (
    SELECT DISTINCT i.order_id, v.prod_id
    FROM order_item i
    JOIN product_variant v ON v.variant_id = i.variant_id
  ),
  total AS (
    SELECT COUNT(DISTINCT order_id)::NUMERIC AS n FROM basket
  ),
  singles AS (
    SELECT prod_id, COUNT(*) AS cnt FROM basket GROUP BY prod_id
  ),
  pairs AS (
    SELECT a.prod_id AS a_id, b.prod_id AS b_id, COUNT(*) AS cnt
    FROM basket a
    JOIN basket b ON b.order_id = a.order_id AND b.prod_id <> a.prod_id
    GROUP BY a.prod_id, b.prod_id
    HAVING COUNT(*) >= p_min_orders
  )
  SELECT pa.prod_name, pb.prod_name, pr.cnt,
         ROUND(pr.cnt / t.n, 4),
         ROUND(pr.cnt::NUMERIC / sa.cnt, 4),
         ROUND((pr.cnt::NUMERIC / sa.cnt) / (sb.cnt / t.n), 2)
  FROM pairs pr
  CROSS JOIN total t
  JOIN singles sa ON sa.prod_id = pr.a_id
  JOIN singles sb ON sb.prod_id = pr.b_id
  JOIN product pa ON pa.prod_id = pr.a_id
  JOIN product pb ON pb.prod_id = pr.b_id
  WHERE is_owner()
  ORDER BY 6 DESC, 3 DESC, 1, 2;
$$;

-- ---------- Monthly sales trend ----------
-- One row per month (New York time) from the first order to now, including months with no
-- sales: totals, average and median order, growth on the month before and a 3 month average.
CREATE OR REPLACE FUNCTION monthly_sales_trend()
RETURNS TABLE (sales_month DATE, orders BIGINT, revenue NUMERIC, avg_order_value NUMERIC,
               median_order_value NUMERIC, growth_percent NUMERIC,
               moving_avg_3mo NUMERIC, month_in_progress BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH o AS (
    SELECT date_trunc('month', order_date AT TIME ZONE 'America/New_York') AS mon,
           order_total_amt AS amt
    FROM "order"
  ),
  months AS (
    SELECT generate_series(
             (SELECT MIN(mon) FROM o),
             date_trunc('month', now() AT TIME ZONE 'America/New_York'),
             INTERVAL '1 month') AS mon
  ),
  totals AS (
    SELECT m.mon,
           COUNT(o.amt)            AS cnt,
           COALESCE(SUM(o.amt), 0) AS rev,
           AVG(o.amt)              AS mean,
           PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY o.amt) AS med
    FROM months m
    LEFT JOIN o ON o.mon = m.mon
    GROUP BY m.mon
  )
  SELECT t.mon::DATE, t.cnt, t.rev,
         ROUND(t.mean, 2),
         ROUND(t.med::NUMERIC, 2),
         ROUND(100 * (t.rev - LAG(t.rev) OVER w) / NULLIF(LAG(t.rev) OVER w, 0), 1),
         ROUND(AVG(t.rev) OVER (w ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 2),
         t.mon = date_trunc('month', now() AT TIME ZONE 'America/New_York')
  FROM totals t
  WHERE is_owner()
  WINDOW w AS (ORDER BY t.mon)
  ORDER BY t.mon;
$$;

-- Signed-in users only (each function also checks is_owner()).
REVOKE EXECUTE ON FUNCTION restock_forecast(INT, INT), frequently_bought_together(INT), monthly_sales_trend()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION restock_forecast(INT, INT), frequently_bought_together(INT), monthly_sales_trend()
  TO authenticated;
