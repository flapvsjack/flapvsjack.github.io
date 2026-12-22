/* The roadmap board (22 Dec 2026): the front page (app.js) and the Spooners hub (hub.html) both show it.
   RoadBoard.show(element, data)   data = data/roadmap.json, kept fresh by Cutroom › Build › Roadmap.
   Four tabs, Done, Testing, Building, Planned, joined by a line; the features under each; a white strip about the picked one.
   Press a feature to read its updates. SHOW dims the other areas. Look: roadmap.css. The game draws the same board. */
window.RoadBoard = (() => {
  "use strict";
  const STAGES = [["done", "DONE", "#22c55e", "#0b2533"], ["testing", "TESTING", "#ffcc33", "#0b2533"], ["building", "BUILDING", "var(--blue)", "#fff"], ["planned", "PLANNED", "#0b2533", "#fff"]];
  const LEAN = 0.09, PAD = 32, GAP = 24, FIRST = 9, WIDE = 860;       // FIRST = how many features a tab shows before "more"
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const day = (t) => new Date(t * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const today = (f) => f.updated && Date.now() / 1000 - f.updated < 86400;
  const dot = (k) => `<svg class="rb-dot" viewBox="0 0 18 18" aria-hidden="true"><circle class="f" cx="9" cy="9" r="7.5"/>${k === "done" ? '<path class="k" d="M5.4 9.3l2.5 2.5 4.8-5.2"/>' : k === "testing" ? '<circle class="k" cx="9" cy="9" r="3"/>' : ""}</svg>`;

  function show(el, data) {
    const feats = (Array.isArray(data && data.features) ? data.features : []).filter((f) => f && typeof f === "object");
    const sig = JSON.stringify(data || {});
    if (el._rbSig === sig) { if (el._rbLay) el._rbLay(); return; }        // the page redrew, the roadmap didn't change
    el._rbSig = sig;
    if (el._rbStop) el._rbStop();
    if (!feats.length) { el.innerHTML = `<p>The roadmap fills in soon.</p>`; el._rbLay = null; return; }
    const g = (data && data.game) || {}, areas = [...new Set(feats.map((f) => f.area).filter(Boolean))];
    const cols = STAGES.map(([k]) => feats.filter((f) => f.status === k).sort((a, b) => (b.updated || 0) - (a.updated || 0)));
    let area = "", small = false, picked = null, open = false, tour = 0, shown = 2, all = [false, false, false, false];
    if (!cols[2].length) shown = Math.max(0, cols.findIndex((c) => c.length));

    const bar = ([k, name], i) => {
      const x = g[k]; if (!x || !x.total) return "";
      const pct = Math.max(0, Math.min(100, Math.round(+x.pct || 0))), n = Math.min(60, +x.total | 0), lit = Math.round(n * (+x.done || 0) / x.total), d = 0.2 + i * 0.1;
      return `<div class="rb-prog" style="--d:${d}s"><span>${name}</span><em>${+x.done | 0} of ${+x.total | 0} parts done</em><b>${pct}<small>%</small></b><div class="rb-seg">${Array.from({ length: n }, (_, j) => `<i class="${j < lit ? "y" : ""}" style="--d:${(d + 0.12 + j * 0.6 / n).toFixed(3)}s"></i>`).join("")}</div></div>`;
    };
    el.innerHTML = `<div class="rboard"><div class="rb-bg"></div><div class="rb-body"><div class="rb-head rb-abs">${areas.length > 1 ? `<div class="rb-show" role="group" aria-label="Show">Show ${["", ...areas].map((a) => `<button type="button" data-area="${esc(a)}" aria-pressed="${a === ""}">${esc(a || "All")}</button>`).join("")}</div>` : ""}${[["spooners", "Spooners game"], ["raids", "Raids"]].map(bar).join("")}</div>
      <div class="rb-tabs">${STAGES.map(([k, n, c, t], i) => `<div class="rb-tab rb-abs ${k}" data-tab="${i}" style="--c:${c};color:${t};--d:${(0.3 + i * 0.11).toFixed(2)}s;--pd:${(1.9 + (3 - i) * 1.02).toFixed(2)}s"><i></i><span>${n}</span><b>${cols[i].length}</b></div>${i < 3 ? `<div class="rb-link rb-abs" style="--d:${(0.4 + i * 0.11).toFixed(2)}s;--pd:${(1.9 + (2 - i) * 1.02 + 0.72).toFixed(2)}s"></div>` : ""}`).join("")}</div>
      ${cols.map((fs, i) => `<div class="rb-col" data-col="${i}"><div class="rb-trunk rb-abs" style="--d:${(0.5 + i * 0.09).toFixed(2)}s"></div>${fs.map((f, j) => `<button type="button" class="rb-row rb-abs ${STAGES[i][0]}" data-at="${i},${j}" aria-expanded="false" style="--d:${(0.58 + i * 0.09 + Math.min(j, 9) * 0.05).toFixed(2)}s">${dot(f.status)}<span>${esc(f.name)}</span>${today(f) ? "<u>today</u>" : ""}</button>`).join("")}<button type="button" class="rb-more rb-abs" data-more="${i}"></button></div>`).join("")}
      <div class="rb-strip rb-abs"><div class="rb-in"></div></div></div></div>`;
    const root = el.firstElementChild, body = root.querySelector(".rb-body"), strip = root.querySelector(".rb-strip"), inside = root.querySelector(".rb-in"), head = root.querySelector(".rb-head");
    const tabs = [...root.querySelectorAll(".rb-tab")], links = [...root.querySelectorAll(".rb-link")], lists = [...root.querySelectorAll(".rb-col")];
    const rows = [...root.querySelectorAll(".rb-row")].map((b) => { const [i, j] = b.dataset.at.split(",").map(Number); return { b, i, j, f: cols[i][j] }; });
    const col = (i) => rows.filter((r) => r.i === i);

    // ---- where things sit
    function lay() {
      const w = el.clientWidth; if (!w) return;
      small = w < WIDE;
      root.classList.toggle("small", small); root.classList.toggle("wide", !small);
      lists.forEach((l, i) => {
        const btn = l.querySelector(".rb-more"), more = cols[i].length - FIRST, cut = !small && more > 1;
        l.hidden = small && i !== shown;
        col(i).forEach((r) => { r.b.hidden = cut && !all[i] && r.j >= FIRST; });
        btn.hidden = !cut; btn.textContent = all[i] ? "▴ Fewer" : `▾ ${more} more`;
      });
      tabs.forEach((t, i) => {
        if (small) { t.setAttribute("role", "button"); t.tabIndex = 0; t.setAttribute("aria-pressed", i === shown); } else { t.removeAttribute("role"); t.removeAttribute("tabindex"); t.removeAttribute("aria-pressed"); }
      });
      if (small) {
        for (const x of [root, body, head, strip, ...tabs, ...links, ...rows.map((r) => r.b), ...root.querySelectorAll(".rb-trunk,.rb-more")]) for (const p of ["left", "top", "width", "height", "marginLeft"]) x.style[p] = "";
        const home = picked && picked.i === shown ? picked.b : null;
        if (home && home.nextElementSibling !== strip) home.after(strip);
        strip.hidden = !home;
        return;
      }
      strip.hidden = false;
      if (strip.parentNode !== body) body.append(strip);
      const LEFT = 84;                                      // room on the left for the lean of a tall panel
      const W = w - LEFT - 12 - PAD * 2 + 4, cw = (W - GAP * 3) / 4, X = (y) => PAD - LEAN * y;
      root.style.marginLeft = LEFT + "px"; root.style.width = w - LEFT - 12 + "px";
      const put = (x, l, t, wd) => { x.style.left = l.toFixed(1) + "px"; x.style.top = t + "px"; x.style.width = wd ? wd.toFixed(1) + "px" : ""; };
      put(head, X(26), 26, W);
      const ty = 26 + head.offsetHeight + 26, ly = ty + 56;
      tabs.forEach((t, i) => put(t, X(ty) + i * (cw + GAP), ty, cw));
      links.forEach((t, i) => put(t, X(ty) + i * (cw + GAP) + cw - 3, ty + 21, GAP + 6));
      let low = ly;
      lists.forEach((l, i) => {
        const left = i * (cw + GAP); let y = ly, last = ly;
        for (const r of col(i)) {
          if (r.b.hidden) continue;
          put(r.b, X(y) + left + 14, y, cw - 8);
          const h = r.b.offsetHeight; last = y + h / 2; y += h + 4;
        }
        const tr = l.querySelector(".rb-trunk"), t0 = ty + 47;
        tr.hidden = !cols[i].length; put(tr, left + 6 + X((t0 + last) / 2), t0); tr.style.height = last - t0 + "px";
        const btn = l.querySelector(".rb-more"); if (!btn.hidden) { put(btn, X(y) + left + 34, y); y += 30; }
        low = Math.max(low, y);
      });
      const sy = low + 16; put(strip, X(sy), sy, W);
      body.style.height = sy + strip.offsetHeight + 32 + "px";
    }

    // ---- picking
    function fill(swap) {
      if (!picked) { inside.innerHTML = ""; return; }
      const f = picked.f, s = STAGES[picked.i], st = (Array.isArray(f.steps) ? f.steps : []).filter((x) => x && typeof x === "object");
      const watch = /^https:\/\//i.test(f.watch || "") ? `<a href="${esc(f.watch)}" target="_blank" rel="noopener">Watch it being built</a>` : "";
      inside.innerHTML = `<div class="${swap ? "rb-swap" : ""}"><h3>${esc(f.name)}<u style="--c:${s[2]};--t:${s[3]}">${s[1]}</u><small>${esc(f.area || "")}${f.updated ? " · updated " + esc(day(f.updated)) : ""}</small></h3><p>${esc(f.note || "More on this soon.")}</p>${open ? `<ol>${st.map((x) => `<li><b>${esc(day(x.at))}${x.where ? " · " + esc(x.where) : ""}</b>${esc(x.note)}</li>`).join("")}</ol>` : ""}<div class="rb-act">${watch}${st.length ? `<button type="button" data-open>${open ? "Close ▴" : `${st.length} update${st.length > 1 ? "s" : ""} ▾`}</button>` : ""}</div></div>`;
      rows.forEach((r) => { r.b.classList.toggle("on", r === picked); r.b.setAttribute("aria-expanded", r === picked && open); });
    }
    function pick(r, openIt) {
      const has = r && Array.isArray(r.f.steps) && r.f.steps.length > 0, was = picked;
      open = !!openIt && has; picked = r; fill(was !== r);
      if (!r) rows.forEach((x) => x.b.classList.remove("on"));
      lay();
    }
    const mine = () => { clearInterval(tour); tour = 0; };     // you took over: the slow tour stops
    root.addEventListener("click", (e) => {
      const t = e.target; if (t.closest("a")) return;
      const a = t.closest("[data-area]"), m = t.closest("[data-more]"), b = t.closest(".rb-row"), tb = t.closest(".rb-tab");
      if (a) { area = a.dataset.area; root.querySelectorAll("[data-area]").forEach((x) => x.setAttribute("aria-pressed", x === a)); rows.forEach((r) => r.b.classList.toggle("dim", !!area && r.f.area !== area)); return; }
      if (m) { mine(); all[m.dataset.more] = !all[m.dataset.more]; if (picked && picked.i === +m.dataset.more && picked.j >= FIRST) pick(col(picked.i)[0], false); lay(); return; }
      if (b) { mine(); const r = rows.find((x) => x.b === b); if (small && r === picked) pick(null); else pick(r, small || r !== picked || !open); return; }
      if (tb && small) { mine(); shown = +tb.dataset.tab; lay(); return; }
      if (t.closest(".rb-strip") && picked && (t.closest("[data-open]") || !String(getSelection()))) { mine(); const kb = t.closest("[data-open]"); pick(picked, !open); if (kb) { const n = inside.querySelector("[data-open]"); if (n) n.focus({ preventScroll: true }); } }
    });
    root.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse" || small || open) return;
      const b = e.target.closest(".rb-row"), r = b && rows.find((x) => x.b === b);
      if (r) { mine(); if (r !== picked) pick(r, false); }
    });
    root.addEventListener("keydown", (e) => {
      const tb = e.target.closest(".rb-tab");
      if (tb && small && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); tb.click(); return; }
      if (e.key === "Escape" && open) { pick(picked, false); return; }
      const r = rows.find((x) => x.b === e.target), v = { ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (!r || !v || (small && v[0])) return;
      e.preventDefault(); mine();
      let i = r.i + v[0]; while (v[0] && cols[i] && !cols[i].length) i += v[0];
      const there = cols[i] ? col(i).filter((x) => !x.b.hidden) : []; if (!there.length) return;
      const n = there[v[1] ? (r.j + v[1] + there.length) % there.length : Math.min(r.j, there.length - 1)];
      n.b.focus(); if (!small) pick(n, false);
    });

    // ---- start: the opening plays when the board comes into view, then a slow tour of what's being built
    const live = [...col(2), ...col(1)];
    if (el.clientWidth >= WIDE) picked = live[0] || rows[0];
    fill(false); lay();
    let started = false, eye = null;
    const start = () => {
      if (started) return; started = true; root.classList.remove("pre"); root.classList.add("go", "run"); setTimeout(() => root.classList.remove("go"), 2600);
      if (live.length > 1) tour = setInterval(() => { if (small || open || document.hidden) return; const r = live[(live.indexOf(picked) + 1) % live.length]; if (!r.b.hidden) pick(r, false); else pick(live[0], false); }, 4500);
    };
    if (!still() && "IntersectionObserver" in window) { root.classList.add("pre"); eye = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { eye.disconnect(); start(); } }, { rootMargin: "0px 0px -15% 0px" }); eye.observe(root); }
    const ro = new ResizeObserver(() => { const w = el.clientWidth; if (w !== el._rbW) { el._rbW = w; lay(); } }); ro.observe(el);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(lay);
    el._rbLay = lay;
    el._rbStop = () => { mine(); ro.disconnect(); if (eye) eye.disconnect(); };
  }
  return { show };
})();
