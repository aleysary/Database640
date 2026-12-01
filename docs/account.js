// The Fitted Joint — customer account
// Creates accounts, signs customers in and shows their past orders, using the functions in
// customer-setup.sql. The browser only keeps a session token; script.js reads it to keep
// the bag with the account.
(() => {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
  const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const money = (n) => usd.format(Number(n) || 0);
  const day = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" });
  const TONES = ["#D6CFC2", "#BFC4B4", "#B9B8B2", "#E3DED4", "#A9A893", "#D3CBC0", "#DCD4C6", "#CDB6A3"];
  const tone = (id) => TONES[Math.abs(Number(id) - 1) % TONES.length] || TONES[0];
  const HANGER =
    '<svg class="hanger" viewBox="0 0 24 24" fill="none" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6a2 2 0 112 2c-1 0-2 .6-2 1.5V10l9 6.5a1 1 0 01-.6 1.8H3.6a1 1 0 01-.6-1.8L12 10"/></svg>';
  const photo = (url, alt = "") =>
    HANGER + (url ? `<img src="${esc(url)}" alt="${esc(alt)}" loading="lazy" onerror="this.remove()">` : "");

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } },
  };
  // These two keys are shared with script.js.
  const SESSION_KEY = "tfj-session-token";
  const TOKEN_KEY = "tfj-cart-token";

  const cfg = window.TFJ_CONFIG || {};
  const views = { auth: $("#auth-view"), blocked: $("#blocked-view"), account: $("#account-view") };
  const show = (name) => Object.entries(views).forEach(([k, el]) => (el.hidden = k !== name));
  // Tells script.js to refresh the bag and header.
  const announce = () => document.dispatchEvent(new Event("tfj:account"));

  if (!cfg.supabaseUrl || !cfg.supabaseKey || !window.supabase) {
    document.addEventListener("DOMContentLoaded", () => {
      $("#blocked-msg").textContent = "The site isn't connected to the database yet. Add the Supabase details to config.js.";
      show("blocked");
    });
    return;
  }
  // Customer sign-in uses our own session token, so Supabase Auth storage is switched off here.
  const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: "tfj-account" },
  });

  async function run(request) {
    const { data, error } = await request;
    if (error) throw new Error(error.message || "Something went wrong");
    return data;
  }

  /* ================= Sign in / create account ================= */
  let mode = "signin";
  function setMode(next) {
    mode = next;
    const signup = mode === "signup";
    $("#auth-title").textContent = signup ? "Create an account" : "Sign in";
    $("#auth-sub").textContent = signup
      ? "Save your details, keep your bag and follow your orders. Passwords need at least 8 characters."
      : "Sign in to see your orders and keep your bag with your account.";
    $("#signup-fields").hidden = !signup;
    $("#auth-submit").textContent = signup ? "Create account" : "Sign in";
    $("#auth-switch").textContent = signup ? "Already have an account? Sign in" : "New here? Create an account";
    $("#auth-form [name=password]").autocomplete = signup ? "new-password" : "current-password";
    setMsg("");
  }
  function setMsg(text) {
    $(".auth-msg").textContent = text;
  }

  async function signUp(form, email, password) {
    const f = {
      p_email: email, p_password: password,
      p_fname: form.fname.value.trim(), p_lname: form.lname.value.trim(),
      p_phone: form.phone.value.trim(), p_address: form.address.value.trim(),
    };
    return run(db.rpc("customer_signup", f));
  }

  function initForm() {
    $("#auth-switch").addEventListener("click", () => setMode(mode === "signin" ? "signup" : "signin"));

    $("#auth-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const email = form.email.value.trim();
      const password = form.password.value;
      if (mode === "signup") {
        const required = [
          ["fname", "Enter your first name."], ["lname", "Enter your last name."],
          ["phone", "Enter a phone number."], ["address", "Enter a shipping address."],
        ];
        const missing = required.find(([name]) => !form[name].value.trim());
        if (missing) { setMsg(missing[1]); form[missing[0]].focus(); return; }
      }
      if (!form.email.checkValidity() || !email) return setMsg("Enter a valid email address.");
      if (password.length < 8) return setMsg("Password needs at least 8 characters.");
      const btn = $("#auth-submit");
      btn.disabled = true;
      setMsg("");
      try {
        const session = mode === "signup"
          ? await signUp(form, email, password)
          : await run(db.rpc("customer_login", { p_email: email, p_password: password }));
        store.set(SESSION_KEY, session);
        form.reset();
        announce();
        await loadAccount();
      } catch (err) {
        setMsg(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    $("#sign-out").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await run(db.rpc("customer_logout", { p_session: store.get(SESSION_KEY) }));
      } catch (err) {
        console.error(err);
      }
      // The bag stays saved to the account; this browser starts a fresh one.
      forgetSession();
      announce();
      btn.disabled = false;
      setMode("signin");
      show("auth");
    });
  }

  function forgetSession() {
    store.del(SESSION_KEY);
    store.del(TOKEN_KEY);
    $("#details").innerHTML = "";
    $("#my-orders").innerHTML = "";
  }

  /* ================= Account ================= */
  async function loadAccount() {
    const session = store.get(SESSION_KEY);
    if (!session) return show("auth");
    try {
      const profile = await run(db.rpc("customer_profile", { p_session: session }));
      if (!profile) {
        forgetSession();
        setMode("signin");
        setMsg("Your session has ended. Please sign in again.");
        return show("auth");
      }
      renderProfile(profile);
      show("account");
      $("#my-orders").innerHTML = `<p class="orders-msg">Loading your orders…</p>`;
      renderOrders(await run(db.rpc("customer_orders", { p_session: session })));
    } catch (err) {
      console.error(err);
      $("#blocked-msg").textContent = `Couldn't load your account: ${err.message}`;
      show("blocked");
    }
  }

  function renderProfile(p) {
    $("#account-name").textContent = `Hello, ${p.cust_fname}`;
    const rows = [
      ["Name", `${p.cust_fname} ${p.cust_lname}`], ["Email", p.cust_email_address],
      ["Phone", p.cust_phone], ["Shipping address", p.cust_address],
    ];
    $("#details").innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
  }

  function renderOrders(orders) {
    if (!orders.length) {
      $("#my-orders").innerHTML = `
        <div class="panel orders-empty">
          <p class="orders-msg">You haven't placed any orders yet.</p>
          <a class="btn btn-dark owner-small-btn" href="index.html#shop">Start shopping</a>
        </div>`;
      return;
    }
    $("#my-orders").innerHTML = orders.map((o) => `
      <article class="panel order-card">
        <header class="panel-head">
          <div>
            <h2>Order #${esc(o.order_id)}</h2>
            <p>${esc(day.format(new Date(o.order_date)))} · ${esc(o.order_method || "")}</p>
          </div>
          <span class="status ${o.order_fulfilled ? "shipped" : "pending"}">${o.order_fulfilled ? "Shipped" : "Processing"}</span>
        </header>
        ${o.items.map((it) => `
          <div class="bag-item">
            <a class="bag-thumb" href="product.html?id=${esc(it.prod_id)}" style="--tone:${tone(it.prod_id)}" aria-label="${esc(it.prod_name)}">${photo(it.prod_image_url)}</a>
            <div class="bag-info">
              <p class="bag-name">${esc(it.prod_name)}</p>
              <p class="bag-meta">Size ${esc(it.size_label)} · Qty ${esc(it.order_item_quantity)} · ${money(it.order_item_unit_price)} each</p>
            </div>
            <p class="bag-line">${money(it.order_item_unit_price * it.order_item_quantity)}</p>
          </div>`).join("")}
        <footer class="order-foot">
          <p>Ships to ${esc(o.order_shipping_address || "—")}</p>
          <p class="order-total">Total <strong>${money(o.order_total_amt)}</strong></p>
        </footer>
      </article>`).join("");
  }

  /* ================= Boot ================= */
  document.addEventListener("DOMContentLoaded", () => {
    setMode("signin");
    initForm();
    loadAccount();
    // An order placed from the bag on this page should show up straight away.
    document.addEventListener("tfj:order", loadAccount);
    window.addEventListener("storage", (e) => { if (e.key === SESSION_KEY) loadAccount(); }); // another tab
    window.addEventListener("pageshow", (e) => { if (e.persisted) loadAccount(); }); // back button
  });
})();
