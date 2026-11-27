// The Fitted Joint — owner dashboard
// Signs the owner in with Supabase Auth, then reads everything through the
// owner_dashboard() database function, which refuses anyone not on the owner list.
(() => {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
  const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const int = new Intl.NumberFormat("en-US");
  const money = (n) => usd.format(Number(n) || 0);
  const money0 = (n) => usd0.format(Number(n) || 0);
  const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const monthName = (ym) => {
    const [y, m] = ym.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleString("en-US", { month: "short" });
  };
  const monthLong = (ym) => {
    const [y, m] = ym.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" });
  };

  const cfg = window.TFJ_CONFIG || {};
  const views = { auth: $("#auth-view"), blocked: $("#blocked-view"), dash: $("#dash-view") };
  const show = (name) => Object.entries(views).forEach(([k, el]) => (el.hidden = k !== name));
  const signOutBtn = $("#sign-out");

  if (!cfg.supabaseUrl || !cfg.supabaseKey || !window.supabase) {
    document.addEventListener("DOMContentLoaded", () => {
      $("#blocked-msg").textContent = "The site isn't connected to the database yet. Add the Supabase details to config.js.";
      show("blocked");
    });
    return;
  }
  const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);

  /* ================= Sign in / create account ================= */
  let mode = "signin";
  function setMode(next) {
    mode = next;
    const signup = mode === "signup";
    $("#auth-title").textContent = signup ? "Create the owner account" : "Owner sign in";
    $("#auth-sub").textContent = signup
      ? "Use the store owner's email and choose a password (at least 8 characters). You'll get an email to confirm it."
      : "Sign in with the store owner's email to see sales, orders and stock.";
    $("#auth-submit").textContent = signup ? "Create account" : "Sign in";
    $("#auth-switch").textContent = signup ? "Already have an account? Sign in" : "First time? Create the owner account";
    $("#auth-form [name=password]").autocomplete = signup ? "new-password" : "current-password";
    setMsg("");
  }
  function setMsg(text, ok = false) {
    const m = $(".auth-msg");
    m.textContent = text;
    m.classList.toggle("ok", ok);
  }

  $("#auth-switch").addEventListener("click", () => setMode(mode === "signin" ? "signup" : "signin"));

  $("#auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const email = form.email.value.trim();
    const password = form.password.value;
    if (!form.email.checkValidity() || !email) return setMsg("Enter a valid email address.");
    if (password.length < 8) return setMsg("Password needs at least 8 characters.");
    const btn = $("#auth-submit");
    btn.disabled = true;
    setMsg("");
    try {
      if (mode === "signup") {
        const { data, error } = await db.auth.signUp({
          email, password, options: { emailRedirectTo: location.href.split("#")[0] },
        });
        if (error) throw error;
        if (data.session) return loadDashboard();
        setMode("signin");
        form.email.value = email;
        setMsg("Account created. Check your inbox for the confirmation email, click the link, then sign in here.", true);
      } else {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        form.password.value = "";
        await loadDashboard();
      }
    } catch (err) {
      const msg = String(err.message || err);
      setMsg(/confirm/i.test(msg)
        ? "Your email isn't confirmed yet. Click the link in the confirmation email, then sign in."
        : /invalid login/i.test(msg) ? "Wrong email or password." : msg);
    } finally {
      btn.disabled = false;
    }
  });

  signOutBtn.addEventListener("click", async () => {
    await db.auth.signOut();
    signOutBtn.hidden = true;
    setMode("signin");
    show("auth");
  });

  /* ================= Dashboard ================= */
  let data = null;

  async function loadDashboard(quiet = false) {
    signOutBtn.hidden = false;
    if (!quiet) show("dash");
    views.dash.setAttribute("aria-busy", "true");
    const { data: result, error } = await db.rpc("owner_dashboard");
    views.dash.setAttribute("aria-busy", "false");
    if (error) {
      if (/not the store owner|permission denied|42501/i.test(error.message + error.code)) {
        $("#blocked-msg").textContent = "You're signed in, but this account isn't the store owner, so the dashboard is hidden. Sign out and use the owner's email.";
      } else if (/JWT|session/i.test(error.message)) {
        await db.auth.signOut();
        signOutBtn.hidden = true;
        return show("auth");
      } else {
        $("#blocked-msg").textContent = `Couldn't load the dashboard: ${error.message}`;
      }
      return show("blocked");
    }
    data = result;
    render();
    show("dash");
  }

  $("#refresh").addEventListener("click", () => loadDashboard(true));

  function render() {
    const k = data.kpis;
    $("#dash-updated").textContent = `Updated ${when.format(new Date(data.generated_at))}`;
    $("#to-ship-count").textContent = int.format(k.to_ship);

    const tiles = [
      { label: "Revenue", value: money0(k.revenue), note: `${money0(k.revenue_30d)} in the last 30 days` },
      { label: "Orders", value: int.format(k.orders), note: `${int.format(k.orders_30d)} in the last 30 days` },
      { label: "Average order", value: money(k.avg_order), note: "Across all orders" },
      { label: "Items sold", value: int.format(data.units_sold), note: `${int.format(data.customers)} customers` },
      { label: "To ship", value: int.format(k.to_ship), note: k.to_ship ? "Orders not yet fulfilled" : "All caught up", attention: k.to_ship > 0 },
      { label: "Partner fees owed", value: money(data.partner_fees), note: `${int.format(data.subscribers)} newsletter signups` },
    ];
    $("#kpis").innerHTML = tiles.map((t, i) => `
      <div class="kpi${t.attention ? " attention" : ""}" style="animation-delay:${i * 50}ms">
        <p class="kpi-label">${esc(t.label)}</p>
        <p class="kpi-value">${esc(t.value)}</p>
        <p class="kpi-note">${esc(t.note)}</p>
      </div>`).join("");

    renderMonthly(data.monthly);
    renderCategory(data.by_category);
    renderOrders(data.recent_orders);
    renderLowStock(data.low_stock);
    renderTop(data.top_products);
    renderPartners(data.partners);
  }

  /* ---------- Chart helpers ---------- */
  const NS = "http://www.w3.org/2000/svg";
  // Column with a 4px rounded top, square at the baseline.
  const colPath = (x, y, w, h) => {
    const r = Math.min(4, h, w / 2);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  };
  // Bar with a 4px rounded right end, square at the baseline.
  const barPath = (x, y, w, h) => {
    const r = Math.min(4, w, h / 2);
    return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
  };
  const niceMax = (v) => {
    if (v <= 0) return 1;
    const p = 10 ** Math.floor(Math.log10(v));
    const n = v / p;
    const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
    return step * p;
  };
  const compact = (n) => (n >= 1000 ? `$${+(n / 1000).toFixed(n % 1000 ? 1 : 0)}K` : `$${n}`);

  const tip = $(".chart-tip");
  function bindTips(container) {
    const showTip = (el, x, y) => {
      tip.innerHTML = el.dataset.tip;
      tip.hidden = false;
      tip.style.left = `${x}px`;
      tip.style.top = `${y}px`;
    };
    $$(".hit", container).forEach((el) => {
      el.addEventListener("mousemove", (e) => showTip(el, e.clientX, e.clientY));
      el.addEventListener("mouseleave", () => (tip.hidden = true));
      el.addEventListener("focus", () => {
        const r = el.getBoundingClientRect();
        showTip(el, r.left + r.width / 2, r.top);
      });
      el.addEventListener("blur", () => (tip.hidden = true));
    });
  }

  const table = (head, rows, numCols = []) => `
    <table class="dtable">
      <thead><tr>${head.map((h, i) => `<th${numCols.includes(i) ? ' class="num"' : ""}>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${rows.length ? rows.map((r) => `<tr>${r.map((c, i) => `<td${numCols.includes(i) ? ' class="num"' : ""}>${c}</td>`).join("")}</tr>`).join("")
        : `<tr><td class="empty" colspan="${head.length}">Nothing here yet.</td></tr>`}</tbody>
    </table>`;

  /* ---------- Revenue by month (columns) ---------- */
  function renderMonthly(rows) {
    const box = $("#chart-monthly");
    const W = 560, H = 260, L = 52, R = 12, T = 24, B = 30;
    const pw = W - L - R, ph = H - T - B;
    const max = niceMax(Math.max(0, ...rows.map((r) => +r.revenue)));
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
    const band = rows.length ? pw / rows.length : pw;
    const cw = Math.min(24, band * 0.6);
    const y = (v) => T + ph - (v / max) * ph;
    const maxIdx = rows.reduce((bi, r, i, a) => (+r.revenue > +a[bi].revenue ? i : bi), 0);
    const lastIdx = rows.length - 1;

    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="${NS}" aria-hidden="true"><g class="grid">`;
    ticks.forEach((t) => (svg += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>`));
    svg += `</g><g class="axis">`;
    ticks.forEach((t) => (svg += `<text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${compact(t)}</text>`));
    rows.forEach((r, i) => (svg += `<text x="${L + band * i + band / 2}" y="${H - 8}" text-anchor="middle">${esc(monthName(r.month))}</text>`));
    svg += `</g>`;
    rows.forEach((r, i) => {
      const v = +r.revenue, cx = L + band * i + band / 2, top = y(v), h = T + ph - top;
      const tipHtml = `<strong>${esc(monthLong(r.month))}</strong>${esc(money(v))} · ${esc(int.format(r.orders))} orders`;
      svg += `<g class="bar"><rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${ph}" tabindex="0" data-tip="${esc(tipHtml)}"/>`;
      svg += `<path class="mark" d="${colPath(cx - cw / 2, top, cw, h)}"/></g>`;
      if (i === maxIdx || i === lastIdx) svg += `<text class="val" x="${cx}" y="${top - 8}" text-anchor="middle">${esc(money0(v))}</text>`;
    });
    svg += `</svg>`;
    box.innerHTML = rows.length ? svg : `<p class="kpi-note">No orders yet.</p>`;
    bindTips(box);
    $("#table-monthly").innerHTML = table(["Month", "Orders", "Revenue"],
      rows.map((r) => [esc(monthLong(r.month)), esc(int.format(r.orders)), esc(money(r.revenue))]), [1, 2]);
  }

  /* ---------- Sales by category (horizontal bars) ---------- */
  function renderCategory(rows) {
    const box = $("#chart-category");
    const rowH = 40, bh = 18, L = 96, R = 80, W = 560;
    const H = rows.length * rowH + 8;
    const pw = W - L - R;
    const max = Math.max(1, ...rows.map((r) => +r.revenue));
    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="${NS}" aria-hidden="true">`;
    svg += `<g class="grid"><line x1="${L}" x2="${L}" y1="0" y2="${H - 8}"/></g>`;
    rows.forEach((r, i) => {
      const v = +r.revenue, w = Math.max(2, (v / max) * pw), yy = i * rowH + (rowH - bh) / 2;
      const tipHtml = `<strong>${esc(r.cat_name)}</strong>${esc(money(v))} · ${esc(int.format(r.units))} items`;
      svg += `<text class="lbl" x="${L - 10}" y="${yy + bh / 2 + 4}" text-anchor="end">${esc(r.cat_name)}</text>`;
      svg += `<g class="bar"><rect class="hit" x="0" y="${i * rowH}" width="${W}" height="${rowH}" tabindex="0" data-tip="${esc(tipHtml)}"/>`;
      svg += `<path class="mark" d="${barPath(L, yy, w, bh)}"/></g>`;
      svg += `<text class="val" x="${L + w + 8}" y="${yy + bh / 2 + 4}">${esc(money0(v))}</text>`;
    });
    svg += `</svg>`;
    box.innerHTML = rows.length ? svg : `<p class="kpi-note">No sales yet.</p>`;
    bindTips(box);
    $("#table-category").innerHTML = table(["Category", "Items", "Revenue"],
      rows.map((r) => [esc(r.cat_name), esc(int.format(r.units)), esc(money(r.revenue))]), [1, 2]);
  }

  /* ---------- Tables ---------- */
  const ICON_OK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';
  const ICON_WAIT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

  function renderOrders(rows) {
    $("#orders").innerHTML = table(["Order", "Placed", "Customer", "Items", "Total", "Status", ""],
      rows.map((o) => [
        `#${esc(o.order_id)}<span class="sub">${esc(o.order_method || "")}</span>`,
        esc(when.format(new Date(o.order_date))),
        `${esc(o.customer_name || "Guest")}<span class="sub">${esc(o.order_contact_email)}</span>`,
        esc(int.format(o.items || 0)),
        esc(money(o.order_total_amt)),
        o.order_fulfilled
          ? `<span class="status shipped">${ICON_OK} Shipped</span>`
          : `<span class="status pending">${ICON_WAIT} To ship</span>`,
        `<button type="button" class="row-btn${o.order_fulfilled ? "" : " primary"}" data-order="${esc(o.order_id)}" data-to="${!o.order_fulfilled}">${o.order_fulfilled ? "Undo" : "Mark shipped"}</button>`,
      ]), [3, 4]);
  }

  $("#orders").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-order]");
    if (!btn) return;
    btn.disabled = true;
    const { error } = await db.rpc("owner_set_fulfilled", { p_order_id: Number(btn.dataset.order), p_fulfilled: btn.dataset.to === "true" });
    if (error) { btn.disabled = false; return alertRow(btn, error.message); }
    loadDashboard(true);
  });

  function renderLowStock(rows) {
    $("#low-stock").innerHTML = table(["Product", "Size", "In stock"],
      rows.map((v) => [
        `<a href="product.html?id=${esc(v.prod_id)}">${esc(v.prod_name)}</a>`,
        esc(v.size_label),
        `<form class="stock-edit" data-variant="${esc(v.variant_id)}">
           <label class="sr-only" for="stock-${esc(v.variant_id)}">Stock for ${esc(v.prod_name)} size ${esc(v.size_label)}</label>
           <input id="stock-${esc(v.variant_id)}" type="number" min="0" max="9999" step="1" value="${esc(v.variant_quantity)}" class="${+v.variant_quantity === 0 ? "qty-zero" : ""}">
           <button type="submit" class="row-btn">Save</button>
         </form>`,
      ]), [2]);
  }

  $("#low-stock").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target.closest(".stock-edit");
    const btn = $("button", form);
    const qty = parseInt($("input", form).value, 10);
    if (!Number.isInteger(qty) || qty < 0 || qty > 9999) return alertRow(btn, "Enter 0–9999");
    btn.disabled = true;
    const { error } = await db.rpc("owner_set_stock", { p_variant_id: Number(form.dataset.variant), p_qty: qty });
    if (error) { btn.disabled = false; return alertRow(btn, error.message); }
    btn.textContent = "Saved";
    setTimeout(() => loadDashboard(true), 700);
  });

  function alertRow(btn, msg) {
    const old = btn.textContent;
    btn.textContent = msg.length > 28 ? "Error" : msg;
    btn.title = msg;
    setTimeout(() => { btn.textContent = old; btn.title = ""; }, 2500);
  }

  function renderTop(rows) {
    $("#top-products").innerHTML = table(["Product", "Items", "Revenue"],
      rows.map((p) => [`<a href="product.html?id=${esc(p.prod_id)}">${esc(p.prod_name)}</a>`, esc(int.format(p.units)), esc(money(p.revenue))]), [1, 2]);
  }

  function renderPartners(rows) {
    $("#partners").innerHTML = table(["Partner", "Their sales", "Fee owed"],
      rows.map((a) => [esc(a.aff_name), esc(money(a.sales)), esc(money(a.fee))]), [1, 2]);
  }

  /* ================= Boot ================= */
  document.addEventListener("DOMContentLoaded", async () => {
    setMode("signin");
    const { data: { session } } = await db.auth.getSession();
    if (session) loadDashboard();
    else show("auth");
    db.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") { signOutBtn.hidden = true; show("auth"); }
    });
  });
})();
