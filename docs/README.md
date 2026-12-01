# The Fitted Joint — website

Live site: https://aleysary.github.io/Database640/

A clothing shop front end (plain HTML, CSS and JavaScript) backed by the PostgreSQL
database in this repo, hosted on [Supabase](https://supabase.com).

The product grid, filters, sizes, prices and stock come from the database, and so do the
bag, checkout and newsletter. Without Supabase details the site runs in **demo mode** on
built-in sample products, so you can open it straight away.

## Files

| File | What it does |
|---|---|
| `index.html` | Home page: product grid with category filters and quick add |
| `product.html` | Product page (`product.html?id=3`): sizes, stock, add to bag |
| `styles.css` | All styling and animation |
| `script.js` | Loads data, bag drawer, checkout, newsletter |
| `config.js` | Your Supabase URL and publishable key |
| `supabase-setup.sql` | Permissions, views and functions the site calls |
| `customer-setup.sql` | Password hash column and the customer account functions |
| `business-intelligence-setup.sql` | Restock forecast, bought-together and sales trend reports for the owner |

## Connect it to the database (about 10 minutes)

1. **Create a project** at [supabase.com](https://supabase.com) (free plan).
2. **Load the database.** In the dashboard open **SQL Editor** and run these files
   from this repo, in order:
   1. `schema.sql` – creates the tables (it drops them first if they exist)
   2. **either** `seed.sql` – the catalogue plus fake customers and 40 fake orders (good for testing the dashboard),
      **or** `seed-fresh.sql` – the catalogue and stock exactly as the live shop has it, with no orders or customers
   3. `docs/supabase-setup.sql` – adds read access to the catalogue, the
      `product_listing` and `variant_detail` views, and the `create_cart`,
      `add_to_cart`, `set_cart_quantity`, `cart_contents`, `checkout` and `subscribe`
      functions
   4. `docs/owner-setup.sql` – the owner list and the owner dashboard functions
   5. `docs/customer-setup.sql` - customer accounts, saved bags and order history
   6. `docs/business-intelligence-setup.sql` – the owner dashboard's business insights
3. **Copy your keys.** Go to **Project Settings → API Keys** and copy the Project URL and the
   **publishable** key (or the legacy **anon** key). Paste them into `config.js`.
   Never use the secret / `service_role` key in the website.
4. **Run the site.** Open the folder in VS Code and use the Live Server extension
   (right-click `index.html` → *Open with Live Server*), or run `npx serve .` in this folder.

## How it works

```
Browser (script.js)  ──HTTPS──>  Supabase REST API  ──>  PostgreSQL
```

- **Catalogue** – `script.js` reads the `product_listing` and `variant_detail` views and the
  `category` table. Anyone can read these, and nothing else.
- **Bag** – each visitor gets a random cart token (stored in their browser) from
  `create_cart()`. Every bag function needs that token, so visitors can't see each other's
  bags. Quantities are checked against `variant_quantity`.
- **Checkout** – `checkout()` runs as one transaction. It checks and locks stock, creates the
  `order` and its `order_item` rows (price and partner fee copied at the time of sale),
  reduces stock and empties the bag.
- **Accounts** – `customer_signup()` and `customer_login()` check passwords in the database
  (only a bcrypt hash is stored) and return a session token that lasts 7 days.
  `login_session` stores a SHA-256 hash of it.
- **Customer bags and orders** – when a customer is signed in, `customer_cart()` puts their
  `cust_id` on the cart, and `checkout()` copies it to the order. `customer_orders()` returns
  only that customer's orders. Guests can still shop and check out.
- **Business insights** – the owner dashboard calls `restock_forecast()`,
  `frequently_bought_together()` and `monthly_sales_trend()`, which return rows only to the
  owner. `owner.js` turns the results into short written takeaways.
- **Security** – Row Level Security is on for every table. Customers, orders and sessions
  can't be read or written directly from the browser; only the functions above can touch
  them.

## Changes made to the original schema

- `shopping_cart.cart_token` (UUID) – so guest carts can be found without exposing ids.
- `newsletter_subscriber` table – for the signup form.
- `customer.cust_password_hash` - for customer sign in

## Not built yet

- Password reset, email confirmation, editing account details and sign-in rate limiting
- Colour options (the schema has no colour column).
- Real payments – checkout records the order and chosen method but doesn't charge anyone.
- Product photos – `prod_image_url` in the seed data points to placeholder addresses, so the
  site shows coloured placeholders until real image URLs are added.
