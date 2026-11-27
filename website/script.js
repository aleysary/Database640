// The Fitted Joint — interactions
(() => {
  "use strict";

  /* ---------- Product data (edit to add your real products) ---------- */
  const PRODUCTS = [
    { id: "arden",  name: "Arden Wool Overcoat",   color: "Oat",      cat: "Outerwear", tone: "#D6CFC2", isNew: true,  price: "[PRICE]", image: "" },
    { id: "fell",   name: "Fell Cable Knit",       color: "Moss",     cat: "Knitwear",  tone: "#BFC4B4", isNew: true,  price: "[PRICE]", image: "" },
    { id: "loma",   name: "Loma Pleated Trouser",  color: "Charcoal", cat: "Trousers",  tone: "#B9B8B2", isNew: false, price: "[PRICE]", image: "" },
    { id: "hale",   name: "Hale Oxford Shirt",     color: "Chalk",    cat: "Shirts",    tone: "#E3DED4", isNew: false, price: "[PRICE]", image: "" },
    { id: "rook",   name: "Rook Waxed Jacket",     color: "Olive",    cat: "Outerwear", tone: "#A9A893", isNew: true,  price: "[PRICE]", image: "" },
    { id: "wren",   name: "Wren Merino Crew",      color: "Stone",    cat: "Knitwear",  tone: "#D3CBC0", isNew: false, price: "[PRICE]", image: "" },
    { id: "ash",    name: "Ash Wide-Leg Trouser",  color: "Ecru",     cat: "Trousers",  tone: "#DCD4C6", isNew: true,  price: "[PRICE]", image: "" },
    { id: "tor",    name: "Tor Flannel Overshirt", color: "Rust",     cat: "Shirts",    tone: "#CDB6A3", isNew: false, price: "[PRICE]", image: "" }
  ];

  const HANGER_SVG =
    '<svg class="hanger" viewBox="0 0 24 24" fill="none" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6a2 2 0 112 2c-1 0-2 .6-2 1.5V10l9 6.5a1 1 0 01-.6 1.8H3.6a1 1 0 01-.6-1.8L12 10"/></svg>';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  /* ---------- Bag (persists between pages) ---------- */
  const BAG_KEY = "tfj-bag";
  const readBag = () => {
    try { return parseInt(localStorage.getItem(BAG_KEY), 10) || 0; } catch { return 0; }
  };
  const writeBag = (n) => {
    try { localStorage.setItem(BAG_KEY, String(n)); } catch { /* storage unavailable */ }
  };
  let bag = readBag();

  function renderBag(bump) {
    $$(".bag-count").forEach((el) => {
      el.textContent = bag;
      if (bump) {
        el.classList.remove("bump");
        void el.offsetWidth; // restart animation
        el.classList.add("bump");
        setTimeout(() => el.classList.remove("bump"), 300);
      }
    });
  }
  function addToBag(label) {
    bag += 1;
    writeBag(bag);
    renderBag(true);
    toast(label ? `${label} added to bag` : "Added to bag");
  }

  /* ---------- Toast ---------- */
  let toastTimer;
  function toast(msg) {
    let el = $(".toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  /* ---------- Header: shadow on scroll + mobile menu ---------- */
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
      toggle.addEventListener("click", () => {
        const open = nav.classList.toggle("open");
        toggle.setAttribute("aria-expanded", String(open));
      });
      $$(".nav-links a", nav).forEach((a) =>
        a.addEventListener("click", () => {
          nav.classList.remove("open");
          toggle.setAttribute("aria-expanded", "false");
        })
      );
    }
  }

  /* ---------- Reveal on scroll ---------- */
  function initReveal() {
    const els = $$(".reveal");
    if (!("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    );
    els.forEach((el) => io.observe(el));
  }

  /* ---------- Shop grid + filters (home page) ---------- */
  function productCard(p, i) {
    const media = p.image
      ? `<img src="${p.image}" alt="${p.name}" loading="lazy">`
      : HANGER_SVG;
    return `
      <article class="product" style="animation-delay:${i * 60}ms">
        <div class="tile">
          <a class="tile-img" href="product.html?id=${p.id}" style="--tone:${p.tone}" aria-label="${p.name}">${media}</a>
          ${p.isNew ? '<span class="badge">New</span>' : ""}
          <button type="button" class="quick-add" data-name="${p.name}">Quick add +</button>
        </div>
        <div class="product-meta">
          <div>
            <p class="product-name"><a href="product.html?id=${p.id}">${p.name}</a></p>
            <p class="product-color">${p.color}</p>
          </div>
          <p class="product-price">${p.price}</p>
        </div>
      </article>`;
  }

  function initShop() {
    const grid = $("#product-grid");
    if (!grid) return;
    const pills = $$(".pill");

    const render = (filter) => {
      const list = PRODUCTS.filter((p) => filter === "All" || p.cat === filter);
      grid.innerHTML = list.map(productCard).join("");
    };

    pills.forEach((pill) =>
      pill.addEventListener("click", () => {
        pills.forEach((p) => p.setAttribute("aria-pressed", String(p === pill)));
        render(pill.dataset.filter);
      })
    );

    // Category tiles set the filter too
    $$("[data-goto-filter]").forEach((link) =>
      link.addEventListener("click", () => {
        const target = pills.find((p) => p.dataset.filter === link.dataset.gotoFilter);
        if (target) target.click();
      })
    );

    grid.addEventListener("click", (e) => {
      const btn = e.target.closest(".quick-add");
      if (btn) addToBag(btn.dataset.name);
    });

    render("All");
  }

  /* ---------- Newsletter ---------- */
  function initNewsletter() {
    const form = $(".newsletter-form");
    if (!form) return;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = $("input", form);
      const msg = $(".form-msg", form);
      if (!input.checkValidity()) {
        msg.textContent = "Please enter a valid email address.";
        input.focus();
        return;
      }
      // TODO: send input.value to your email provider here.
      msg.textContent = "Thanks, you’re on the list.";
      input.value = "";
    });
  }

  /* ---------- Product page ---------- */
  function initProductPage() {
    const page = $(".pdp");
    if (!page) return;

    // Load product from ?id= in the URL
    const id = new URLSearchParams(location.search).get("id");
    const product = PRODUCTS.find((p) => p.id === id) || PRODUCTS[0];
    $$("[data-product-name]").forEach((el) => (el.textContent = product.name));
    $$("[data-product-cat]").forEach((el) => (el.textContent = product.cat));
    $$("[data-product-price]").forEach((el) => (el.textContent = product.price));
    document.title = `${product.name} — The Fitted Joint`;

    const mainImg = $(".gallery .tile.main .tile-img");
    if (product.image && mainImg) mainImg.innerHTML = `<img src="${product.image}" alt="${product.name}">`;

    // Colour swatches
    const colorName = $("#color-name");
    const swatches = $$(".swatch");
    swatches.forEach((sw) =>
      sw.addEventListener("click", () => {
        swatches.forEach((s) => s.setAttribute("aria-checked", String(s === sw)));
        colorName.textContent = sw.dataset.name;
        if (mainImg && !product.image) mainImg.style.setProperty("--tone", sw.dataset.hex);
      })
    );
    const first = swatches[0];
    if (first && mainImg) mainImg.style.setProperty("--tone", first.dataset.hex);

    // Sizes
    let size = "M";
    const sizes = $$(".size");
    sizes.forEach((b) =>
      b.addEventListener("click", () => {
        sizes.forEach((s) => s.setAttribute("aria-checked", String(s === b)));
        size = b.textContent.trim();
      })
    );

    // Add to bag
    const addBtn = $("#add-to-bag");
    let resetTimer;
    addBtn.addEventListener("click", () => {
      addToBag(`${product.name}, size ${size}`);
      addBtn.textContent = `Added — size ${size}`;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => (addBtn.textContent = "Add to bag"), 1800);
    });

    // Wishlist
    const wish = $(".wish");
    wish.addEventListener("click", () => {
      const on = wish.getAttribute("aria-pressed") !== "true";
      wish.setAttribute("aria-pressed", String(on));
      toast(on ? "Saved to wishlist" : "Removed from wishlist");
    });

    // Accordion
    $$(".acc-item").forEach((item) => {
      const btn = $(".acc-btn", item);
      btn.addEventListener("click", () => {
        const open = !item.classList.contains("open");
        $$(".acc-item").forEach((other) => {
          other.classList.remove("open");
          $(".acc-btn", other).setAttribute("aria-expanded", "false");
        });
        if (open) {
          item.classList.add("open");
          btn.setAttribute("aria-expanded", "true");
        }
      });
    });
  }

  /* ---------- Boot ---------- */
  document.addEventListener("DOMContentLoaded", () => {
    renderBag(false);
    initHeader();
    initReveal();
    initShop();
    initNewsletter();
    initProductPage();
    const year = $("#year");
    if (year) year.textContent = new Date().getFullYear();
  });
})();
