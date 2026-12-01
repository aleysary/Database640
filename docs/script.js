// The Fitted Joint — front end
// Loads the catalogue, bag and checkout from Supabase (see config.js).
// With no Supabase details in config.js it runs in demo mode on sample data.
(() => {
  "use strict";

  /* ================= Helpers ================= */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
  const fmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const money = (n) => fmt.format(Number(n) || 0);
  const TONES = ["#D6CFC2", "#BFC4B4", "#B9B8B2", "#E3DED4", "#A9A893", "#D3CBC0", "#DCD4C6", "#CDB6A3"];
  const tone = (id) => TONES[Math.abs(Number(id) - 1) % TONES.length] || TONES[0];
  const HANGER =
    '<svg class="hanger" viewBox="0 0 24 24" fill="none" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6a2 2 0 112 2c-1 0-2 .6-2 1.5V10l9 6.5a1 1 0 01-.6 1.8H3.6a1 1 0 01-.6-1.8L12 10"/></svg>';
  // Photo if the URL loads, otherwise the hanger placeholder shows through.
  const photo = (url, alt = "") =>
    HANGER + (url ? `<img src="${esc(url)}" alt="${esc(alt)}" loading="lazy" onerror="this.remove()">` : "");

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } },
  };

  /* ================= Data layer ================= */
  const cfg = window.TFJ_CONFIG || {};
  const LIVE = Boolean(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);
  const db = LIVE ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey) : null;
  const TOKEN_KEY = "tfj-cart-token";
  const SESSION_KEY = "tfj-session-token"; // set by account.js when a customer signs in

  async function run(request) {
    const { data, error } = await request;
    if (error) throw new Error(error.message || "Something went wrong");
    return data;
  }

  function forgetSession() {
    store.del(SESSION_KEY);
    store.del(TOKEN_KEY);
  }

  // Signed-in customers always shop with the bag saved to their account.
  async function syncCart() {
    try {
      const token = await run(db.rpc("customer_cart", { p_session: store.get(SESSION_KEY), p_token: store.get(TOKEN_KEY) }));
      store.set(TOKEN_KEY, token);
      return token;
    } catch (err) {
      if (/sign in again/i.test(err.message)) forgetSession();
      throw err;
    }
  }
  async function cartToken() {
    let token = store.get(TOKEN_KEY);
    if (!token) {
      if (store.get(SESSION_KEY)) return syncCart();
      token = await run(db.rpc("create_cart"));
      store.set(TOKEN_KEY, token);
    }
    return token;
  }

  // Runs a cart function; if the saved cart no longer exists, starts a new one and retries once.
  async function withCart(call) {
    try {
      return await run(call(await cartToken()));
    } catch (err) {
      if (!/Cart not found/i.test(err.message)) throw err;
      store.del(TOKEN_KEY);
      return run(call(await cartToken()));
    }
  }

  const liveApi = {
    categories: () => run(db.from("category").select("cat_id, cat_name").order("cat_id")),
    products: () => run(db.from("product_listing").select("*").order("prod_id")),
    product: async (id) => (await run(db.from("product_listing").select("*").eq("prod_id", id).limit(1)))[0] || null,
    variants: (id) => run(db.from("variant_detail").select("*").eq("prod_id", id).order("size_id")),
    cart: async () => (store.get(TOKEN_KEY) ? withCart((t) => db.rpc("cart_contents", { p_token: t })) : []),
    add: (variantId, qty = 1) => withCart((t) => db.rpc("add_to_cart", { p_token: t, p_variant_id: variantId, p_qty: qty })),
    setQty: (variantId, qty) => withCart((t) => db.rpc("set_cart_quantity", { p_token: t, p_variant_id: variantId, p_qty: qty })),
    checkout: async (f) => { if (store.get(SESSION_KEY)) await syncCart(); return withCart((t) => db.rpc("checkout", { p_token: t, p_email: f.email, p_address: f.address, p_method: f.method }));},
    profile: async () => (store.get(SESSION_KEY) ? run(db.rpc("customer_profile", { p_session: store.get(SESSION_KEY) })) : null),
    subscribe: (email) => run(db.rpc("subscribe", { p_email: email })),
  };

  /* ---------- Demo mode (no Supabase configured) ---------- */
  const DEMO_CATS = [
    { cat_id: 1, cat_name: "Outerwear" }, { cat_id: 2, cat_name: "Knitwear" },
    { cat_id: 3, cat_name: "Trousers" }, { cat_id: 4, cat_name: "Shirts" },
  ];
  const DEMO_PRODUCTS = [
    [1, "Arden Wool Overcoat", 1, 289, "Long relaxed overcoat in heavyweight brushed wool."],
    [2, "Fell Cable Knit", 2, 159, "Chunky cable-knit crewneck in lambswool."],
    [3, "Loma Pleated Trouser", 3, 139, "Double-pleated wool-blend trouser."],
    [4, "Hale Oxford Shirt", 4, 89, "Button-down shirt in washed oxford cloth."],
    [5, "Rook Waxed Jacket", 1, 229, "Waxed cotton field jacket with corduroy collar."],
    [6, "Wren Merino Crew", 2, 109, "Fine-gauge merino crewneck."],
    [7, "Ash Wide-Leg Trouser", 3, 119, "Wide-leg cotton twill trouser."],
    [8, "Tor Flannel Overshirt", 4, 129, "Heavy flannel overshirt with chest pockets."],
  ];
  const DEMO_VARIANTS = [];
  DEMO_PRODUCTS.forEach(([pid, , cat, price]) => {
    const labels = cat === 3 ? ["W28", "W30", "W32", "W34", "W36"] : ["XS", "S", "M", "L", "XL"];
    labels.forEach((size_label, i) => DEMO_VARIANTS.push({
      variant_id: pid * 10 + i, prod_id: pid, size_id: i + 1, size_label,
      size_type: cat === 3 ? "Waist" : "Alpha", size_system: cat === 3 ? "US" : "International",
      variant_price: price, variant_quantity: (pid * 7 + i * 3) % 13,
    }));
  });
  const demoListing = ([prod_id, prod_name, cat_id, , prod_desc]) => {
    const vs = DEMO_VARIANTS.filter((v) => v.prod_id === prod_id);
    return {
      prod_id, prod_name, prod_desc, prod_image_url: "", cat_id,
      cat_name: DEMO_CATS.find((c) => c.cat_id === cat_id).cat_name, aff_name: null,
      price: Math.min(...vs.map((v) => v.variant_price)),
      stock: vs.reduce((a, v) => a + v.variant_quantity, 0),
    };
  };
  const DEMO_BAG = "tfj-demo-bag";
  const demoBag = () => { try { return JSON.parse(store.get(DEMO_BAG)) || []; } catch { return []; } };
  const demoSave = (bag) => { store.set(DEMO_BAG, JSON.stringify(bag)); return bag.reduce((a, b) => a + b.quantity, 0); };
  const wait = (v) => new Promise((r) => setTimeout(() => r(v), 350)); // feels like a network call

  const demoApi = {
    categories: () => wait(DEMO_CATS),
    products: () => wait(DEMO_PRODUCTS.map(demoListing)),
    product: (id) => wait(DEMO_PRODUCTS.filter((p) => p[0] === id).map(demoListing)[0] || null),
    variants: (id) => wait(DEMO_VARIANTS.filter((v) => v.prod_id === id)),
    cart: async () => demoBag().map(({ variant_id, quantity }) => {
      const v = DEMO_VARIANTS.find((x) => x.variant_id === variant_id);
      const p = DEMO_PRODUCTS.find((x) => x[0] === v.prod_id);
      return { variant_id, prod_id: p[0], prod_name: p[1], prod_image_url: "", size_label: v.size_label,
        unit_price: v.variant_price, quantity, in_stock: v.variant_quantity };
    }),
    async setQty(variantId, qty) {
      const v = DEMO_VARIANTS.find((x) => x.variant_id === variantId);
      if (qty > v.variant_quantity) throw new Error(`Only ${v.variant_quantity} left in stock`);
      const bag = demoBag().filter((b) => b.variant_id !== variantId);
      if (qty > 0) bag.push({ variant_id: variantId, quantity: qty });
      return demoSave(bag);
    },
    async add(variantId, qty = 1) {
      const have = (demoBag().find((b) => b.variant_id === variantId) || {}).quantity || 0;
      return this.setQty(variantId, have + qty);
    },
    checkout: async () => { throw new Error("Demo mode: add your Supabase details to config.js to place real orders."); },
    subscribe: () => wait(true),
    profile: async () => null,
  };

  const api = LIVE ? liveApi : demoApi;
  if (!LIVE) console.info("[The Fitted Joint] Demo mode — add Supabase details to config.js to use the database.");

  /* ================= Toast ================= */
  let toastTimer;
  function toast(msg, isError = false) {
    let el = $(".toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.toggle("error", isError);
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  /* ================= Bag count + drawer ================= */
  function renderBagCount(n, bump) {
    $$(".bag-count").forEach((el) => {
      el.textContent = n;
      if (bump) {
        el.classList.remove("bump");
        void el.offsetWidth;
        el.classList.add("bump");
        setTimeout(() => el.classList.remove("bump"), 300);
      }
    });
  }

  const drawerHTML = `
    <div class="drawer-backdrop" data-close-bag></div>
    <aside class="drawer" id="bag-drawer" role="dialog" aria-modal="true" aria-labelledby="bag-title" aria-hidden="true" inert>
      <div class="drawer-head">
        <h2 id="bag-title">Your bag</h2>
        <button type="button" class="icon-btn" data-close-bag aria-label="Close bag">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
      <div class="drawer-body"><div class="bag-items"></div></div>
      <div class="drawer-foot">
        <div class="bag-subtotal"><span>Subtotal</span><strong class="bag-total">$0.00</strong></div>
        <form class="checkout-form" novalidate>
          <label>Email<input name="email" type="email" required autocomplete="email"></label>
          <label>Shipping address<textarea name="address" rows="2" required autocomplete="street-address"></textarea></label>
          <label>Payment method
            <select name="method"><option>Card</option><option>PayPal</option><option>Apple Pay</option><option>Gift card</option></select>
          </label>
          <p class="account-hint" hidden><a href="account.html">Sign in or create an account</a> to save this order to your history.</p>
          <button type="submit" class="btn btn-dark">Place order</button>
          <p class="form-msg" role="status" aria-live="polite"></p>
        </form>
      </div>
    </aside>`;

  let bagItems = [];
  let lastFocus = null;

  function renderBag() {
    const list = $(".bag-items");
    const foot = $(".drawer-foot");
    if (!list) return;
    if (!bagItems.length) {
      list.innerHTML = `<p class="bag-empty">Your bag is empty.</p>`;
      foot.hidden = true;
      return;
    }
    foot.hidden = false;
    list.innerHTML = bagItems.map((it) => `
      <div class="bag-item">
        <a class="bag-thumb" href="product.html?id=${esc(it.prod_id)}" style="--tone:${tone(it.prod_id)}" aria-label="${esc(it.prod_name)}">${photo(it.prod_image_url)}</a>
        <div class="bag-info">
          <p class="bag-name">${esc(it.prod_name)}</p>
          <p class="bag-meta">Size ${esc(it.size_label)} · ${money(it.unit_price)}</p>
          <div class="qty">
            <button type="button" class="qty-btn" data-variant="${esc(it.variant_id)}" data-qty="${it.quantity - 1}" aria-label="One fewer">−</button>
            <span aria-live="polite">${esc(it.quantity)}</span>
            <button type="button" class="qty-btn" data-variant="${esc(it.variant_id)}" data-qty="${it.quantity + 1}" aria-label="One more" ${it.quantity >= it.in_stock ? "disabled" : ""}>+</button>
            <button type="button" class="remove-btn" data-variant="${esc(it.variant_id)}" data-qty="0">Remove</button>
          </div>
        </div>
        <p class="bag-line">${money(it.unit_price * it.quantity)}</p>
      </div>`).join("");
    $(".bag-total").textContent = money(bagItems.reduce((a, it) => a + it.unit_price * it.quantity, 0));
  }

  async function refreshBag(bump = false) {
    try {
      bagItems = await api.cart();
    } catch (err) {
      console.error(err);
      bagItems = [];
    }
    renderBagCount(bagItems.reduce((a, it) => a + it.quantity, 0), bump);
    renderBag();
  }

  function openBag() {
    const drawer = $("#bag-drawer");
    lastFocus = document.activeElement;
    document.body.classList.add("bag-open");
    drawer.removeAttribute("inert");
    drawer.setAttribute("aria-hidden", "false");
    $(".form-msg", drawer).textContent = "";
    refreshBag();
    setTimeout(() => $("[data-close-bag].icon-btn", drawer).focus(), 50);
  }
  function closeBag() {
    const drawer = $("#bag-drawer");
    document.body.classList.remove("bag-open");
    drawer.setAttribute("inert", "");
    drawer.setAttribute("aria-hidden", "true");
    if (lastFocus) lastFocus.focus();
  }

  function initBag() {
    document.body.insertAdjacentHTML("beforeend", drawerHTML);
    $$("[data-open-bag]").forEach((b) => b.addEventListener("click", openBag));
    $$("[data-close-bag]").forEach((b) => b.addEventListener("click", closeBag));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && document.body.classList.contains("bag-open")) closeBag();
    });

    $(".bag-items").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-variant]");
      if (!btn) return;
      btn.disabled = true;
      try {
        await api.setQty(Number(btn.dataset.variant), Number(btn.dataset.qty));
        await refreshBag(true);
      } catch (err) {
        toast(err.message, true);
        btn.disabled = false;
      }
    });

    const form = $(".checkout-form");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $(".form-msg", form);
      const submit = $("button[type=submit]", form);
      const f = { email: form.email.value.trim(), address: form.address.value.trim(), method: form.method.value };
      if (!form.email.checkValidity() || !f.email) { msg.textContent = "Please enter a valid email address."; form.email.focus(); return; }
      if (!f.address) { msg.textContent = "Please enter a shipping address."; form.address.focus(); return; }
      submit.disabled = true;
      submit.textContent = "Placing order…";
      msg.textContent = "";
      try {
        const orderId = await api.checkout(f);
        form.reset();
        fillCheckout();
        await refreshBag(true);
        document.dispatchEvent(new Event("tfj:order"));
        $(".bag-items").innerHTML = `
          <div class="bag-done">
            <p class="bag-done-title">Thank you — order #${esc(orderId)} is placed.</p>
            <p>A confirmation will go to ${esc(f.email)}.</p>
            ${customer ? '<p><a class="link-underline" href="account.html">View your orders</a></p>' : ""}
          </div>`;
      } catch (err) {
        msg.textContent = err.message;
        if (/sign in again/i.test(err.message)) {
          toast(err.message, true);
          refreshAccount();
        }
      } finally {
        submit.disabled = false;
        submit.textContent = "Place order";
      }
    });
  }

  async function addToBag(variantId, label) {
    try {
      const count = await api.add(variantId, 1);
      renderBagCount(count, true);
      toast(`${label} added to bag`);
      return true;
    } catch (err) {
      toast(err.message, true);
      return false;
    }
  }

  /* ================= Customer account ================= */
  let customer = null; // the signed-in customer, or null for a guest

  function fillCheckout() {
    const form = $(".checkout-form");
    if (!form || !customer) return;
    if (!form.email.value) form.email.value = customer.cust_email_address;
    if (!form.address.value) form.address.value = customer.cust_address;
  }

  function renderAccount() {
    $$(".account-link").forEach((a) => {
      a.classList.toggle("signed-in", Boolean(customer));
      a.setAttribute("aria-label", customer ? `Your account (signed in as ${customer.cust_fname})` : "Sign in or create an account");
    });
    const hint = $(".account-hint");
    if (hint) hint.hidden = !LIVE || Boolean(customer);
    fillCheckout();
  }

  // Checks the saved sign-in, links the bag to the account, then redraws the bag and header.
  async function refreshAccount() {
    try {
      customer = await api.profile();
      if (customer) await syncCart();
      else if (store.get(SESSION_KEY)) forgetSession(); // the session has expired
    } catch (err) {
      console.error(err);
      customer = null;
    }
    renderAccount();
    await refreshBag();
  }

  function initAccount() {
    // Signing in or out clears the checkout form, so one person's details aren't left for the next.
    const changed = () => {
      const form = $(".checkout-form");
      if (form) form.reset();
      refreshAccount();
    };
    document.addEventListener("tfj:account", changed); // sent by account.js
    window.addEventListener("storage", (e) => { if (e.key === SESSION_KEY) changed(); }); // another tab
    window.addEventListener("pageshow", (e) => { if (e.persisted) changed(); }); // back button
    refreshAccount();
  }

  /* ================= Header ================= */
  function initHeader() {
    const header = $(".site-header");
    if (header) {
      const onScroll = () => header.classList.toggle("scrolled", window.scrollY > 8);
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
    }
    const toggle = $(".menu-toggle");
    const nav = $(".nav");
    if (toggle && nav) {
      toggle.addEventListener("click", () => toggle.setAttribute("aria-expanded", String(nav.classList.toggle("open"))));
      $$(".nav-links a", nav).forEach((a) => a.addEventListener("click", () => {
        nav.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      }));
    }
  }

  /* ================= Reveal on scroll ================= */
  let io = null;
  function reveal(els) {
    if (!io) {
      els.forEach((el) => el.classList.add("in"));
      return;
    }
    els.forEach((el) => io.observe(el));
  }
  function initReveal() {
    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver((entries) => entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      }), { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
    }
    reveal($$(".reveal"));
  }

  /* ================= Shop (home page) ================= */
  const variantCache = new Map();
  const getVariants = async (id) => {
    if (!variantCache.has(id)) variantCache.set(id, api.variants(id));
    try { return await variantCache.get(id); } catch (err) { variantCache.delete(id); throw err; }
  };

  const skeletons = (n) => Array.from({ length: n }, () => `
    <article class="product skeleton-card" aria-hidden="true">
      <div class="tile skeleton"></div>
      <div class="product-meta"><div><p class="skeleton skeleton-line"></p><p class="skeleton skeleton-line short"></p></div></div>
    </article>`).join("");

  function productCard(p, i) {
    const soldOut = Number(p.stock) <= 0;
    const lowStock = !soldOut && Number(p.stock) <= 5;
    const badge = soldOut ? '<span class="badge">Sold out</span>' : lowStock ? '<span class="badge">Low stock</span>' : "";
    return `
      <article class="product" style="animation-delay:${i * 60}ms">
        <div class="tile${soldOut ? " sold-out" : ""}">
          <a class="tile-img" href="product.html?id=${esc(p.prod_id)}" style="--tone:${tone(p.prod_id)}" aria-label="${esc(p.prod_name)}">${photo(p.prod_image_url)}</a>
          ${badge}
          <button type="button" class="quick-add" data-prod="${esc(p.prod_id)}" data-name="${esc(p.prod_name)}" ${soldOut ? "disabled" : ""}>${soldOut ? "Sold out" : "Quick add +"}</button>
          <div class="size-pop" hidden></div>
        </div>
        <div class="product-meta">
          <div>
            <p class="product-name"><a href="product.html?id=${esc(p.prod_id)}">${esc(p.prod_name)}</a></p>
            <p class="product-color">${esc(p.cat_name)}</p>
          </div>
          <p class="product-price">${money(p.price)}</p>
        </div>
      </article>`;
  }

  function closeSizePops(except) {
    $$(".size-pop").forEach((pop) => { if (pop !== except) pop.hidden = true; });
  }

  async function openSizePop(btn) {
    const pop = $(".size-pop", btn.parentElement);
    if (!pop.hidden) { pop.hidden = true; return; }
    closeSizePops(pop);
    pop.hidden = false;
    pop.innerHTML = `<p class="pop-title">Loading sizes…</p>`;
    try {
      const vs = await getVariants(Number(btn.dataset.prod));
      pop.innerHTML = `
        <p class="pop-title">Choose a size</p>
        <div class="pop-sizes">${vs.map((v) => `
          <button type="button" class="pop-size" data-variant="${esc(v.variant_id)}" data-size="${esc(v.size_label)}"
            ${v.variant_quantity <= 0 ? 'disabled aria-label="' + esc(v.size_label) + ', sold out"' : ""}>${esc(v.size_label)}</button>`).join("")}
        </div>`;
    } catch (err) {
      pop.innerHTML = `<p class="pop-title">Couldn't load sizes.</p>`;
    }
  }

  async function initShop() {
    const grid = $("#product-grid");
    if (!grid) return;
    const filterBox = $(".filters");
    let products = [];
    let current = "All";

    const render = () => {
      const list = products.filter((p) => current === "All" || p.cat_name === current);
      grid.innerHTML = list.length
        ? list.map(productCard).join("")
        : `<p class="grid-msg">Nothing in ${esc(current)} right now.</p>`;
    };
    const setFilter = (name) => {
      current = name;
      $$(".pill", filterBox).forEach((p) => p.setAttribute("aria-pressed", String(p.dataset.filter === name)));
      render();
    };

    async function load() {
      grid.innerHTML = skeletons(8);
      grid.setAttribute("aria-busy", "true");
      try {
        const [cats, prods] = await Promise.all([api.categories(), api.products()]);
        products = prods;
        filterBox.innerHTML = ["All", ...cats.map((c) => c.cat_name)]
          .map((n) => `<button type="button" class="pill" data-filter="${esc(n)}" aria-pressed="${n === current}">${esc(n)}</button>`)
          .join("");
        render();
      } catch (err) {
        console.error(err);
        grid.innerHTML = `<div class="grid-msg"><p>We couldn't load the products.</p><button type="button" class="btn btn-ghost" data-retry>Try again</button></div>`;
      } finally {
        grid.removeAttribute("aria-busy");
      }
    }

    filterBox.addEventListener("click", (e) => {
      const pill = e.target.closest(".pill");
      if (pill) setFilter(pill.dataset.filter);
    });
    $$("[data-goto-filter]").forEach((link) => link.addEventListener("click", () => {
      if ($(`.pill[data-filter="${CSS.escape(link.dataset.gotoFilter)}"]`, filterBox)) setFilter(link.dataset.gotoFilter);
    }));

    grid.addEventListener("click", async (e) => {
      if (e.target.closest("[data-retry]")) return load();
      const quick = e.target.closest(".quick-add");
      if (quick) return openSizePop(quick);
      const size = e.target.closest(".pop-size");
      if (size) {
        const card = size.closest(".tile");
        const name = $(".quick-add", card).dataset.name;
        size.disabled = true;
        const ok = await addToBag(Number(size.dataset.variant), `${name}, size ${size.dataset.size}`);
        if (ok) $(".size-pop", card).hidden = true; else size.disabled = false;
      }
    });
    document.addEventListener("click", (e) => { if (!e.target.closest(".tile")) closeSizePops(); });

    load();
  }

  /* ================= Newsletter ================= */
  function initNewsletter() {
    const form = $(".newsletter-form");
    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = $("input", form);
      const msg = $(".form-msg", form);
      const btn = $("button", form);
      if (!input.checkValidity() || !input.value.trim()) {
        msg.textContent = "Please enter a valid email address.";
        input.focus();
        return;
      }
      btn.disabled = true;
      try {
        await api.subscribe(input.value.trim());
        msg.textContent = "Thanks, you’re on the list.";
        input.value = "";
      } catch (err) {
        msg.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ================= Product page ================= */
  async function initProductPage() {
    const page = $(".pdp");
    if (!page) return;
    const id = parseInt(new URLSearchParams(location.search).get("id"), 10) || 1;

    let product, variants;
    try {
      [product, variants] = await Promise.all([api.product(id), api.variants(id)]);
    } catch (err) {
      console.error(err);
      page.innerHTML = `<div class="grid-msg"><p>We couldn't load this product.</p><a class="btn btn-ghost" href="index.html#shop">Back to the shop</a></div>`;
      return;
    }
    if (!product) {
      page.innerHTML = `<div class="grid-msg"><p>That product doesn't exist.</p><a class="btn btn-ghost" href="index.html#shop">Back to the shop</a></div>`;
      return;
    }

    document.title = `${product.prod_name} — The Fitted Joint`;
    $$("[data-product-name]").forEach((el) => (el.textContent = product.prod_name));
    $$("[data-product-cat]").forEach((el) => (el.textContent = product.cat_name));
    $$("[data-product-desc]").forEach((el) => (el.textContent = product.prod_desc));
    const partner = $("[data-product-partner]");
    if (partner) {
      partner.hidden = !product.aff_name;
      partner.textContent = product.aff_name ? `Made with ${product.aff_name}` : "";
    }
    const main = $(".gallery .tile.main .tile-img");
    main.style.setProperty("--tone", tone(product.prod_id));
    main.innerHTML = photo(product.prod_image_url, product.prod_name);
    $$(".gallery .tile:not(.main) .tile-img").forEach((el, i) => {
      el.style.setProperty("--tone", tone(product.prod_id + i + 1));
      if (product.prod_image_url) {
        // close-up crops of the product picture, so the gallery reads like detail shots
        el.innerHTML = photo(product.prod_image_url, "");
        el.classList.add("detail", i === 0 ? "detail-top" : "detail-low");
        el.removeAttribute("role");
        el.removeAttribute("aria-label");
      }
    });

    const price = $("[data-product-price]");
    const stockNote = $("[data-stock-note]");
    const sizesBox = $(".sizes");
    const addBtn = $("#add-to-bag");
    let selected = variants.find((v) => v.variant_quantity > 0) || null;

    sizesBox.style.gridTemplateColumns = `repeat(${Math.min(Math.max(variants.length, 1), 6)}, minmax(0, 1fr))`;
    sizesBox.innerHTML = variants.map((v) => `
      <button type="button" class="size" role="radio" data-variant="${esc(v.variant_id)}"
        aria-checked="${selected && v.variant_id === selected.variant_id}"
        ${v.variant_quantity <= 0 ? 'disabled title="Sold out"' : ""}>${esc(v.size_label)}</button>`).join("");
    const v0 = variants[0] || {};
    $("[data-size-type]").textContent = [v0.size_type, v0.size_system].filter(Boolean).join(" · ");

    const showSelected = () => {
      if (!selected) {
        price.textContent = money(product.price);
        stockNote.textContent = "Sold out in every size.";
        addBtn.disabled = true;
        addBtn.textContent = "Sold out";
        return;
      }
      price.textContent = money(selected.variant_price);
      stockNote.textContent = selected.variant_quantity <= 5 ? `Only ${selected.variant_quantity} left in this size.` : "In stock.";
      addBtn.disabled = false;
      addBtn.textContent = "Add to bag";
    };
    showSelected();

    sizesBox.addEventListener("click", (e) => {
      const b = e.target.closest(".size");
      if (!b || b.disabled) return;
      selected = variants.find((v) => v.variant_id === Number(b.dataset.variant));
      $$(".size", sizesBox).forEach((s) => s.setAttribute("aria-checked", String(s === b)));
      showSelected();
    });

    let resetTimer;
    addBtn.addEventListener("click", async () => {
      if (!selected) return;
      addBtn.disabled = true;
      const ok = await addToBag(selected.variant_id, `${product.prod_name}, size ${selected.size_label}`);
      addBtn.disabled = false;
      if (ok) {
        addBtn.textContent = `Added — size ${selected.size_label}`;
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => (addBtn.textContent = "Add to bag"), 1800);
      }
    });

    page.classList.remove("loading");
    reveal($$(".reveal", page));
  }

  function initWishlist() {
    const wish = $(".wish");
    if (!wish) return;
    wish.addEventListener("click", () => {
      const on = wish.getAttribute("aria-pressed") !== "true";
      wish.setAttribute("aria-pressed", String(on));
      toast(on ? "Saved to wishlist" : "Removed from wishlist");
    });
  }

  function initAccordion() {
    $$(".acc-item").forEach((item) => {
      $(".acc-btn", item).addEventListener("click", () => {
        const open = !item.classList.contains("open");
        $$(".acc-item").forEach((o) => { o.classList.remove("open"); $(".acc-btn", o).setAttribute("aria-expanded", "false"); });
        if (open) { item.classList.add("open"); $(".acc-btn", item).setAttribute("aria-expanded", "true"); }
      });
    });
  }

  /* ================= Boot ================= */
  document.addEventListener("DOMContentLoaded", () => {
    initHeader();
    initReveal();
    initBag();
     initAccount();
    initShop();
    initNewsletter();
    initProductPage();
    initWishlist();
    initAccordion();
    const year = $("#year");
    if (year) year.textContent = new Date().getFullYear();
    if (!LIVE) document.body.classList.add("demo-mode");
  });
})();
