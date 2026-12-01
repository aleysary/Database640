// The Fitted Joint — owner dashboard
// Signs the owner in with Supabase Auth, then reads everything through the
// owner_dashboard() database function, which refuses anyone not on the owner list.
// The business insights come from the functions in business-intelligence-setup.sql.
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
    loadInsights();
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

/* ================= Business insights ================= */
  const monthOnly = (ym) => monthLong(ym).split(" ")[0];
  const percent = (n) => `${Math.round(Number(n) * 100)}%`;
  const plural = (n, word) => `${int.format(n)} ${word}${Number(n) === 1 ? "" : "s"}`;
  const notes = (id, items) => ($(id).innerHTML = items.map((t) => `<li>${t}</li>`).join(""));

  let insightRequest = 0;
  async function loadInsights() {
    const request = ++insightRequest;
    const days = Number($("#restock-days").value);
    const cover = Number($("#restock-cover").value);
    const minOrders = Number($("#pair-min").value);
    const [trend, pairs, restock] = await Promise.all([
      db.rpc("monthly_sales_trend"),
      db.rpc("frequently_bought_together", { p_min_orders: minOrders }),
      db.rpc("restock_forecast", { p_days: days, p_cover_days: cover }),
    ]);
    if (request !== insightRequest) return; // a newer choice is already loading

    // Each report fails on its own, so one problem doesn't hide the others.
    const draw = (result, noteId, boxIds, renderFn) => {
      if (!result.error) return renderFn(result.data);
      notes(noteId, [`Couldn't load this report: ${esc(result.error.message)}`]);
      boxIds.forEach((id) => ($(id).innerHTML = ""));
    };
    draw(trend, "#trend-notes", ["#chart-trend", "#table-trend"], renderTrend);
    draw(pairs, "#pair-notes", ["#pairs", "#table-pairs"], (rows) => renderPairs(rows, minOrders));
    draw(restock, "#restock-notes", ["#restock", "#table-restock"], (rows) => renderRestock(rows, days, cover));
  }

  ["#restock-days", "#restock-cover", "#pair-min"].forEach((id) => $(id).addEventListener("change", loadInsights));

  /* ---------- Sales trend (columns + 3-month average) ---------- */
  function trendNotes(rows) {
    if (!rows.length) return ["No orders yet, so there is no trend to show."];
    const out = [];
    const full = rows.filter((r) => !r.month_in_progress);
    const last = full[full.length - 1];
    const now = rows.find((r) => r.month_in_progress);
    if (last) {
      const g = last.growth_percent;
      const change = g === null ? "" : +g === 0 ? ", level with the month before"
        : `, <strong>${+g > 0 ? "up" : "down"} ${esc(Math.abs(g))}%</strong> on the month before`;
      out.push(`${esc(monthLong(last.sales_month))}, the latest full month, brought in <strong>${esc(money0(last.revenue))}</strong>${change}.`);
      const prev = full[full.length - 2];
      if (prev) {
        const diff = last.moving_avg_3mo - prev.moving_avg_3mo;
        const early = full.length <= 4 ? " The earlier figure includes the first month on record, which may be only partly covered." : "";
        out.push(`The 3-month average ${diff > 0 ? "rose" : diff < 0 ? "fell" : "held"} from ${esc(money0(prev.moving_avg_3mo))} to <strong>${esc(money0(last.moving_avg_3mo))}</strong>.${early}`);
      }
      if (full.length > 1) {
        const best = full.reduce((a, r) => (+r.revenue > +a.revenue ? r : a));
        out.push(`Best full month: ${esc(monthLong(best.sales_month))} at ${esc(money0(best.revenue))}.`);
      }
      if (+last.orders) {
        const skew = last.avg_order_value > last.median_order_value * 1.1 ? " A few large orders are pulling the average up."
          : last.avg_order_value < last.median_order_value * 0.9 ? " A few small orders are pulling the average down." : "";
        out.push(`In ${esc(monthOnly(last.sales_month))} the typical (median) order was ${esc(money(last.median_order_value))} and the average ${esc(money(last.avg_order_value))}.${skew}`);
      }
    }
    if (now) out.push(`${esc(monthOnly(now.sales_month))} is still in progress: ${esc(money0(now.revenue))} from ${esc(plural(now.orders, "order"))} so far.`);
    return out;
  }

  function renderTrend(rows) {
    notes("#trend-notes", trendNotes(rows));
    const box = $("#chart-trend");
    const recent = rows.slice(-12);
    const W = 560, H = 260, L = 52, R = 12, T = 24, B = 30;
    const pw = W - L - R, ph = H - T - B;
    const max = niceMax(Math.max(0, ...recent.map((r) => Math.max(+r.revenue, +r.moving_avg_3mo))));
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
    const band = recent.length ? pw / recent.length : pw;
    const cw = Math.min(24, band * 0.6);
    const x = (i) => L + band * i + band / 2;
    const y = (v) => T + ph - (v / max) * ph;

    let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="${NS}" aria-hidden="true"><g class="grid">`;
    ticks.forEach((t) => (svg += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>`));
    svg += `</g><g class="axis">`;
    ticks.forEach((t) => (svg += `<text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${compact(t)}</text>`));
    recent.forEach((r, i) => (svg += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(monthName(r.sales_month.slice(0, 7)))}</text>`));
    svg += `</g>`;
    recent.forEach((r, i) => {
      const top = y(+r.revenue), h = T + ph - top;
      const tipHtml = `<strong>${esc(monthLong(r.sales_month))}${r.month_in_progress ? " (so far)" : ""}</strong>${esc(money(r.revenue))} · ${esc(plural(r.orders, "order"))}<br>3-month average ${esc(money(r.moving_avg_3mo))}`;
      svg += `<g class="bar${r.month_in_progress ? " partial" : ""}"><rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${ph}" tabindex="0" data-tip="${esc(tipHtml)}"/>`;
      svg += `<path class="mark" d="${colPath(x(i) - cw / 2, top, cw, h)}"/></g>`;
    });
    svg += `<polyline class="avg-line" points="${recent.map((r, i) => `${x(i)},${y(+r.moving_avg_3mo)}`).join(" ")}"/>`;
    recent.forEach((r, i) => (svg += `<circle class="avg-dot" cx="${x(i)}" cy="${y(+r.moving_avg_3mo)}" r="3.5"/>`));
    svg += `</svg>`;
    box.innerHTML = recent.length ? svg : `<p class="kpi-note">No orders yet.</p>`;
    bindTips(box);

    const dash = "—";
    $("#table-trend").innerHTML = table(["Month", "Orders", "Revenue", "Average", "Median", "Growth", "3-mo avg"],
      rows.map((r) => [
        `${esc(monthLong(r.sales_month))}${r.month_in_progress ? '<span class="sub">In progress</span>' : ""}`,
        esc(int.format(r.orders)),
        esc(money(r.revenue)),
        r.avg_order_value === null ? dash : esc(money(r.avg_order_value)),
        r.median_order_value === null ? dash : esc(money(r.median_order_value)),
        r.growth_percent === null ? dash : `${+r.growth_percent > 0 ? "+" : ""}${esc(r.growth_percent)}%${r.month_in_progress ? '<span class="sub">so far</span>' : ""}`,
        esc(money(r.moving_avg_3mo)),
      ]), [1, 2, 3, 4, 5, 6]);
  }

  /* ---------- Frequently bought together ---------- */
  function renderPairs(rows, minOrders) {
    // The database lists each pair in both directions; show it once, stronger direction first.
    const seen = new Map();
    rows.forEach((r) => {
      const key = JSON.stringify([r.product_a, r.product_b].sort());
      const found = seen.get(key);
      if (!found) seen.set(key, { ...r, reverse: null });
      else if (+r.confidence > +found.confidence) seen.set(key, { ...r, reverse: found.confidence });
      else found.reverse = r.confidence;
    });
    const pairs = [...seen.values()];
    const linked = pairs.filter((p) => +p.lift > 1);

    const out = [];
    if (!pairs.length) {
      out.push(`No two products appear together in ${esc(plural(minOrders, "order"))} or more yet.`);
    } else if (!linked.length) {
      out.push("No pair is bought together more often than chance would suggest.");
    } else {
      const top = linked[0];
      out.push(`Strongest link: <strong>${esc(top.product_a)}</strong> and <strong>${esc(top.product_b)}</strong>, together in ${esc(plural(top.orders_together, "order"))}, <strong>${esc(top.lift)}×</strong> as often as chance would suggest.`);
      out.push(`${esc(percent(top.confidence))} of orders with ${esc(top.product_a)} also include ${esc(top.product_b)}. Try showing them together or offering them as a set.`);
      out.push(`${esc(plural(linked.length, "pair"))} ${linked.length === 1 ? "sells" : "sell"} together more often than chance.`);
    }
    if (pairs.length && Math.max(...pairs.map((p) => +p.orders_together)) < 5) {
      out.push("Every pair rests on fewer than 5 orders, so treat these as ideas to test, not proven habits.");
    }
    notes("#pair-notes", out);

    $("#pairs").innerHTML = table(["When they buy", "They also buy", "Orders", "How often", "Lift"],
      pairs.slice(0, 8).map((p) => [
        esc(p.product_a),
        esc(p.product_b),
        esc(int.format(p.orders_together)),
        `${esc(percent(p.confidence))}${p.reverse === null ? "" : `<span class="sub">reverse ${esc(percent(p.reverse))}</span>`}`,
        `${esc(p.lift)}×`,
      ]), [2, 3, 4]);
    $("#table-pairs").innerHTML = table(["Product A", "Product B", "Orders", "Support", "Confidence", "Lift"],
      rows.map((r) => [
        esc(r.product_a), esc(r.product_b), esc(int.format(r.orders_together)),
        `${(r.support * 100).toFixed(1)}%`, `${(r.confidence * 100).toFixed(1)}%`, esc(r.lift),
      ]), [2, 3, 4, 5]);
  }

  /* ---------- Restock forecast ---------- */
  function renderRestock(rows, days, cover) {
    // Rows arrive most urgent first.
    const need = rows.filter((r) => r.suggested_reorder > 0);
    const units = need.reduce((a, r) => a + r.suggested_reorder, 0);
    const out = need.filter((r) => r.in_stock <= 0);
    const unseen = rows.filter((r) => r.in_stock <= 0 && +r.units_sold === 0);
    const name = (r) => `${r.prod_name} (size ${r.size_label})`;

    const text = [];
    if (rows.every((r) => +r.units_sold === 0)) {
      text.push(`Nothing sold in the last ${esc(days)} days, so there is nothing to forecast from.`);
    } else if (!need.length) {
      text.push(`No size is expected to run short in the next ${esc(cover)} days.`);
    } else {
      text.push(`<strong>${esc(plural(need.length, "size"))}</strong> won't last ${esc(cover)} days at the current rate. Reordering <strong>${esc(plural(units, "unit"))}</strong> would cover it.`);
      if (out.length === need.length) text.push("All of these are already sold out.");
      else if (out.length) text.push(`${esc(int.format(out.length))} of these ${out.length === 1 ? "is" : "are"} already sold out: reorder first.`);
      const next = need.find((r) => r.in_stock > 0);
      if (next) text.push(`Next to run out: ${esc(name(next))}, about ${esc(Math.round(next.days_of_stock))} days left.`);
    }
    if (unseen.length) {
      const listed = unseen.slice(0, 4).map(name).join(", ");
      text.push(`${esc(plural(unseen.length, "sold-out size"))} had no sales in the last ${esc(days)} days, so no reorder is suggested. Check by hand: ${esc(listed)}${unseen.length > 4 ? " and more" : ""}.`);
    }
    notes("#restock-notes", text);

    const restockTable = (list) => table(["Product", "Size", "In stock", `Sold, ${days} days`, "Days left", "Reorder"],
      list.map((r) => [
        esc(r.prod_name),
        esc(r.size_label),
        r.in_stock <= 0 ? '<span class="qty-zero">0</span>' : esc(int.format(r.in_stock)),
        esc(int.format(r.units_sold)),
        r.days_of_stock === null ? '<span class="sub">No sales</span>'
          : r.in_stock <= 0 ? `<span class="status pending">${ICON_WAIT} Out now</span>` : esc(int.format(Math.round(r.days_of_stock))),
        r.suggested_reorder > 0 ? `<strong>${esc(int.format(r.suggested_reorder))}</strong>` : "0",
      ]), [2, 3, 4, 5]);
    $("#restock").innerHTML = need.length ? restockTable(need) : "";
    $("#table-restock").innerHTML = restockTable(rows);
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
