/* Nesswa store engine: header, footer, products, cart, login, checkout.
   You normally never need to edit this file. Shop details live in settings.js.
   When settings.js has supabaseUrl + supabaseKey, products, prices, stock, shipping, coupons and
   the announcement bar come from the dashboard database (nesswaelitestore.com/admin) and orders
   are saved there. Without them, products.js and settings.js are used as before. */
(function () {
  const S = window.NESSWA_SETTINGS, P = window.NESSWA_PRODUCTS, CATS = window.NESSWA_CATEGORIES;
  const $ = (q, el = document) => el.querySelector(q);
  const $$ = (q, el = document) => [...el.querySelectorAll(q)];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rs = n => "₹" + Number(n).toLocaleString("en-IN");
  const store = {
    get(k, d) { try { const v = localStorage.getItem("nesswa_" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("nesswa_" + k, JSON.stringify(v)); } catch (e) {} }
  };
  const page = document.body.dataset.page || "";
  const byId = id => P.find(p => p.id === id);

  /* ---------- live data from the dashboard database (Supabase) ---------- */
  const DB = S.supabaseUrl && S.supabaseKey ? { url: S.supabaseUrl.trim().replace(/\/+$/, ""), key: S.supabaseKey.trim() } : null;
  function dbFetch(path, opts = {}) {
    // Legacy "anon" keys are JWTs (eyJ...) and go in both headers; new publishable keys only in apikey.
    const auth = /^eyJ/.test(DB.key) ? { Authorization: "Bearer " + DB.key } : {};
    return fetch(DB.url + "/rest/v1/" + path, { ...opts, headers: { apikey: DB.key, ...auth, "Content-Type": "application/json", ...(opts.headers || {}) } })
      .then(async r => { const body = await r.json().catch(() => null); if (!r.ok) throw new Error((body && (body.message || body.error)) || "HTTP " + r.status); return body; });
  }
  const rpc = (fn, args) => dbFetch("rpc/" + fn, { method: "POST", body: JSON.stringify(args) });
  const num = v => (v === "" || v === null || v === undefined ? null : Number(v));
  // Photos that came with the site are stored as /assets/...; keep them relative so pages work anywhere.
  const assetUrl = u => String(u || "").replace(/^\/(?=assets\/)/, "");
  const isSize = k => /^sizes?$/i.test(k);
  // A dashboard product row in the shape the pages below use.
  function fromRow(r) {
    const d = r.data || {};
    const cats = (d.categories && d.categories.length ? d.categories : [r.category]).filter(Boolean);
    const img0 = assetUrl(d.images && d.images[0] && d.images[0].url);
    let vars;
    if (d.productType === "single") {
      vars = [{ size: d.packSize || "Pack", price: Number(d.price) || 0, mrp: Number(d.oldPrice) || 0, image: img0, options: {}, left: parseInt(d.stock, 10) || 0 }];
    } else {
      vars = (d.variants || []).filter(v => v.show !== false).map(v => {
        const o = v.options || {};
        const price = num(v.sellingPrice) !== null && isFinite(v.sellingPrice) ? Number(v.sellingPrice) : Number(v.price) || 0;
        const mrp = Number(v.price) || 0;
        const label = Object.keys(o).sort((a, b) => isSize(a) - isSize(b) || a.localeCompare(b)).map(k => o[k]).join(" · ");
        return { size: label || "Pack", price, mrp: mrp > price ? mrp : 0, image: assetUrl(v.image && v.image.url) || img0, options: o, left: parseInt(v.stock, 10) || 0 };
      });
    }
    vars = vars.filter(v => v.price > 0);
    return { id: r.id, name: d.name || r.id, cat: cats[0] || "Other", cats, tint: d.tint || "", tag: (d.tags || [])[0] || (r.best_seller ? "Top Selling" : ""),
      best: !!r.best_seller, short: d.shortDescription || "", desc: d.fullDescription || d.shortDescription || "", variants: vars, stock: vars.some(v => v.left > 0) };
  }
  const inStock = v => v.left === undefined || v.left > 0;
  // Before the database is set up, coupons come from settings.js as { CODE: percent }.
  S.couponList = Object.entries(S.coupons || {}).map(([code, percent]) => ({ code, kind: "percent", percent, active: true, min_order: 0 }));
  P.forEach(p => { p.cats = [p.cat]; });
  function applySettings(v, coupons) {
    if ("freeDeliveryMin" in v) S.freeShippingAbove = num(v.freeDeliveryMin);
    if ("deliveryFee" in v) S.shippingFee = Number(v.deliveryFee) || 0;
    const pay = v.payments || {};
    if (pay.cod === false || pay.cod === true) S.codEnabled = pay.cod;
    if ("codFee" in pay) S.codFee = Number(pay.codFee) || 0;
    S.codMax = num(pay.codMax);
    if (pay.online === false) S.razorpayKeyId = "";
    S.delivery = v.delivery || null;
    ["phone", "email", "address", "hours"].forEach(k => { if (v[k]) S[k] = v[k]; });
    const b = v.banners || {};
    const msgs = [b.strip1, b.strip2, b.strip3].filter(x => x && String(x).trim());
    if (msgs.length) S.announcement = msgs.map(esc).join(" &nbsp;|&nbsp; ");
    else if (v.banners) S.announcement = S.freeShippingAbove !== null ? esc(`Free shipping on orders above ${rs(S.freeShippingAbove)}`) : "Fresh masalas delivered across India";
    S.couponList = coupons || [];
    // Categories: the dashboard's order first, then any other category a product uses. The colour
    // and one-line description still come from products.js when the name matches.
    const meta = Object.fromEntries(CATS.map(c => [c.name.toLowerCase(), c]));
    const palette = ["#C9262B", "#F4B63C", "#2F7D4A", "#7A4A2A", "#E86A9A", "#2B2660", "#0E8C8C"];
    const names = [...(v.categoryList || []).map(c => c.name), ...P.map(p => p.cat)];
    const list = [...new Set(names)].filter(n => P.some(p => p.cats.includes(n)))
      .map((n, i) => ({ name: n, desc: (meta[n.toLowerCase()] || {}).desc || "", color: (meta[n.toLowerCase()] || {}).color || palette[i % palette.length] }));
    CATS.splice(0, CATS.length, ...list);
    Object.keys(CATCOL).forEach(k => delete CATCOL[k]); CATS.forEach(c => { CATCOL[c.name] = c.color; });
  }
  async function loadLive() {
    if (!DB) return;
    try {
      const timeout = new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 8000));
      const [rows, set, coupons] = await Promise.race([Promise.all([
        dbFetch("products?select=*&active=eq.true&order=created_at.asc"),
        dbFetch("settings?select=value&key=eq.store"),
        dbFetch("coupons?select=*&active=eq.true")
      ]), timeout]);
      P.splice(0, P.length, ...rows.map(fromRow).filter(p => p.variants.length));
      applySettings((set[0] || {}).value || {}, coupons);
      S.live = true;
    } catch (e) {
      // The catalogue in products.js still shows, but orders are not taken with possibly old prices.
      S.liveDown = true;
      console.warn("[nesswa] could not load the shop data", e);
    }
  }

  /* ---------- icons & drawn product art (used when a photo is missing) ---------- */
  const ICON = {
    leaf: '<path d="M5 19c8 0 14-6 14-14C11 5 5 11 5 19zM5 19l8-8"/>', fire: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-6 1 2 3 2 3-5z"/>',
    truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>', shield: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    seed: '<path d="M12 21V11M12 11c0-4 3-6 7-6 0 4-3 6-7 6zM12 14c0-3-2-5-6-5 0 3 2 5 6 5z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
    cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M5 19l3-3M16 8l3-3"/>', undo: '<path d="M4 9h11a5 5 0 0 1 0 10H8"/><path d="M8 5L4 9l4 4"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', hands: '<path d="M3 13l5-5 4 4 4-4 5 5M7 17h10"/>',
    flask: '<path d="M9 3h6M10 3v6L5 19a1 1 0 0 0 1 2h12a1 1 0 0 0 1-2l-5-10V3"/>', bag: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    check: '<path d="M5 12l5 5 9-10"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>', pin: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'
  };
  const svgI = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
  const ic = k => `<div class="ic">${svgI(k)}</div>`;
  const CATCOL = Object.fromEntries(CATS.map(c => [c.name, c.color]));  // refilled by applySettings()
  function pouch(c, name, w = 200) {
    return `<svg viewBox="0 0 200 240" width="${w}" role="img" aria-label="${esc(name)}"><ellipse cx="100" cy="228" rx="78" ry="9" fill="#000" opacity=".12"/><path d="M28 30h144l8 192H20z" fill="#FFF8EC"/><path d="M28 30h144v18H28z" fill="${c}"/><path d="M34 22h132v14H34z" fill="#1D1A47"/><path d="M150 30l8 192h22l-8-192z" fill="#000" opacity=".06"/><rect x="40" y="70" width="120" height="96" rx="8" fill="${c}"/><text x="100" y="98" text-anchor="middle" font-family="Playfair Display,serif" font-weight="700" font-size="17" fill="#FFF8EC" letter-spacing="2">NESSWA</text><text x="100" y="126" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="600" font-size="${name.length > 16 ? 9 : name.length > 12 ? 11 : 13}" fill="#FFF8EC">${esc(name)}</text><circle cx="100" cy="148" r="9" fill="#E8A317"/><text x="100" y="196" text-anchor="middle" font-family="Poppins" font-size="10" fill="#5C4A3D">FRESH · 100% PURE</text></svg>`;
  }
  // a photo, falling back to the drawn pouch if the photo can't load
  window.__nwFallback = img => { const p = byId(img.dataset.pid); img.outerHTML = pouch(CATCOL[p?.cat] || "#2B2660", p ? p.name : ""); };
  const art = (p, v, w) => {
    const src = (v || p.variants[0]).image;
    return src ? `<img src="${esc(src)}" alt="${esc(p.name)}" loading="lazy" data-pid="${p.id}" onerror="__nwFallback(this)">` : pouch(CATCOL[p.cat] || "#2B2660", p.name, w);
  };
  const minPrice = p => Math.min(...p.variants.map(v => v.price));
  const freeText = () => (S.freeShippingAbove === null || S.freeShippingAbove === undefined ? "" : `Free shipping over ${rs(S.freeShippingAbove)}`);

  /* ---------- prices: the same rules the database uses when the order is placed ---------- */
  const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  function couponCheck(code, lines, sub) {
    const c = S.couponList.find(x => String(x.code).toUpperCase() === code);
    const t = todayIST();
    const auto = c && c.auto_schedule !== false;   // manual coupons ignore their dates
    if (!c || c.active === false || (auto && c.starts_at && t < c.starts_at)) return { msg: "That code isn't valid." };
    if (auto && c.ends_at && t > c.ends_at) return { msg: "That code has expired." };   // the per-customer limit is checked when the order is placed
    if (c.min_order > 0 && sub < c.min_order) return { msg: `This code needs a minimum order of ${rs(c.min_order)}.` };
    let eligible = sub;
    if (c.applies_to) {
      const inC = l => (l.p.cats || [l.p.cat]).some(n => String(n).toLowerCase() === c.applies_to.toLowerCase());
      if (!lines.some(inC)) return { msg: `This code only applies to ${c.applies_to}.` };
      eligible = lines.filter(inC).reduce((a, l) => a + l.total, 0);
    }
    const disc = c.kind === "amount" ? Math.min(c.amount, eligible) : Math.round(eligible * c.percent / 100);
    return { ok: true, disc, label: c.kind === "amount" ? `${rs(c.amount)} off` : `${c.percent}% off` };
  }
  // Shipping for a state, from the per-state table set at /admin/delivery (or the flat fee).
  function shipRule(state) {
    const st = S.delivery && S.delivery.states;
    if (st && st.length) {
      const k = String(state || "Tamil Nadu").toLowerCase();
      const r = st.find(x => String(x.name).toLowerCase() === k) || st.find(x => x.name === "All other states") || {};
      return { fee: num(r.fee) || 0, freeAbove: num(r.freeAbove) };
    }
    return { fee: Number(S.shippingFee) || 0, freeAbove: num(S.freeShippingAbove) };
  }
  const delivers = state => !S.delivery || (S.delivery.homeDelivery !== false && (S.delivery.outsideHomeState !== false || String(state).toLowerCase() === "tamil nadu"));

  /* ---------- cart ---------- */
  const cart = {
    items() { return store.get("cart", []).filter(i => byId(i.id) && byId(i.id).variants[i.v]); },
    save(list) { store.set("cart", list); updateCount(); },
    add(id, v = 0, q = 1) { const l = this.items(); const f = l.find(i => i.id === id && i.v === v); f ? f.q += q : l.push({ id, v, q }); this.save(l); },
    setQty(id, v, q) { let l = this.items(); const f = l.find(i => i.id === id && i.v === v); if (f) f.q = q; l = l.filter(i => i.q > 0); this.save(l); },
    clear() { this.save([]); store.set("coupon", ""); },
    count() { return this.items().reduce((a, i) => a + i.q, 0); },
    lines() { return this.items().map(i => { const p = byId(i.id), v = p.variants[i.v]; return { ...i, p, vr: v, total: v.price * i.q }; }); },
    totals(payMethod, state) {
      const L = this.lines();
      const sub = L.reduce((a, l) => a + l.total, 0);
      const code = store.get("coupon", ""); const cc = code ? couponCheck(code, L, sub) : null;
      const disc = cc && cc.ok ? cc.disc : 0;
      const r = shipRule(state || ((auth.user() || {}).address || {}).state);
      const ship = sub === 0 || (r.freeAbove !== null && sub - disc >= r.freeAbove) ? 0 : r.fee;
      const cod = payMethod === "cod" ? (S.codFee || 0) : 0;
      return { sub, disc, code: cc && cc.ok ? code : "", couponLabel: cc && cc.ok ? cc.label : "", couponProblem: cc && !cc.ok ? cc.msg : "", ship, cod, freeAbove: r.freeAbove, total: sub - disc + ship + cod };
    }
  };
  function updateCount() { $$(".cnt").forEach(e => e.textContent = cart.count()); }

  /* ---------- customer login (kept in this browser) ---------- */
  async function hash(t) {
    try { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("nesswa:" + t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); }
    catch (e) { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) | 0; return "x" + h; }
  }
  const auth = {
    user() { const e = store.get("session", ""); return e ? store.get("users", {})[e] || null : null; },
    async register(d) {
      const users = store.get("users", {}); const k = d.email.trim().toLowerCase();
      if (users[k]) throw new Error("An account with this email already exists. Please log in.");
      users[k] = { name: d.name.trim(), email: k, phone: d.phone.trim(), pass: await hash(d.password), address: {} };
      store.set("users", users); store.set("session", k); return users[k];
    },
    async login(email, password) {
      const users = store.get("users", {}); const k = email.trim().toLowerCase(); const u = users[k];
      if (!u || u.pass !== await hash(password)) throw new Error("Email or password is incorrect.");
      store.set("session", k); return u;
    },
    update(patch) { const users = store.get("users", {}); const u = this.user(); if (!u) return; Object.assign(users[u.email], patch); store.set("users", users); },
    logout() { store.set("session", ""); }
  };

  /* ---------- shared header & footer ---------- */
  const NAV = [["index.html", "Home", "home"], ["shop.html", "Shop", "shop"], ["shop.html?cat=Masalas", "Masalas", "c-Masalas"], ["shop.html?cat=Powders", "Powders", "c-Powders"], ["about.html", "About", "about"], ["contact.html", "Contact", "contact"]];
  const curCat = new URLSearchParams(location.search).get("cat");
  const isOn = k => k === page && !(page === "shop" && curCat) || (page === "shop" && k === "c-" + curCat);
  function chrome() {
    const u = auth.user();
    const head = document.createElement("div");
    head.innerHTML = `<a class="sr" href="#main">Skip to content</a>
<div class="bar">${S.announcement}</div>
<header><div class="in">
  <a href="index.html" class="logo" aria-label="${esc(S.storeName)} home"><img src="assets/img/brand/nesswa-logo.png" alt="${esc(S.storeName)} Premium Product" width="76" height="54"></a>
  <nav aria-label="Main">${NAV.map(([h, t, k]) => `<a href="${h}" class="${isOn(k) ? "on" : ""}">${t}</a>`).join("")}</nav>
  <div class="acts"><a class="btn sm lite" href="account.html">${u ? "Hi, " + esc(u.name.split(" ")[0]) : "Login"}</a><a class="btn sm cartbtn" href="cart.html" aria-label="Cart">Cart <span class="cnt">0</span></a>
  <button class="burger" aria-label="Open menu"><svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button></div>
</div></header>
<div class="drawer" aria-hidden="true"><div class="bg"></div><div class="pn"><button class="x" aria-label="Close menu">×</button>${NAV.map(([h, t]) => `<a href="${h}">${t}</a>`).join("")}<a href="account.html">${u ? "My Account" : "Login / Register"}</a><a href="cart.html">Cart (<span class="cnt">0</span>)</a></div></div>`;
    document.body.prepend(...head.childNodes);
    const foot = document.createElement("footer");
    const shopCats = CATS.map(c => `<li><a href="shop.html?cat=${encodeURIComponent(c.name)}">${esc(c.name)}</a></li>`).join("");
    foot.innerHTML = `<div class="fsky" aria-hidden="true"></div><div class="band dark fbody" style="padding-bottom:40px"><div class="in top">
    <div><a href="index.html" class="logo ft" aria-label="${esc(S.storeName)} home"><img src="assets/img/brand/nesswa-logo.png" alt="${esc(S.storeName)}" width="118" height="84"></a><p style="font-size:14px;max-width:24em">Authentic South Indian masalas, powders, pickles and more. Made from handpicked spices, with real aroma and bold, home-style flavour.</p>
    <p style="font-size:14px;color:var(--tur)"><a href="${esc(S.instagram)}" target="_blank" rel="noopener">Instagram</a> · <a href="${esc(S.facebook)}" target="_blank" rel="noopener">Facebook</a> · <a href="${esc(S.youtube)}" target="_blank" rel="noopener">YouTube</a> · <a href="https://wa.me/${esc(S.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a></p></div>
    <div><h5>Shop</h5><ul>${shopCats}</ul></div>
    <div><h5>Help</h5><ul><li><a href="account.html">My Orders</a></li><li><a href="policies.html#shipping">Shipping Policy</a></li><li><a href="policies.html#returns">Returns &amp; Refunds</a></li><li><a href="index.html#faq">FAQs</a></li></ul></div>
    <div><h5>Get in touch</h5><ul><li><a href="tel:${esc(S.phone.replace(/\s/g, ""))}">${esc(S.phone)}</a></li><li><a href="mailto:${esc(S.email)}">${esc(S.email)}</a></li><li>${esc(S.address)}</li></ul></div>
  </div></div>
  <div class="bot band" style="padding-block:16px"><div class="in"><span>© ${new Date().getFullYear()} ${esc(S.storeName)}. All rights reserved.</span><span><a href="policies.html#privacy">Privacy</a> · <a href="policies.html#terms">Terms</a> · 🔒 UPI · Cards · Netbanking · COD</span></div></div>`;
    document.body.append(foot);
    const fs = $(".fsky", foot); let el = $("main"), bg = "";
    while (el && el.lastElementChild) { el = el.lastElementChild; const c = getComputedStyle(el).backgroundColor; if (c && c !== "rgba(0, 0, 0, 0)") { bg = c; break; } }
    fs.style.backgroundColor = bg || getComputedStyle(document.body).backgroundColor;
    const wa = document.createElement("a");
    wa.className = "wa-float"; wa.href = `https://wa.me/${S.whatsapp}`; wa.target = "_blank"; wa.rel = "noopener"; wa.setAttribute("aria-label", "Chat on WhatsApp");
    wa.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.8 0-1.4.7-2 1-2.3.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.7 1.2 1.6 1.9 1.1 1 2 1.3 2.3 1.4.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg>';
    if (!["checkout"].includes(page)) document.body.append(wa);
    const dr = $(".drawer");
    const open = o => { dr.classList.toggle("on", o); dr.setAttribute("aria-hidden", !o); };
    $(".burger").onclick = () => open(true); $(".drawer .x").onclick = () => open(false); $(".drawer .bg").onclick = () => open(false);
    const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.append(t);
    updateCount();
  }
  let tt;
  function toast(html) { const t = $(".toast"); t.innerHTML = html; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 3200); }

  /* ---------- product card ---------- */
  function card(p) {
    const v = p.variants[0];
    const sizes = p.variants.length > 1 ? p.variants.map(x => x.size).join(" · ") : v.size;
    const from = p.variants.length > 1 ? "From " : "";
    const act = !p.stock ? `<span class="soldout">Sold out</span>`
      : p.variants.length > 1 || !inStock(v) ? `<a class="more" href="product.html?id=${p.id}" aria-label="Choose size for ${esc(p.name)}">Sizes <i>→</i></a>`
      : `<button class="plus" data-add="${p.id}" data-done="✓" aria-label="Add ${esc(p.name)} to cart"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`;
    return `<article class="prod" style="--t:${p.tint || CATCOL[p.cat] || "#F4B63C"}"><a class="im" href="product.html?id=${p.id}" aria-label="${esc(p.name)}">${p.tag ? `<span class="tag">${esc(p.tag)}</span>` : ""}${art(p)}</a>
<div class="meta"><span class="kind">${esc(p.cat)}</span><h4><a href="product.html?id=${p.id}">${esc(p.name)}</a></h4><span class="wt">${esc(sizes)}</span></div>
<div class="foot"><div class="price"><b>${from}${rs(minPrice(p))}</b>${v.mrp > v.price && !from ? `<s>${rs(v.mrp)}</s>` : ""}</div>${act}</div></article>`;
  }
  document.addEventListener("click", e => {
    const a = e.target.closest("[data-add]"); if (!a) return;
    const p = byId(a.dataset.add); const v = +(a.dataset.v || 0); const q = +(a.dataset.q || 1);
    cart.add(p.id, v, q);
    const old = a.innerHTML; a.textContent = a.dataset.done || "Added ✓"; a.classList.add("added"); setTimeout(() => { a.innerHTML = old; a.classList.remove("added"); }, 1200);
    toast(`${esc(p.name)} (${esc(p.variants[v].size)}) added to cart <a href="cart.html">View cart →</a>`);
  });

  /* ---------- pages ---------- */
  const R = {};
  const tb = ([k, t, d]) => `<div class="tb">${ic(k)}<div><h4>${t}</h4><p>${d}</p></div></div>`;
  const trustRow = () => [["leaf", "100% Natural", "Handpicked spices, no fillers"], ["fire", "Roasted Fresh", "Deep colour and real aroma"], ["truck", "Fast Delivery", freeText() || "Across India in 3–7 days"], ["shield", "Secure Checkout", "UPI, cards, netbanking & COD"]].map(tb).join("");

  R.home = () => {
    $("#trust").innerHTML = trustRow();
    const lum = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; };
    $("#cats").innerHTML = CATS.map(c => {
      const sample = P.find(p => p.cat === c.name); const cnt = P.filter(p => p.cat === c.name).length;
      return `<a class="cat" style="--c:${c.color};--on:${lum(c.color) > 0.62 ? "#1E1B4B" : "#fff"}" href="shop.html?cat=${encodeURIComponent(c.name)}"><span class="cnum">${cnt} items</span><h4>${esc(c.name)}</h4><p>${esc(c.desc)}</p><span class="go">Shop now →</span><span class="cimg">${sample ? art(sample) : ""}</span></a>`;
    }).join("");
    const best = P.filter(p => p.best); const more = P.filter(p => !p.best);
    $("#best").innerHTML = [...best, ...more].slice(0, 8).map(card).join("");
    $("#steps").innerHTML = [["seed", "1. Handpicked", "Whole spices chosen for colour and aroma."], ["sun", "2. Sun-dried", "Naturally dried to lock in flavour."], ["fire", "3. Roasted", "Roasted in small batches for depth."], ["cog", "4. Ground & Packed", "Freshly ground and sealed for freshness."]].map(([k, t, d]) => `<div class="step">${ic(k)}<h4>${t}</h4><p>${d}</p></div>`).join("");
    $("#revs").innerHTML = [["The Thennattu mutton masala tastes exactly like my grandmother's kulambu. Our Sunday favourite now.", "Priya S."], ["Chettinadu rasam powder is perfectly balanced. Fresh, fragrant, and you can tell it's pure.", "Karthik R."], ["Ordered the pickles and filter coffee for my parents. Lovely packing and quick delivery.", "Anjali M."]].map(([q, n]) => `<div class="rev"><span class="stars">★★★★★</span><p>“${q}”</p><div class="who"><div class="av">${n[0]}</div><div><b>${n}</b><span>Verified buyer</span></div></div></div>`).join("");
    faqs(); R.slider();
    $("#nf").onsubmit = e => { e.preventDefault(); send("Newsletter signup", { email: $("#nemail").value }); $("#nok").hidden = false; e.target.reset(); };
  };
  function faqs() {
    const el = $("#faqs"); if (!el) return;
    el.innerHTML = [["Are your masalas free from added colours and preservatives?", "Yes. Our masalas and powders are made from handpicked, roasted spices with no artificial colours or preservatives."],
      ["How do I store the masala?", "Keep the pack tightly closed in a cool, dry place away from sunlight. Use a dry spoon every time."],
      ["Do you deliver across India?", `Yes, we ship across India. Most orders arrive in 3 to 7 working days.${freeText() ? " " + freeText().replace("Free shipping over", "Shipping is free above") + "." : ""}`],
      ["Is Cash on Delivery available?", "Yes, Cash on Delivery is available. You can also pay online with UPI, cards and netbanking."],
      ["Do I need an account to order?", "No, you can check out as a guest. Creating a free account is optional and just lets you see your past orders later."],
      ["What if my order arrives damaged?", "Send us a photo on WhatsApp within 48 hours of delivery and we will replace it or refund you."]]
      .map(([q, a], i) => `<details ${i ? "" : "open"}><summary>${q}</summary><p>${a}</p></details>`).join("");
  }

  R.shop = () => {
    const q = new URLSearchParams(location.search);
    let filt = q.get("cat") || "All", term = q.get("q") || "";
    if (filt !== "All") { $("#shoptitle").textContent = filt; $("#shopsub").textContent = (CATS.find(c => c.name === filt) || {}).desc || ""; }
    $("#search").value = term;
    const draw = () => {
      $("#filters").innerHTML = ["All", ...CATS.map(c => c.name)].map(f => `<button class="${f === filt ? "on" : ""}" data-f="${esc(f)}">${esc(f)}</button>`).join("");
      const t = term.trim().toLowerCase();
      let list = P.filter(p => (filt === "All" || p.cat === filt) && (!t || (p.name + " " + p.cat + " " + p.short).toLowerCase().includes(t)));
      const sort = $("#sort").value;
      if (sort === "low") list.sort((a, b) => minPrice(a) - minPrice(b));
      if (sort === "high") list.sort((a, b) => minPrice(b) - minPrice(a));
      if (sort === "az") list.sort((a, b) => a.name.localeCompare(b.name));
      if (sort === "pop") list.sort((a, b) => b.best - a.best);
      $("#all").innerHTML = list.length ? list.map(card).join("") : `<p style="grid-column:1/-1;text-align:center;padding:40px">No products match “${esc(term)}”.</p>`;
      $("#rescount").textContent = `${list.length} product${list.length === 1 ? "" : "s"}`;
    };
    $("#filters").onclick = e => { const b = e.target.closest("[data-f]"); if (!b) return; filt = b.dataset.f; const u = new URL(location); filt === "All" ? u.searchParams.delete("cat") : u.searchParams.set("cat", filt); history.replaceState(0, "", u); $("#shoptitle").textContent = filt === "All" ? "All Nesswa Products" : filt; $("#shopsub").textContent = filt === "All" ? "Masalas, powders, pickles, tea, coffee and ghee." : (CATS.find(c => c.name === filt) || {}).desc; draw(); };
    $("#search").oninput = e => { term = e.target.value; draw(); };
    $("#sort").onchange = draw;
    $("#shoptrust").innerHTML = [["truck", freeText() || "Delivery across India", "Delivered in 3–7 days"], ["undo", "Easy replacements", "Damaged? We replace it free"], ["lock", "Secure payments", "UPI · Cards · Netbanking · COD"]].map(tb).join("");
    draw();
  };

  R.product = () => {
    const p = byId(new URLSearchParams(location.search).get("id"));
    if (!p) { $("#pd").innerHTML = `<div class="empty">${ic("bag")}<h2>Product not found</h2><p><a class="btn" href="shop.html">Back to shop</a></p></div>`; return; }
    document.title = `${p.name} | ${S.storeName}`;
    let vi = Math.max(0, p.variants.findIndex(inStock)), qty = 1;
    const draw = () => {
      const v = p.variants[vi];
      $("#pd").innerHTML = `<div class="crumbs"><a href="index.html">Home</a> / <a href="shop.html?cat=${encodeURIComponent(p.cat)}">${esc(p.cat)}</a> / ${esc(p.name)}</div>
<div class="pd" style="--t:${p.tint || CATCOL[p.cat] || "#F4B63C"}"><div class="im">${p.tag ? `<span class="tag">${esc(p.tag)}</span>` : ""}${art(p, v, 300)}</div>
<div><span class="pill">${esc(p.cat)}</span><h1>${esc(p.name)}</h1><span class="stars">★★★★★</span>
<div class="price"><b>${rs(v.price)}</b>${v.mrp > v.price ? `<s>${rs(v.mrp)}</s><span class="save">Save ${Math.round((1 - v.price / v.mrp) * 100)}%</span>` : ""}</div>
<p>${esc(p.short)}</p>
${p.variants.length > 1 ? `<div class="fld"><label>Pack size</label><div class="filters" style="margin:0" id="sizes">${p.variants.map((x, i) => `<button class="${i === vi ? "on" : ""}" data-i="${i}">${esc(x.size)} · ${inStock(x) ? rs(x.price) : "Sold out"}</button>`).join("")}</div></div>` : `<p class="wt">Pack size: <b>${esc(v.size)}</b></p>`}
<div class="row" style="align-items:center">${p.stock && inStock(v) ? `<div class="qty"><button data-d="-1" aria-label="Less">−</button><input id="q" type="number" min="1" value="${qty}" aria-label="Quantity"><button data-d="1" aria-label="More">+</button></div>
<button class="btn" data-add="${p.id}" data-v="${vi}" data-q="${qty}">Add to Cart</button><a class="btn ghost" href="cart.html" id="buynow">Buy Now</a>` : `<button class="btn" disabled>Out of stock</button>`}</div>
<div class="perks"><span>${svgI("truck")} ${freeText() ? freeText().replace("over", "on orders over") : "Delivery across India"}</span><span>${svgI("shield")} Cash on Delivery and secure online payment</span><span>${svgI("undo")} Damaged on arrival? Free replacement</span></div></div></div>
<div class="band" style="padding-inline:0"><div style="max-width:820px"><h2 style="font-size:30px;margin-bottom:12px">About this product</h2>${esc(p.desc).split(/\n\n+/).map(x => `<p>${x}</p>`).join("")}</div></div>`;
      $$("#sizes [data-i]").forEach(b => b.onclick = () => { vi = +b.dataset.i; draw(); });
      $$(".qty [data-d]").forEach(b => b.onclick = () => { qty = Math.max(1, qty + +b.dataset.d); draw(); });
      const qi = $("#q"); if (qi) qi.onchange = () => { qty = Math.max(1, parseInt(qi.value) || 1); draw(); };
      const bn = $("#buynow"); if (bn) bn.onclick = () => cart.add(p.id, vi, qty);
    };
    draw();
    $("#related").innerHTML = P.filter(x => x.cat === p.cat && x.id !== p.id).slice(0, 4).map(card).join("");
  };

  R.cart = () => {
    const draw = () => {
      const L = cart.lines();
      if (!L.length) { $("#cartwrap").innerHTML = `<div class="empty">${ic("bag")}<h2>Your cart is empty</h2><p>Add some masala magic to your kitchen.</p><a class="btn" href="shop.html">Start Shopping →</a></div>`; return; }
      const T = cart.totals();
      const left = T.freeAbove === null ? 0 : T.freeAbove - (T.sub - T.disc);
      $("#cartwrap").innerHTML = `<div class="cartg"><div>${L.map(l => `<div class="line"><a class="th" href="product.html?id=${l.p.id}">${art(l.p, l.vr, 60)}</a>
<div><h4><a href="product.html?id=${l.p.id}">${esc(l.p.name)}</a></h4><span class="wt">${esc(l.vr.size)} · ${rs(l.vr.price)} each</span></div>
<div class="r"><div class="qty sm"><button data-id="${l.id}" data-v="${l.v}" data-d="-1" aria-label="Less">−</button><input value="${l.q}" readonly aria-label="Quantity"><button data-id="${l.id}" data-v="${l.v}" data-d="1" aria-label="More">+</button></div><b style="color:var(--dark)">${rs(l.total)}</b><button class="rm" data-id="${l.id}" data-v="${l.v}">Remove</button></div></div>`).join("")}
<p style="margin-top:20px"><a href="shop.html" style="color:var(--red);font-weight:600">← Continue shopping</a></p></div>
<aside class="sum"><h3>Order Summary</h3>
${T.freeAbove === null ? "" : left > 0 ? `<div style="font-size:14px">Add <b>${rs(left)}</b> more for free shipping</div><div class="progress"><i style="width:${Math.min(100, (T.sub - T.disc) / T.freeAbove * 100)}%"></i></div>` : `<div class="msg good" style="font-size:14px">🎉 You've unlocked free shipping!</div>`}
<div class="rw"><span>Subtotal</span><span>${rs(T.sub)}</span></div>
${T.disc ? `<div class="rw" style="color:var(--grn)"><span>Discount (${esc(T.code)})</span><span>−${rs(T.disc)}</span></div>` : ""}
<div class="rw"><span>Shipping</span><span>${T.ship ? rs(T.ship) : "Free"}</span></div>
<div class="rw tot"><span>Total</span><span>${rs(T.total)}</span></div>
<form class="coupon" id="cpf"><input id="cp" placeholder="Coupon code" value="${esc(T.code || store.get("coupon", ""))}" aria-label="Coupon code"><button class="btn sm ghost">Apply</button></form><div class="msg ${T.couponProblem ? "bad" : ""}" id="cpm">${esc(T.couponProblem)}</div>
<a class="btn" href="checkout.html">Proceed to Checkout →</a>
<p style="font-size:12px;text-align:center;margin:10px 0 0">🔒 UPI · Cards · Netbanking · Cash on Delivery</p></aside></div>`;
      $$(".qty [data-d]").forEach(b => b.onclick = () => { const l = L.find(x => x.id === b.dataset.id && x.v === +b.dataset.v); cart.setQty(l.id, l.v, l.q + +b.dataset.d); draw(); });
      $$(".rm").forEach(b => b.onclick = () => { cart.setQty(b.dataset.id, +b.dataset.v, 0); draw(); });
      $("#cpf").onsubmit = e => { e.preventDefault(); const c = $("#cp").value.trim().toUpperCase(); if (!c) { store.set("coupon", ""); draw(); return; } const ck = couponCheck(c, cart.lines(), cart.totals().sub); if (ck.ok) { store.set("coupon", c); draw(); $("#cpm").className = "msg good"; $("#cpm").textContent = `Code ${c} applied: ${ck.label}`; } else { $("#cpm").className = "msg bad"; $("#cpm").textContent = ck.msg; } };
    };
    draw();
  };

  /* what the database's order errors mean for the customer (see place_web_order in nesswa-setup.sql) */
  function orderProblem(message) {
    const m = String(message || "");
    let x;
    if ((x = /OUT_OF_STOCK:(\d+):(.*)/.exec(m))) return +x[1] ? `Only ${x[1]} left of ${x[2]}. Please reduce the quantity in your cart.` : `${x[2]} has just sold out. Please remove it from your cart.`;
    if ((x = /GONE:(.*)/.exec(m))) return `${x[1]} is no longer available in that pack size. Please remove it from your cart.`;
    if ((x = /TOTAL_CHANGED:([\d.]+)/.exec(m))) return `Prices have just changed: your total is now ${rs(+x[1])}. Please refresh the page and check your cart.`;
    if ((x = /COUPON:min:([\d.]+)/.exec(m))) return `This coupon needs a minimum order of ${rs(+x[1])}.`;
    if ((x = /COUPON:only:(.*)/.exec(m))) return `This coupon only applies to ${x[1]}.`;
    if (/COUPON:customer/.test(m)) return "You have already used this coupon the most times allowed. Please remove it in your cart.";
    if (/COUPON:expired/.test(m)) return "This coupon has expired. Please remove it in your cart.";
    if (/COUPON/.test(m)) return "This coupon code is not valid. Please remove it in your cart.";
    if ((x = /NO_DELIVERY:(.*)/.exec(m))) return `Sorry, we don't deliver to ${x[1]} right now.`;
    if (/COD_LIMIT/.test(m)) return "This order is too large for Cash on Delivery. Please pay online.";
    if (/NO_PAYMENT/.test(m)) return "That payment method isn't available right now. Please choose another.";
    if ((x = /BAD_FORM:(\w+)/.exec(m))) return { name: "Please enter your full name.", phone: "Please enter a valid 10-digit mobile number.", email: "Please enter a valid email.", address: "Please enter your full address.", pin: "Please enter a valid 6-digit PIN code.", state: "Please choose your state." }[x[1]] || "Please check your details.";
    if (/BAD_CART/.test(m)) return "Something in your cart doesn't look right. Please check the quantities.";
    return "We couldn't reach the shop just now. Check your internet and try again.";
  }

  /* send an email notification (orders, contact, newsletter) through FormSubmit */
  function send(subject, data, autoreply) {
    if (!S.orderEmail) return Promise.resolve();
    const body = { _subject: subject, _template: "table", _captcha: "false", ...data };
    if (autoreply && data.email) body._autoresponse = autoreply;   // FormSubmit emails the customer this text
    return fetch("https://formsubmit.co/ajax/" + encodeURIComponent(S.orderEmail), {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body)
    }).catch(() => {});
  }

  R.checkout = () => {
    const u = auth.user();
    if (S.liveDown && cart.count()) { $("#cowrap").innerHTML = `<div class="empty">${ic("bag")}<h2>We can't take orders online right now</h2><p>Please try again in a few minutes, or send us your order on WhatsApp.</p><a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/${S.whatsapp}?text=${encodeURIComponent("Hi, I'd like to order: " + cart.lines().map(l => l.q + " × " + l.p.name + " " + l.vr.size).join(", "))}">Order on WhatsApp</a></div>`; return; }
    if (!cart.count()) { $("#cowrap").innerHTML = `<div class="empty">${ic("bag")}<h2>Your cart is empty</h2><a class="btn" href="shop.html">Start Shopping →</a></div>`; return; }
    const a = (u && u.address) || {};
    const online = !!S.razorpayKeyId;
    const fld = (id, label, val, attrs = "") => `<div class="fld"><label for="${id}">${label}</label><input id="${id}" value="${esc(val || "")}" ${attrs}></div>`;
    $("#cowrap").innerHTML = `<div class="cartg"><form id="cof" novalidate>
${u ? `<p style="margin:0 0 20px">Logged in as <b>${esc(u.name)}</b> (${esc(u.email)}). <a href="account.html" style="color:var(--red)">Not you?</a></p>`
   : `<p style="margin:0 0 20px">Checking out as a guest. <a href="account.html?next=checkout.html" style="color:var(--red)">Log in or create an account</a> to track your orders later (optional).</p>`}
<fieldset class="fs"><legend>${u ? "Delivery details" : "Contact &amp; delivery details"}</legend>
${u ? "" : fld("email", "Email", "", 'required type="email" autocomplete="email"')}
<div class="f2">${fld("name", "Full name", a.name || (u && u.name), 'required autocomplete="name"')}${fld("phone", "Mobile number", a.phone || (u && u.phone), 'required type="tel" inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10" autocomplete="tel"')}</div>
${fld("line1", "House / flat, street", a.line1, 'required autocomplete="address-line1"')}
${fld("line2", "Area, landmark (optional)", a.line2, 'autocomplete="address-line2"')}
<div class="f2">${fld("city", "City / town", a.city, 'required autocomplete="address-level2"')}${fld("pin", "PIN code", a.pin, 'required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="postal-code"')}</div>
<div class="fld"><label for="state">State</label><select id="state" required>${["", ...STATES].map(s => `<option ${s === (a.state || "Tamil Nadu") ? "selected" : ""} value="${s}">${s || "Choose state"}</option>`).join("")}</select></div>
<div class="fld"><label for="note">Order note (optional)</label><textarea id="note" rows="2" placeholder="Anything we should know?"></textarea></div></fieldset>
<fieldset class="fs"><legend>Payment</legend><div class="pay">
${online ? `<label><input type="radio" name="pm" value="online" checked><div><b>Pay online</b><small>UPI, Google Pay, PhonePe, cards, netbanking (Razorpay)</small></div></label>` : ""}
${S.codEnabled ? `<label><input type="radio" name="pm" value="cod" ${online ? "" : "checked"}><div><b>Cash on Delivery</b><small>Pay when your order arrives${S.codFee ? ` (+${rs(S.codFee)} COD fee)` : ""}</small></div></label>` : ""}
</div></fieldset>
<button class="btn" id="place" style="width:100%;justify-content:center">Place Order</button><div class="msg bad" id="err" role="alert"></div></form>
<aside class="sum" id="cosum"></aside></div>`;
    const pm = () => ($('input[name="pm"]:checked') || {}).value;
    const stateNow = () => $("#state").value || "Tamil Nadu";
    const drawSum = () => {
      const T = cart.totals(pm(), stateNow());
      $("#cosum").innerHTML = `<h3>Your Order</h3>${cart.lines().map(l => `<div class="mini"><div class="th">${art(l.p, l.vr, 40)}<em>${l.q}</em></div><div class="n"><b>${esc(l.p.name)}</b>${esc(l.vr.size)}</div><span>${rs(l.total)}</span></div>`).join("")}
<div class="rw"><span>Subtotal</span><span>${rs(T.sub)}</span></div>${T.disc ? `<div class="rw" style="color:var(--grn)"><span>Discount (${esc(T.code)})</span><span>−${rs(T.disc)}</span></div>` : ""}
<div class="rw"><span>Shipping</span><span>${T.ship ? rs(T.ship) : "Free"}</span></div>${T.cod ? `<div class="rw"><span>COD fee</span><span>${rs(T.cod)}</span></div>` : ""}
<div class="rw tot"><span>Total</span><span>${rs(T.total)}</span></div><p style="font-size:13px;margin:12px 0 0"><a href="cart.html" style="color:var(--red)">Edit cart</a></p>`;
      $("#place").textContent = pm() === "online" ? `Pay ${rs(T.total)} securely` : `Place Order · ${rs(T.total)}`;
    };
    $$('input[name="pm"]').forEach(r => r.onchange = drawSum); $("#state").onchange = drawSum; drawSum();

    $("#cof").onsubmit = async e => {
      e.preventDefault(); $("#err").textContent = "";
      let bad = null;
      $$("#cof [required]").forEach(i => {
        const v = i.value.trim();
        const ok = v && (!i.pattern || new RegExp("^" + i.pattern + "$").test(v)) && (i.type !== "email" || /^\S+@\S+\.\S+$/.test(v));
        i.classList.toggle("err", !ok); if (!ok && !bad) bad = i;
      });
      if (bad) { $("#err").textContent = "Please fill the highlighted fields (valid email, 10-digit mobile, 6-digit PIN)."; bad.focus(); return; }
      const addr = Object.fromEntries(["name", "phone", "line1", "line2", "city", "pin", "state"].map(k => [k, $("#" + k).value.trim()]));
      const email = u ? u.email : $("#email").value.trim().toLowerCase();
      if (u) auth.update({ address: addr });
      const method = pm(); const T = cart.totals(method, addr.state);
      if (!method) { $("#err").textContent = "Please choose how you'd like to pay."; return; }
      if (!delivers(addr.state)) { $("#err").textContent = `Sorry, we don't deliver to ${addr.state} right now.`; return; }
      if (method === "cod" && S.codMax !== null && S.codMax !== undefined && T.sub - T.disc > S.codMax) { $("#err").textContent = "This order is too large for Cash on Delivery. Please pay online."; return; }
      const order = { id: "NW" + Date.now().toString().slice(-8), date: new Date().toISOString(), customer: { name: addr.name, email, phone: addr.phone }, address: addr, note: $("#note").value.trim(), guest: !u,
        items: cart.lines().map(l => ({ id: l.id, name: l.p.name, size: l.vr.size, price: l.vr.price, qty: l.q })), totals: T, method, status: method === "cod" ? "Confirmed · COD" : "Paid" };
      const busy = on => { $("#place").disabled = on; if (!on) drawSum(); else $("#place").textContent = "Placing order…"; };
      const finish = async paymentId => {
        if (paymentId) order.paymentId = paymentId;
        const orders = store.get("orders", []); orders.unshift(order); store.set("orders", orders);
        $("#place").disabled = true; $("#place").textContent = "Placing order…";
        const thanks = `Hi ${addr.name}, thank you for your ${S.storeName} order ${order.id}. Total: ${rs(T.total)} (${method === "cod" ? "Cash on Delivery, please keep the amount ready" : "paid online"}). We will pack it fresh and contact you on ${addr.phone} with delivery updates. Questions? WhatsApp us on ${S.phone}.`;
        await send(`New order ${order.id} · ${rs(T.total)} · ${method === "cod" ? "COD" : "PAID"}${order.guest ? " · GUEST" : ""}`, { ...orderEmailFields(order), email, name: addr.name }, thanks);
        cart.clear(); store.set("last", order.id); location.href = "order-success.html?id=" + order.id;
      };
      if (method === "online" && !window.Razorpay) { $("#err").textContent = "Payment window could not load. Check your internet, or choose Cash on Delivery."; return; }

      // With the dashboard database: the order (and its price) is decided there first.
      let placed = null;
      if (S.live) {
        busy(true);
        try {
          placed = await rpc("place_web_order", { p: {
            items: cart.lines().map(l => ({ productId: l.id, options: l.vr.options || {}, qty: l.q, name: l.p.name })),
            form: { ...addr, email }, coupon: T.code || null, payment: method, note: order.note, expectedTotal: T.total } });
        } catch (err) { busy(false); $("#err").textContent = orderProblem(err.message); return; }
        order.id = placed.id; order.mobile = placed.mobile; order.totals.total = Number(placed.total);
        if (placed.status === "Awaiting payment") order.status = "Payment being confirmed";
      }
      if (method === "online") {
        busy(true);
        new window.Razorpay({ key: S.razorpayKeyId, amount: Math.round(order.totals.total * 100), currency: "INR", name: S.storeName, description: "Order " + order.id,
          prefill: { name: addr.name, email, contact: addr.phone }, notes: { order: order.id }, theme: { color: "#2B2660" },
          handler: async r => {
            if (placed) await rpc("web_order_paid", { p_id: placed.id, p_mobile: placed.mobile, p_token: placed.payToken, p_payment_id: r.razorpay_payment_id }).catch(() => {});
            finish(r.razorpay_payment_id);
          },
          modal: { ondismiss: () => {
            // Cancels the saved order and puts its stock back; trying again places a fresh one.
            if (placed) rpc("web_order_unpaid", { p_id: placed.id, p_mobile: placed.mobile, p_token: placed.payToken }).catch(() => {});
            busy(false); $("#err").textContent = "Payment cancelled, nothing was charged. You can try again or choose Cash on Delivery.";
          } } }).open();
      } else finish();
    };
  };
  function orderEmailFields(o) {
    return { "Order": o.id, "Payment": o.method === "cod" ? "Cash on Delivery" : "Paid online · Razorpay " + (o.paymentId || ""), "Total": rs(o.totals.total),
      "Items": o.items.map(i => `${i.qty} × ${i.name} (${i.size}) @ ${rs(i.price)}`).join("\n"),
      "Subtotal": rs(o.totals.sub), "Discount": o.totals.disc ? `${rs(o.totals.disc)} (${o.totals.code})` : "-", "Shipping": o.totals.ship ? rs(o.totals.ship) : "Free",
      "Customer": o.customer.name, "Email": o.customer.email, "Phone": o.address.phone,
      "Address": [o.address.name, o.address.line1, o.address.line2, o.address.city + " " + o.address.pin, o.address.state].filter(Boolean).join(", "), "Note": o.note || "-",
      "Print Shipping Label": labelUrl(o) };
  }
  /* build a link to ship-label.html carrying this order's details, so the admin email can open and print it */
  function labelUrl(o) {
    const payload = { id: o.id, date: o.date, method: o.method, total: o.totals.total, customer: o.customer, address: o.address,
      items: o.items.map(i => ({ qty: i.qty, name: i.name, size: i.size })) };
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    return new URL("ship-label.html?o=" + b64, location.href).href;
  }
  function waText(o) {
    return `Hi ${S.storeName}! I just placed order ${o.id} (${rs(o.totals.total)}, ${o.method === "cod" ? "Cash on Delivery" : "paid online"}).\n` + o.items.map(i => `• ${i.qty} × ${i.name} ${i.size}`).join("\n") + `\nDeliver to: ${o.address.name}, ${o.address.line1}, ${o.address.city} ${o.address.pin}`;
  }

  R.success = () => {
    const id = new URLSearchParams(location.search).get("id");
    const o = store.get("orders", []).find(x => x.id === id);
    if (!o) { $("#ok").innerHTML = `<div class="empty"><h2>Order not found</h2><a class="btn" href="account.html">My Orders</a></div>`; return; }
    $("#ok").innerHTML = `<div class="done">${ic("check")}<span class="pill">Order ${esc(o.id)}</span><h1 style="font-size:clamp(32px,4vw,44px);margin:14px 0">Thank you, ${esc(o.address.name.split(" ")[0])}!</h1>
<p>Your order is ${o.method === "cod" ? "confirmed. Please keep <b>" + rs(o.totals.total) + "</b> ready to pay on delivery." : o.mobile ? "paid. We're confirming your payment and will start packing it fresh." : "paid and confirmed."} We'll call or WhatsApp you on <b>${esc(o.address.phone)}</b> with delivery updates.</p>
<div class="row" style="justify-content:center"><a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/${S.whatsapp}?text=${encodeURIComponent(waText(o))}">Send order on WhatsApp</a><a class="btn ghost" href="shop.html">Keep Shopping</a></div>
<div class="card"><h3 style="font-size:22px;margin-bottom:10px">Order summary</h3>${o.items.map(i => `<div class="rw" style="display:flex;justify-content:space-between;gap:12px;margin:6px 0"><span>${i.qty} × ${esc(i.name)} (${esc(i.size)})</span><span>${rs(i.price * i.qty)}</span></div>`).join("")}
<div style="display:flex;justify-content:space-between;border-top:1px solid var(--line);margin-top:12px;padding-top:12px;font-weight:600;color:var(--dark)"><span>Total</span><span>${rs(o.totals.total)}</span></div>
<p style="font-size:14px;margin:14px 0 0"><b>Delivering to:</b> ${esc([o.address.line1, o.address.line2, o.address.city, o.address.state, o.address.pin].filter(Boolean).join(", "))}</p></div></div>`;
  };

  R.account = () => {
    const next = new URLSearchParams(location.search).get("next");
    const u = auth.user();
    if (!u) {
      let mode = "login";
      const draw = msg => {
        $("#acc").innerHTML = `<div style="max-width:480px;margin:0 auto"><div class="card">
${next ? `<p class="msg" style="font-size:14px;margin:0 0 14px;color:var(--dark)">🔒 Please log in or create an account to continue to checkout.</p>` : ""}
<div class="tabs"><button class="${mode === "login" ? "on" : ""}" data-m="login">Log in</button><button class="${mode === "reg" ? "on" : ""}" data-m="reg">Create account</button></div>
<form id="af" style="margin:0">${mode === "reg" ? `<div class="fld"><label for="an">Full name</label><input id="an" required autocomplete="name"></div><div class="fld"><label for="ap">Mobile number</label><input id="ap" required type="tel" inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10" placeholder="10-digit mobile" autocomplete="tel"></div>` : ""}
<div class="fld"><label for="ae">Email</label><input id="ae" type="email" required autocomplete="email"></div>
<div class="fld"><label for="aw">Password</label><input id="aw" type="password" required minlength="6" autocomplete="${mode === "reg" ? "new-password" : "current-password"}"></div>
<button class="btn" style="width:100%;justify-content:center">${mode === "reg" ? "Create account" : "Log in"}</button><div class="msg bad" id="am" role="alert">${msg || ""}</div></form></div></div>`;
        $$(".tabs [data-m]").forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
        $("#af").onsubmit = async e => {
          e.preventDefault();
          try {
            const email = $("#ae").value, pw = $("#aw").value;
            if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Please enter a valid email.");
            if (pw.length < 6) throw new Error("Password must be at least 6 characters.");
            if (mode === "reg") { if (!$("#an").value.trim() || $("#ap").value.replace(/\D/g, "").length < 10) throw new Error("Please enter your name and 10-digit mobile number."); await auth.register({ name: $("#an").value, phone: $("#ap").value, email, password: pw }); send("New customer account", { name: $("#an").value, email, phone: $("#ap").value }); }
            else await auth.login(email, pw);
            location.href = next || "account.html";
          } catch (err) { $("#am").textContent = err.message; }
        };
      };
      draw(); return;
    }
    let tab = "orders";
    const draw = () => {
      const orders = store.get("orders", []).filter(o => o.customer.email === u.email);
      const a = u.address || {};
      $("#acc").innerHTML = `<div class="tabs"><button class="${tab === "orders" ? "on" : ""}" data-t="orders">My Orders</button><button class="${tab === "addr" ? "on" : ""}" data-t="addr">Address</button><button class="${tab === "prof" ? "on" : ""}" data-t="prof">Profile</button><button data-t="out">Log out</button></div>
${tab === "orders" ? (orders.length ? orders.map(o => `<div class="ord"><div class="h"><b>Order ${esc(o.id)}</b><span class="st ${o.method === "online" ? "paid" : ""}" data-ost="${esc(o.id)}">${esc(o.status)}</span></div><div style="font-size:14px">${new Date(o.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · ${o.items.reduce((s, i) => s + i.qty, 0)} items · <b style="color:var(--dark)">${rs(o.totals.total)}</b></div><div style="font-size:14px;margin-top:6px">${o.items.map(i => `${i.qty} × ${esc(i.name)} (${esc(i.size)})`).join(", ")}</div><p style="margin:10px 0 0;font-size:14px"><a style="color:var(--red);font-weight:600" target="_blank" rel="noopener" href="https://wa.me/${S.whatsapp}?text=${encodeURIComponent("Hi, I'd like an update on my order " + o.id)}">Track on WhatsApp →</a></p></div>`).join("") : `<div class="empty">${ic("bag")}<h3 style="font-size:24px">No orders yet</h3><p>Your orders will appear here.</p><a class="btn" href="shop.html">Start Shopping →</a></div>`)
      : tab === "addr" ? `<div class="card" style="max-width:600px">${a.line1 ? `<p style="margin:0;color:var(--dark)"><b>${esc(a.name)}</b><br>${esc([a.line1, a.line2, a.city, a.state, a.pin].filter(Boolean).join(", "))}<br>📞 ${esc(a.phone)}</p><p style="font-size:14px">This address fills in automatically at checkout. You can change it there.</p>` : `<p style="margin:0">No saved address yet. It will be saved when you place your first order.</p>`}</div>`
      : `<div class="card" style="max-width:600px"><p style="margin:0;color:var(--dark)"><b>${esc(u.name)}</b><br>${esc(u.email)}<br>📞 ${esc(u.phone)}</p></div>`}`;
      $$(".tabs [data-t]").forEach(b => b.onclick = () => { if (b.dataset.t === "out") { auth.logout(); location.href = "index.html"; return; } tab = b.dataset.t; draw(); });
      // Live status from the dashboard: order id + mobile is the lookup key.
      if (S.live && tab === "orders") orders.filter(o => o.mobile).forEach(o => rpc("lookup_order", { p_id: o.id, p_mobile: o.mobile }).then(rows => {
        const r = rows && rows[0]; const el = $(`[data-ost="${o.id}"]`); if (!r || !el) return;
        const d = r.data || {};
        el.textContent = { "Awaiting payment": d.paymentRef && d.paymentRef.paymentId ? "Payment being confirmed" : "Payment not completed", Processing: "Order placed", Accepted: "Accepted · packing soon",
          Shipped: ["Shipped", d.courier, d.trackingId && "Tracking " + d.trackingId].filter(Boolean).join(" · "), Delivered: "Delivered", Cancelled: "Cancelled" }[r.status] || r.status;
      }).catch(() => {}));
    };
    $("#acctitle").textContent = `Hello, ${u.name.split(" ")[0]}`;
    draw();
  };

  R.contact = () => {
    const tp = new URLSearchParams(location.search).get("topic"); if (tp) { const o = [...$("#ctopic").options].find(x => x.text === tp); if (o) o.selected = true; }
    $("#ci").innerHTML = `<div><span class="lab">PHONE / WHATSAPP</span><p><a href="tel:${esc(S.phone.replace(/\s/g, ""))}">${esc(S.phone)}</a></p></div><div><span class="lab">EMAIL</span><p><a href="mailto:${esc(S.email)}">${esc(S.email)}</a></p></div><div><span class="lab">ADDRESS</span><p>${esc(S.address)}</p></div><div><span class="lab">HOURS</span><p>${esc(S.hours)}</p></div><a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/${S.whatsapp}">Chat on WhatsApp</a>`;
    $("#cf").onsubmit = async e => { e.preventDefault(); const b = $("#cf button"); b.disabled = true; await send("Website enquiry: " + $("#ctopic").value, { name: $("#cname").value, email: $("#cemail").value, phone: $("#cphone").value, topic: $("#ctopic").value, message: $("#cmsg").value }); $("#cok").hidden = false; e.target.reset(); b.disabled = false; };
  };
  R.slider = () => {
    const root = $("#slider"); if (!root) return;
    const sl = $$(".slide", root), dots = $(".dots", root); let i = 0, t = null, x0 = null;
    dots.innerHTML = sl.map((_, k) => `<button role="tab" aria-label="Slide ${k + 1}" class="${k ? "" : "on"}"></button>`).join("");
    const db = $$("button", dots);
    const go = n => { i = (n + sl.length) % sl.length; sl.forEach((s, k) => { s.classList.toggle("on", k === i); s.setAttribute("aria-hidden", k !== i); s.tabIndex = k === i ? 0 : -1; }); db.forEach((d, k) => { d.classList.toggle("on", k === i); d.setAttribute("aria-selected", k === i); }); };
    const stop = () => clearInterval(t);
    const play = () => { stop(); if (!matchMedia("(prefers-reduced-motion: reduce)").matches) t = setInterval(() => go(i + 1), 5500); };
    $(".next", root).onclick = () => { go(i + 1); play(); }; $(".prev", root).onclick = () => { go(i - 1); play(); };
    db.forEach((d, k) => d.onclick = () => { go(k); play(); });
    root.addEventListener("mouseenter", stop); root.addEventListener("mouseleave", play);
    root.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true });
    root.addEventListener("touchend", e => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40) { go(i + (dx < 0 ? 1 : -1)); play(); } });
    go(0); play();
  };
  R.about = () => { $("#vals").innerHTML = [["leaf", "Purity", "Handpicked spices with no artificial colours or preservatives."], ["fire", "Real Flavour", "Roasted and blended for deep colour and bold aroma."], ["hands", "Made with Care", "Small batches, checked and packed fresh."]].map(([k, t, d]) => `<div class="val">${ic(k)}<h4>${t}</h4><p>${d}</p></div>`).join(""); };

  const STATES = ["Tamil Nadu", "Puducherry", "Kerala", "Karnataka", "Andhra Pradesh", "Telangana", "Andaman and Nicobar Islands", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];

  chrome();
  // Page content waits for the live catalogue; the header and footer are already on screen.
  loadLive().then(() => {
    if (S.live) {
      const bar = $(".bar"); if (bar) bar.innerHTML = S.announcement;
      const ul = $("footer h5 + ul"); if (ul) ul.innerHTML = CATS.map(c => `<li><a href="shop.html?cat=${encodeURIComponent(c.name)}">${esc(c.name)}</a></li>`).join("");
      updateCount();
    }
    ({ home: R.home, shop: R.shop, product: R.product, cart: R.cart, checkout: R.checkout, success: R.success, account: R.account, contact: R.contact, about: R.about }[page] || (() => {}))();
  });
})();

