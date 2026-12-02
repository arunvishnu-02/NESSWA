/* Nesswa visual effects: scroll reveal, count-up, header shadow, progress bar,
   back-to-top, spice ticker, fly-to-cart. Pure decoration: the site works without it.
   Respects "reduce motion" settings. */
(function () {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (q, el = document) => el.querySelector(q);
  const $$ = (q, el = document) => [...el.querySelectorAll(q)];
  document.documentElement.classList.add("fx");

  /* ---- scroll reveal ---- */
  const SEL = ".head,.prod,.cat,.step,.rev,.val,.tb,.card,.sum,.ord,.line,.split>*,.counts>div,.news,.wsban,.offer .in>*,.pd>*,.partners img,.photo,.perks,details,.crumbs,.done>*,.empty";
  let io = null;
  if (!reduce && "IntersectionObserver" in window) {
    io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in-view"); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
  }
  function reveal(root) {
    if (!io) return;
    $$(SEL, root).forEach(el => {
      if (el.dataset.rv || el.closest(".slider,.drawer,header,footer")) return;
      el.dataset.rv = "1";
      const sibs = el.parentElement ? [...el.parentElement.children].filter(c => c.className === el.className) : [];
      el.style.setProperty("--d", Math.min(Math.max(sibs.indexOf(el), 0) * 70, 420) + "ms");
      el.classList.add("rv");
      io.observe(el);
    });
  }
  const main = $("#main");
  if (main && io) {
    let t = null;
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { reveal(main); countUps(main); }, 30); }).observe(main, { childList: true, subtree: true });
  }

  /* ---- count-up numbers ---- */
  const co = !reduce && "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { run(e.target); co.unobserve(e.target); } }), { threshold: 0.6 }) : null;
  function countUps(root) {
    if (!co) return;
    $$(".stats b,.counts b", root).forEach(el => { if (el.dataset.cu) return; el.dataset.cu = "1"; co.observe(el); });
  }
  function run(el) {
    const txt = el.textContent.trim(); const m = txt.match(/^(\D*)([\d,]+)(.*)$/); if (!m) return;
    const end = parseInt(m[2].replace(/,/g, ""), 10); if (!end) return;
    const t0 = performance.now(), dur = 1300;
    const step = now => { const k = Math.min(1, (now - t0) / dur), v = Math.round(end * (1 - Math.pow(1 - k, 3))); el.textContent = m[1] + v.toLocaleString("en-IN") + m[3]; if (k < 1) requestAnimationFrame(step); };
    el.textContent = m[1] + "0" + m[3]; requestAnimationFrame(step);
  }

  /* ---- header shadow, progress bar, back to top ---- */
  const bar = document.createElement("div"); bar.className = "progbar"; bar.setAttribute("aria-hidden", "true"); document.body.append(bar);
  const up = document.createElement("button"); up.className = "totop"; up.setAttribute("aria-label", "Back to top"); up.innerHTML = "&uarr;"; document.body.append(up);
  up.onclick = () => scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  let tick = false;
  function onScroll() {
    if (tick) return; tick = true;
    requestAnimationFrame(() => {
      const y = scrollY, h = document.documentElement.scrollHeight - innerHeight;
      const hd = $("header"); if (hd) hd.classList.toggle("stuck", y > 8);
      bar.style.transform = "scaleX(" + (h > 0 ? Math.min(1, y / h) : 0) + ")";
      up.classList.toggle("on", y > 700);
      tick = false;
    });
  }
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  /* ---- spice ticker (home page) ---- */
  const mq = $("#marquee");
  if (mq && window.NESSWA_PRODUCTS) {
    const names = window.NESSWA_PRODUCTS.map(p => p.name);
    const html = names.map(n => `<span>${n.replace(/[<>&]/g, "")}</span>`).join("");
    mq.innerHTML = `<div class="mq-track" aria-hidden="true">${html}${html}</div>`;
  }

  /* ---- fly-to-cart + badge bump ---- */
  document.addEventListener("click", e => {
    const a = e.target.closest("[data-add]"); if (!a) return;
    const cartBtn = $(".cartbtn"); if (cartBtn) { cartBtn.classList.remove("bump"); void cartBtn.offsetWidth; cartBtn.classList.add("bump"); }
    if (reduce || !cartBtn) return;
    const src = (a.closest(".prod") || a.closest(".pd") || document).querySelector(".im img, .im svg"); if (!src) return;
    const r = src.getBoundingClientRect(), c = cartBtn.getBoundingClientRect(); if (!r.width) return;
    const g = src.cloneNode(true); g.className = "fly"; g.removeAttribute("id");
    const sz = 74; Object.assign(g.style, { left: r.left + r.width / 2 - sz / 2 + "px", top: r.top + r.height / 2 - sz / 2 + "px", width: sz + "px", height: sz + "px" });
    document.body.append(g);
    const dx = c.left + c.width / 2 - (r.left + r.width / 2), dy = c.top + c.height / 2 - (r.top + r.height / 2);
    const an = g.animate([{ transform: "translate(0,0) scale(1)", opacity: 1 }, { transform: `translate(${dx * 0.55}px,${dy * 0.35 - 60}px) scale(.7)`, opacity: .95, offset: .5 }, { transform: `translate(${dx}px,${dy}px) scale(.12)`, opacity: .2 }], { duration: 750, easing: "cubic-bezier(.5,0,.7,.4)" });
    an.onfinish = () => g.remove();
  });

  reveal(document); countUps(document);
})();