/* ===== FORM GUARDS: input filtering + inline validation (checkout, account, contact, newsletter) =====
   - phone / PIN / number fields accept digits only (typing and pasting)
   - phone must be a 10-digit Indian mobile starting 6-9 (a pasted +91 / 0 prefix is dropped)
   - names / city accept letters, space . ' - only
   - errors show under the field; nothing is submitted until every field is valid */
(() => {
  const FORMS = "#cof,#af,#cf,#nf";
  const PHONE = ["phone", "ap", "cphone"], PIN = ["pin"], NAME = ["name", "an", "cname", "city"];
  const NAMECH = /[\p{L}\p{M} .'’-]/u;
  const kind = el => {
    if (!el || !el.matches || !el.matches("input")) return "";
    if (PHONE.includes(el.id) || el.type === "tel") return "phone";
    if (PIN.includes(el.id)) return "pin";
    if (NAME.includes(el.id)) return "name";
    if (el.type === "email") return "email";
    if (el.type === "number") return "number";
    return "";
  };
  const inScope = el => el && el.matches && el.matches("input,select,textarea") && !!el.closest(FORMS) && !/^(radio|checkbox|hidden|submit|button)$/.test(el.type);
  const digits = (s, n) => s.replace(/\D/g, "").slice(0, n);
  const cleanPhone = s => { let d = s.replace(/\D/g, ""); if (d.length > 10 && d.startsWith("91")) d = d.slice(2); if (d.length > 10 && d[0] === "0") d = d.slice(1); return d.slice(0, 10); };

  const label = el => { const l = el.id && document.querySelector('label[for="' + el.id + '"]'); return l ? l.textContent.replace(/\(optional\)/i, "").trim() : (el.getAttribute("aria-label") || el.placeholder || "This field"); };
  const msgFor = el => {
    const v = el.value.trim(), k = kind(el);
    if (el.required && !v) return el.tagName === "SELECT" ? "Please choose " + label(el).toLowerCase() + "." : label(el) + " is required.";
    if (!v) return "";
    if (k === "phone" && !/^[6-9]\d{9}$/.test(v)) return v.length < 10 ? "Mobile number needs 10 digits (" + v.length + "/10)." : "Enter a valid mobile number starting with 6, 7, 8 or 9.";
    if (k === "pin" && !/^[1-9]\d{5}$/.test(v)) return "Enter a valid 6-digit PIN code.";
    if (k === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return "Enter a valid email, like name@example.com.";
    if (k === "name" && v.length < 2) return "Please enter at least 2 letters.";
    if (el.minLength > 0 && v.length < el.minLength) return "Use at least " + el.minLength + " characters.";
    return "";
  };
  const show = (el, m) => {
    let box = el._ferr;
    el.setCustomValidity(m || "");
    if (!m) { if (box) box.remove(); el._ferr = null; el.removeAttribute("aria-invalid"); el.removeAttribute("aria-describedby"); el.classList.remove("err"); return; }
    if (!box) {
      box = document.createElement("small"); box.className = "ferr"; box.id = (el.id || "f") + "-err"; box.setAttribute("role", "alert");
      (el.closest("#nf") || el).insertAdjacentElement("afterend", box); el._ferr = box;
    }
    box.textContent = m; el.setAttribute("aria-invalid", "true"); el.setAttribute("aria-describedby", box.id); el.classList.add("err");
  };
  const check = el => { const m = msgFor(el); show(el, m); return m; };

  /* keep unwanted characters out while typing */
  document.addEventListener("keydown", e => {
    const el = e.target, k = kind(el);
    if (!k || e.ctrlKey || e.metaKey || e.altKey || !e.key || e.key.length !== 1) return;
    if ((k === "phone" || k === "pin" || k === "number") && !/\d/.test(e.key)) e.preventDefault();
    else if (k === "name" && !NAMECH.test(e.key)) e.preventDefault();
  });
  document.addEventListener("paste", e => {
    const el = e.target, k = kind(el); if (!k) return;
    const t = (e.clipboardData || window.clipboardData).getData("text");
    const n = k === "phone" ? cleanPhone(t) : k === "pin" ? digits(t, 6) : k === "number" ? digits(t, 9) : null;
    if (n === null) return;
    e.preventDefault(); el.value = n; el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  document.addEventListener("input", e => {
    const el = e.target, k = kind(el);
    if (k) {
      const v = el.value; let n = v;
      if (k === "phone") n = digits(v, 10); else if (k === "pin") n = digits(v, 6);
      else if (k === "name") n = v.replace(/[^\p{L}\p{M} .'’-]/gu, "").replace(/^\s+/, "").replace(/\s{2,}/g, " ");
      if (n !== v) el.value = n;
    }
    if (inScope(el) && el.getAttribute("aria-invalid") === "true") check(el);   // clears the message as soon as it's fixed
  });
  document.addEventListener("wheel", e => { if (e.target.type === "number" && document.activeElement === e.target) e.target.blur(); }, { passive: true });
  document.addEventListener("focusin", e => {
    const el = e.target, k = kind(el);
    if (k === "phone") { el.inputMode = "numeric"; el.maxLength = 10; }
    if (k === "pin") { el.inputMode = "numeric"; el.maxLength = 6; }
  });
  /* check a field when the user leaves it (only if it has text, so clicking a button never shifts the page) */
  document.addEventListener("focusout", e => {
    const el = e.target; if (!inScope(el) || !el.value.trim()) return;
    const r = e.relatedTarget; if (r && r.matches && r.matches("button,a")) return;
    check(el);
  });
  /* native "required" bubbles are replaced by our inline messages */
  let pending = false;
  document.addEventListener("invalid", e => {
    const el = e.target; if (!inScope(el)) return;
    e.preventDefault(); check(el);
    if (!pending) { pending = true; el.focus(); setTimeout(() => { pending = false; }); }
  }, true);
  /* block submission until every field passes (runs before each form's own handler) */
  document.addEventListener("submit", e => {
    const f = e.target; if (!f.matches || !f.matches(FORMS)) return;
    let first = null;
    [...f.elements].filter(inScope).forEach(el => { if (check(el) && !first) first = el; });
    if (first) {
      e.preventDefault(); e.stopImmediatePropagation(); first.focus();
      const g = f.querySelector("#err,#am"); if (g) g.textContent = "Please correct the highlighted fields.";
    }
  }, true);
})();
