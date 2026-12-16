/* flapvsjack site: renders everything from data/site.json (edited in Cutroom > Webpage).
   data/auto.json is kept up to date by Cutroom by itself: upcoming Discord events (they go on the schedule and in News)
   and the follower count for the goal.
   Cutroom's preview can also send fresh data with postMessage({type:"site-data", data}) to show a draft live. */
(function () {
  "use strict";
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const DAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const SHELVES = ["Now playing", "Up next", "Backlog", "Finished"];
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(String(u || "").trim()) ? String(u).trim() : "");
  let S = null;            // the site data
  let A = null;            // data/auto.json: Discord events + follower count (may be missing)
  let tick = 0;

  // ---------------------------------------------------------------- time (always the streamer's time zone)
  function tz() { return (S && S.timezone) || "America/Chicago"; }
  function wall(date) {    // the streamer's wall clock for a moment: {y,m,d,day(0=Mon),min,sec}
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz(), year: "numeric", month: "2-digit", day: "2-digit",
      weekday: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(date).map((x) => [x.type, x.value]));
    return { y: +p.year, m: +p.month, d: +p.day, day: DAYS.indexOf(p.weekday), min: +p.hour * 60 + +p.minute, sec: +p.second };
  }
  function tzOffsetMs(date) {   // how far the streamer's wall clock is from UTC right now
    const w = wall(date);
    return Date.UTC(w.y, w.m - 1, w.d, Math.floor(w.min / 60), w.min % 60, w.sec) - Math.floor(date.getTime() / 1000) * 1000;
  }
  const toMin = (t) => { const [h, m] = String(t || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
  function fmt(t) { if (!t) return ""; const [h, m] = t.split(":").map(Number); return (h % 12 || 12) + (m ? ":" + String(m).padStart(2, "0") : "") + (h >= 12 ? " PM" : " AM"); }
  const pad2 = (n) => String(n).padStart(2, "0");
  const todayStr = (w) => `${w.y}-${pad2(w.m)}-${pad2(w.d)}`;
  function daysUntil(date, w) { const [y, m, d] = String(date).split("-").map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(w.y, w.m - 1, w.d)) / 86400000); }
  // Discord events (from Cutroom) for the coming 7 days, as one-off schedule rows
  function eventRows() {
    if (S.discordSync === false) return [];
    const w = wall(new Date());
    return ((A && A.events) || []).filter((e) => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date || "")).map((e) => {
      const ahead = daysUntil(e.date, w);
      return ahead >= 0 && ahead <= 6 ? { id: String(e.id), day: +e.day, start: e.start || "", end: e.end || "", game: e.name || "Stream", platform: e.platform || "Both",
        format: "", status: "confirmed", notes: e.notes || "", link: safeUrl(e.link), date: e.date, discord: true } : null;
    }).filter(Boolean);
  }
  // the schedule shown: your usual week, where a day with a Discord event shows the event instead
  function schedule() {
    const ev = eventRows(); if (!ev.length) return S.schedule || [];
    const days = new Set(ev.map((e) => e.day));
    return (S.schedule || []).filter((s) => !days.has(+s.day)).concat(ev);
  }
  function slotsLive() { return schedule().filter((s) => s.status !== "cancelled"); }
  function liveNow() {     // ▶ Start stream in Cutroom turns this on (and ■ End stream off); ignored after 14 hours
    const l = S && S.live; if (!l || !l.on) return null;
    const t = l.since ? Date.parse(l.since + (/[zZ]|[+-]\d\d:?\d\d$/.test(l.since) ? "" : "Z")) - tzOffsetMs(new Date()) : 0;
    return !l.since || isNaN(t) || Date.now() - t < 14 * 3600 * 1000 ? l : null;
  }
  function nextStream() {
    const now = new Date(), w = wall(now), list = slotsLive();
    const lv = liveNow();
    if (lv) { const today = list.find((s) => s.day === w.day) || {}; return { s: Object.assign({ day: w.day, start: "", end: "", platform: today.platform || "Both" }, today, lv.game ? { game: lv.game } : {}), live: true, title: lv.title || "" }; }
    for (const s of list) {
      if (s.date ? s.date !== todayStr(w) : s.day !== w.day) continue;
      const a = toMin(s.start), b0 = toMin(s.end || s.start), b = b0 <= a ? b0 + 1440 : b0;
      if (w.min >= a && w.min < b) return { s, live: true };
    }
    let best = null, bestMin = 1e9;
    for (const s of list) {
      let d = s.date ? daysUntil(s.date, w) * 1440 + toMin(s.start) - w.min : (s.day - w.day) * 1440 + toMin(s.start) - w.min;
      if (d <= 0) { if (s.date) continue; d += 7 * 1440; }    // a Discord event happens once; your usual week repeats
      if (d < bestMin) { bestMin = d; best = s; }
    }
    if (!best) return null;
    const at = new Date(Math.floor(now.getTime() / 60000) * 60000 + bestMin * 60000);
    return { s: best, live: false, at };
  }
  function weekDates() {  // Monday..Sunday of the streamer's current week, as "Nov 17"
    const now = new Date(), w = wall(now);
    const base = Date.UTC(w.y, w.m - 1, w.d) - w.day * 86400000;
    return DAYS.map((_, i) => new Date(base + i * 86400000));
  }

  // ---------------------------------------------------------------- theme
  function shade(hex, f) {
    const n = parseInt(String(hex).replace("#", ""), 16); if (isNaN(n)) return hex;
    const ch = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
    return "#" + [ch(n >> 16 & 255), ch(n >> 8 & 255), ch(n & 255)].map((v) => v.toString(16).padStart(2, "0")).join("");
  }
  function applyTheme() {
    const a = (S.theme && /^#[0-9a-f]{6}$/i.test(S.theme.a) && S.theme.a) || "#1787b4";
    const b = (S.theme && /^#[0-9a-f]{6}$/i.test(S.theme.b) && S.theme.b) || "#ffffff";
    const r = document.documentElement.style;
    r.setProperty("--a", a); r.setProperty("--a-deep", shade(a, 0.78)); r.setProperty("--b", b);
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = a;
  }
  // Look & style (Cutroom › Webpage › Look & style): slant, shadow depth, corners, heading font, dark and accent colours
  const FONTS = { "Chakra Petch": "", "Barlow Condensed": "Barlow+Condensed:ital,wght@0,700;1,700", "Oswald": "Oswald:wght@700", "Russo One": "Russo+One",
    "Orbitron": "Orbitron:wght@800", "Bangers": "Bangers", "Exo 2": "Exo+2:ital,wght@0,800;1,800", "Bebas Neue": "Bebas+Neue" };
  let slantK = 1;
  function applyStyle() {
    const st = S.style || {}, r = document.documentElement;
    const pct = (v) => { const n = Number(v); return v === "" || v == null || !isFinite(n) ? 1 : Math.max(0, Math.min(200, n)) / 100; };
    slantK = pct(st.slant);
    r.style.setProperty("--slant", slantK); r.style.setProperty("--depth", pct(st.depth));
    r.dataset.corners = st.corners === "soft" ? "soft" : "square";
    if (st.italic === false) r.dataset.upright = "1"; else delete r.dataset.upright;
    const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v || "") ? v : "");
    if (hex(st.ink)) r.style.setProperty("--ink", st.ink); else r.style.removeProperty("--ink");
    if (hex(st.accent)) r.style.setProperty("--neon-p", st.accent); else r.style.removeProperty("--neon-p");
    const f = st.font in FONTS ? st.font : "Chakra Petch", id = "font-" + f.replace(/\W/g, "");
    if (FONTS[f] && !document.getElementById(id)) {
      const l = document.createElement("link"); l.id = id; l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=" + FONTS[f] + "&display=swap"; document.head.appendChild(l);
    }
    r.style.setProperty("--display", `"${f}",ui-sans-serif,system-ui,sans-serif`);
  }

  // ---------------------------------------------------------------- links
  const LINKS = [["discord", "Discord", "#5865f2"], ["twitch", "Twitch", "#9146ff"], ["youtube", "YouTube", "#ff0000"], ["patreon", "Patreon", "#ff424d"],
    ["kofi", "Ko-fi", "#29abe0"], ["merch", "Merch", "#1787b4"], ["tiktok", "TikTok", "#111"], ["instagram", "Instagram", "#d62976"], ["x", "X", "#111"]];
  function discordUrl() { return safeUrl(S.links && S.links.discord) || (S._widget && safeUrl(S._widget.instant_invite)) || ""; }
  function linkChips() {
    return LINKS.map(([k, label, color]) => {
      const url = k === "discord" ? discordUrl() : safeUrl(S.links && S.links[k]);
      if (!url) return "";
      return `<a class="lchip${k === "discord" ? " discord" : ""}" href="${esc(url)}" target="_blank" rel="noopener"><i style="background:${color}"></i>${label}</a>`;
    }).join("");
  }
  function setDiscordButtons() {
    const url = discordUrl();
    ["topDiscord", "dcJoin"].forEach((id) => { const a = $(id); if (!a) return; if (url) { a.href = url; a.hidden = false; } else a.hidden = true; });
  }

  // ---------------------------------------------------------------- the three panels
  const stage = $("top");
  const panels = { hub: $("hub"), discord: $("discord"), schedule: $("schedule") };
  let openKey = "", d1 = 0, d2 = 0, anim = 0;
  const wide = () => matchMedia("(min-width:860px)").matches;
  function geometry() {
    const W = stage.clientWidth, H = stage.clientHeight;
    const s = Math.round(Math.min(110, H * 0.12) * slantK);      // half the slant of each line (Look & style › Slant)
    const c = Math.round(Math.max(76, Math.min(120, W * 0.085)));   // width of a closed strip
    return { W, H, s, c };
  }
  let hoverKey = "";
  function targets(key, g, hover) {
    const { W, s, c } = g;
    if (key === "hub") { const b = W - c - s; return [b - c, b]; }
    if (key === "discord") return [c + s, W - c - s];
    if (key === "schedule") { const a = c + s; return [a, a + c]; }
    const n = W * 0.07;                 // nothing open: the panel under the mouse leans out a little
    if (hover === "hub") return [W / 3 + n, (2 * W) / 3 + n * 0.45];
    if (hover === "discord") return [W / 3 - n * 0.6, (2 * W) / 3 + n * 0.6];
    if (hover === "schedule") return [W / 3 - n * 0.45, (2 * W) / 3 - n];
    return [W / 3, (2 * W) / 3];
  }
  function paint() {
    const g = geometry(), { W, s } = g, gap = 3;
    // --x/--w: the part of a panel clear of both slanted lines (for its content);
    // --hx/--hw: the panel at mid-height (a closed strip's label is centred there)
    const set = (el, clip, x, w, hx, hw) => { const st = el.style; st.setProperty("--clip", clip); st.setProperty("--x", x + "px"); st.setProperty("--w", Math.max(0, w) + "px");
      st.setProperty("--hx", hx + "px"); st.setProperty("--hw", Math.max(0, hw) + "px"); };
    set(panels.hub, `polygon(0 0,${d1 + s - gap}px 0,${d1 - s - gap}px 100%,0 100%)`, 0, d1 - s - gap, 0, d1 - gap);
    set(panels.discord, `polygon(${d1 + s + gap}px 0,${d2 + s - gap}px 0,${d2 - s - gap}px 100%,${d1 - s + gap}px 100%)`, d1 + s + gap, d2 - d1 - 2 * s - 2 * gap, d1 + gap, d2 - d1 - 2 * gap);
    set(panels.schedule, `polygon(${d2 + s + gap}px 0,${W}px 0,${W}px 100%,${d2 - s + gap}px 100%)`, d2 + s + gap, W - d2 - s - gap, d2 + gap, W - d2 - gap);
  }
  // open/close: quick start, soft settle with a slight overshoot. Hover: shorter and calmer.
  const easeOpen = (x) => { const c1 = 0.7, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const easeHover = (x) => 1 - Math.pow(1 - x, 3);
  function layout(animate, kind) {
    if (!wide()) { Object.values(panels).forEach((p) => { p.style.removeProperty("--clip"); }); return; }
    const g = geometry(), [t1, t2] = targets(openKey, g, hoverKey);
    cancelAnimationFrame(anim);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate || reduce || !d2) { d1 = t1; d2 = t2; paint(); stage.classList.remove("moving"); return; }
    const hover = kind === "hover", f1 = d1, f2 = d2, t0 = performance.now(), dur = hover ? 420 : 820, ease = hover ? easeHover : easeOpen;
    if (!hover) stage.classList.add("moving");
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = ease(k);
      d1 = f1 + (t1 - f1) * e; d2 = f2 + (t2 - f2) * e; paint();
      if (k < 1) anim = requestAnimationFrame(step); else stage.classList.remove("moving");
    };
    anim = requestAnimationFrame(step);
  }
  function stagger(p) {           // the opened panel's blocks slide in from the right, one after another
    const kids = [...p.querySelectorAll(".p3-scroll > :not(.p3-close)")];
    kids.forEach((el, i) => el.style.setProperty("--i", i));
    p.classList.remove("enter"); void p.offsetWidth; p.classList.add("enter");
  }
  const ORDER = ["hub", "discord", "schedule"];
  function openPanel(key, scroll) {
    const phone = !wide();
    let dir = "";
    if (phone) {                       // phones: one panel is always open; tabs and swipes move between them
      if (!panels[key]) return;
      dir = ORDER.indexOf(key) >= ORDER.indexOf(openKey) ? "r" : "l";
      if (key === openKey) dir = "";
      openKey = key;
    } else openKey = key && openKey !== key ? key : (key && scroll ? key : "");
    hoverKey = "";
    stage.classList.toggle("has-open", !!openKey);
    for (const [k, p] of Object.entries(panels)) {
      const on = k === openKey;
      p.classList.toggle("open", on);
      if (on && dir) p.dataset.slide = dir; else delete p.dataset.slide;
      if (on && !phone) stagger(p); else p.classList.remove("enter");
      p.querySelector(".p3-head").setAttribute("aria-expanded", on ? "true" : "false");
      p.querySelector(".p3-body").setAttribute("aria-hidden", on ? "false" : "true");
    }
    document.querySelectorAll(".mainnav a[data-open]").forEach((a) => a.classList.toggle("on", a.dataset.open === openKey));
    document.querySelectorAll("#p3tabs [data-tab]").forEach((t) => t.setAttribute("aria-selected", t.dataset.tab === openKey ? "true" : "false"));
    layout(true);
    if (openKey === "schedule") replayCascade();
    if (scroll) stage.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function ensurePhonePanel() { if (!wide() && !openKey) openPanel("schedule"); }
  document.querySelectorAll("#p3tabs [data-tab]").forEach((t) => t.addEventListener("click", () => openPanel(t.dataset.tab)));
  let swX = 0, swY = 0;
  stage.addEventListener("touchstart", (e) => { const t = e.changedTouches[0]; swX = t.clientX; swY = t.clientY; }, { passive: true });
  stage.addEventListener("touchend", (e) => {
    if (wide()) return;
    const t = e.changedTouches[0], dx = t.clientX - swX, dy = t.clientY - swY;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.8 || e.target.closest("input,select,.swatches,.chips,.week,.shelves")) return;
    const next = ORDER[ORDER.indexOf(openKey) + (dx < 0 ? 1 : -1)];
    if (next) openPanel(next);
  }, { passive: true });
  const canHover = () => matchMedia("(hover: hover) and (pointer: fine)").matches;
  Object.entries(panels).forEach(([k, p]) => {
    p.addEventListener("pointerenter", () => { if (!openKey && wide() && canHover() && hoverKey !== k) { hoverKey = k; layout(true, "hover"); } });
  });
  stage.addEventListener("pointerleave", () => { if (!openKey && hoverKey) { hoverKey = ""; layout(true, "hover"); } });
  Object.entries(panels).forEach(([k, p]) => {
    p.querySelector(".p3-head").addEventListener("click", () => openPanel(k));
    const close = document.createElement("button");
    close.type = "button"; close.className = "p3-close"; close.textContent = "Close ✕";
    close.addEventListener("click", () => openPanel(""));
    p.querySelector(".p3-scroll").prepend(close);
  });
  document.querySelectorAll("[data-open]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); openPanel(a.dataset.open, true); }));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && openKey) openPanel(""); });
  addEventListener("resize", () => { ensurePhonePanel(); layout(false); });

  // ---------------------------------------------------------------- hub
  const HATS = ["none", "crown", "cap", "beanie", "halo", "horns", "headphones"];
  const COLORS = ["#1787b4", "#ff4fa3", "#3ee6ff", "#ffcc33", "#7ad35a", "#9a6bff", "#ff6b3d", "#f2f2f2"];
  const me = { color: COLORS[0], hat: "crown", name: "" };
  function hatSvg(h) {
    switch (h) {
      case "crown": return '<path d="M52 40 l8 -18 l10 12 l10 -16 l10 16 l10 -12 l8 18 z" fill="#ffcc33" stroke="#0b2533" stroke-width="3" stroke-linejoin="round"/>';
      case "cap": return '<path d="M48 44 q32 -34 64 0 z" fill="#ff4fa3" stroke="#0b2533" stroke-width="3"/><path d="M104 44 h24" stroke="#0b2533" stroke-width="5" stroke-linecap="round"/>';
      case "beanie": return '<path d="M48 46 q32 -40 64 0 z" fill="#3ee6ff" stroke="#0b2533" stroke-width="3"/><circle cx="80" cy="16" r="6" fill="#fff" stroke="#0b2533" stroke-width="3"/>';
      case "halo": return '<ellipse cx="80" cy="18" rx="24" ry="7" fill="none" stroke="#ffcc33" stroke-width="5"/>';
      case "horns": return '<path d="M54 44 q-10 -22 4 -30 q0 16 10 24z M106 44 q10 -22 -4 -30 q0 16 -10 24z" fill="#e5302a" stroke="#0b2533" stroke-width="3"/>';
      case "headphones": return '<path d="M44 74 q0 -54 36 -54 q36 0 36 54" fill="none" stroke="#0b2533" stroke-width="6"/><rect x="36" y="68" width="14" height="24" rx="5" fill="#ff4fa3" stroke="#0b2533" stroke-width="3"/><rect x="110" y="68" width="14" height="24" rx="5" fill="#ff4fa3" stroke="#0b2533" stroke-width="3"/>';
      default: return "";
    }
  }
  // The real Spooner (Cutroom > Webpage > Hub page > Spooner shown): drawn in place of the stand-in drawing once its files load.
  const sp2 = { data: null, puppet: null, box: null, canvas: null, key: "", started: false, run: 0 };
  const spScript = (src) => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  function spBaseId() {
    const ch = sp2.data.characters || {}, want = (S.hub || {}).base;
    if (want && ch[want]) return want;
    return Object.keys(ch).find((k) => ch[k].base) || Object.keys(ch)[0];
  }
  async function spLoad() {
    if (sp2.started) return; sp2.started = true;
    const v = "?v=" + Math.floor(Date.now() / 36e5);
    try { if (!window.SpoonerPlayer) await spScript("spooners/spooner-player.js" + v); if (!window.SPOONERS_DATA) await spScript("spooners/spooners-data.js" + v); } catch (e) { return; }
    sp2.data = window.SPOONERS_DATA || null; if (!sp2.data || !window.SpoonerPlayer) return;
    await spDress(); requestAnimationFrame(spLoop);
  }
  async function spDress() {
    if (!sp2.data) return;
    const base = spBaseId(); if (!base) return;
    const def0 = sp2.data.characters[base], shells = (def0.layers || []).filter((L) => /shell/i.test(L.name || ""));
    const paint = me.color === COLORS[0] ? {} : Object.fromEntries(shells.map((L) => [L.id, { color: me.color }]));
    const key = base + "|" + JSON.stringify(paint); if (key === sp2.key) return; sp2.key = key;
    const run = ++sp2.run;
    try {
      const SP = window.SpoonerPlayer, p = await SP.loadOutfit(sp2.data, { base, equipped: [], paint }, "spooners/");
      if (run !== sp2.run) return;
      const def = p.def, clip = (def.clips || {}).idle ? "idle" : Object.keys(def.clips || {})[0], pose = SP.poseAt(def, clip, 0), W = SP.world(def, pose, null);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const L of def.layers) {
        if (L.hidden || /^hitbox$/i.test(L.name || "")) continue;
        const g = p.images[pose[L.id].img], m = W[L.id]; if (!g || !m) continue;
        const gw = g.naturalWidth || g.width, gh = g.naturalHeight || g.height; if (!gw) continue;
        const ps = L.ps || 1, w = gw * ps, h = gh * ps, ox = -(L.px || 0) * ps, oy = -(L.py || 0) * ps;
        for (const [x, y] of [[ox, oy], [ox + w, oy], [ox, oy + h], [ox + w, oy + h]]) { const X = m[0] * x + m[2] * y + m[4], Y = m[1] * x + m[3] * y + m[5]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
      }
      sp2.box = x0 > x1 ? { cx: 0, bottom: 0, w: 200, h: 200 } : { cx: (x0 + x1) / 2, bottom: y1, w: x1 - x0, h: y1 - y0 };
      sp2.puppet = p;
      if (!sp2.canvas) {
        const c = document.createElement("canvas"); c.width = 420; c.height = 420; c.style.cssText = "width:190px;height:190px;cursor:pointer"; c.setAttribute("role", "img");
        c.addEventListener("click", () => { if (sp2.puppet && sp2.puppet.has("cheer")) sp2.puppet.play("cheer", { restart: true }); });
        sp2.canvas = c; $("spStage").innerHTML = ""; $("spStage").appendChild(c); $("spStage").style.placeItems = "center";
        const hats = $("spHats").closest(".ctl"); if (hats) hats.style.display = "none";          // the stand-in's hats: the real ones are in the Hub shop
        if (!shells.length) { const cols = $("spColors").closest(".ctl"); if (cols) cols.style.display = "none"; }
      }
      sp2.canvas.setAttribute("aria-label", (me.name.trim() || "Spooner") + ", your Spooner");
    } catch (e) { console.warn("Spooner didn't load", e); }
  }
  let sp2Last = 0;
  function spLoop(t) {
    requestAnimationFrame(spLoop);
    const c = sp2.canvas;
    if (!sp2.puppet || !c || document.hidden || !c.offsetParent) { sp2Last = t; return; }
    const dt = Math.min(.05, (t - (sp2Last || t)) / 1000); sp2Last = t;
    sp2.puppet.update(dt);
    const x = c.getContext("2d"), b = sp2.box, k = Math.min((c.height - 50) / Math.max(1, b.h), (c.width - 40) / Math.max(1, b.w));
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
    sp2.puppet.draw(x, c.width / 2 - b.cx * k, c.height - 16 - b.bottom * k, k, false);
  }
  function drawSpooner() {
    if (sp2.canvas) { spDress(); return; }
    spLoad();
    const name = me.name.trim() || "Spooner";
    $("spStage").innerHTML = `<svg viewBox="0 0 160 180" role="img" aria-label="${esc(name)}, a Spooner with a ${esc(me.hat)} hat">
      <ellipse cx="80" cy="168" rx="40" ry="7" fill="rgba(0,0,0,.35)"/>
      <path d="M40 160 q-6 -70 40 -112 q46 42 40 112 z" fill="${me.color}" stroke="#0b2533" stroke-width="4" stroke-linejoin="round"/>
      <ellipse cx="66" cy="98" rx="8" ry="10" fill="#fff" stroke="#0b2533" stroke-width="3"/><ellipse cx="94" cy="98" rx="8" ry="10" fill="#fff" stroke="#0b2533" stroke-width="3"/>
      <circle cx="68" cy="100" r="4" fill="#0b2533"/><circle cx="96" cy="100" r="4" fill="#0b2533"/>
      <path d="M68 122 q12 10 24 0" fill="none" stroke="#0b2533" stroke-width="3" stroke-linecap="round"/>
      <g transform="translate(0,${me.hat === "headphones" ? 12 : 4})">${hatSvg(me.hat)}</g>
    </svg><div style="margin-top:6px;font:700 13px/1 var(--mono);background:#0b2533;color:#fff;padding:5px 9px;border-radius:5px">${esc(name)}</div>`;
    $("spStage").style.display = "grid";
  }
  function renderHub() {
    const sp = S.spooners || {};
    $("spStatus").textContent = sp.status || "In development";
    $("spBlurb").textContent = sp.blurb || "";
    $("spFeatures").innerHTML = (sp.features || []).map((f, i) => `<li><span class="fi">${String(i + 1).padStart(2, "0")}</span><div><b>${esc(f.name)}</b><span>${esc(f.text)}</span></div></li>`).join("");
    $("hubTeaser").textContent = sp.teaser || "Make your Spooner, shop and raid online.";
    if (!$("spColors").children.length) {
      $("spColors").innerHTML = COLORS.map((c) => `<button type="button" style="background:${c}" aria-label="Colour ${c}" aria-pressed="${c === me.color}" data-c="${c}"></button>`).join("");
      $("spHats").innerHTML = HATS.map((h) => `<button type="button" aria-pressed="${h === me.hat}" data-h="${h}">${h}</button>`).join("");
      $("spColors").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; me.color = b.dataset.c; $("spColors").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); drawSpooner(); });
      $("spHats").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; me.hat = b.dataset.h; $("spHats").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); drawSpooner(); });
      $("spName").addEventListener("input", () => { me.name = $("spName").value; drawSpooner(); });
    }
    drawSpooner();
    renderHubMenu();
    const shop = (sp.shop && sp.shop.length ? sp.shop : [
      { icon: "🛡️", name: "Knight skin", price: "500 spoons" }, { icon: "🤖", name: "Mech skin", price: "750 spoons" },
      { icon: "👑", name: "Gold crown", price: "300 spoons" }, { icon: "🎧", name: "Neon headphones", price: "200 spoons" },
      { icon: "💃", name: "Victory dance", price: "150 spoons" }, { icon: "✨", name: "Name glow", price: "250 spoons" },
      { icon: "⚔️", name: "Raid banner", price: "400 spoons" }, { icon: "🥄", name: "Golden spoon", price: "1000 spoons" }]);
    $("shopGrid").innerHTML = shop.map((it) => `<div class="item"><div class="ico" aria-hidden="true">${esc(it.icon || "🥄")}</div><b>${esc(it.name)}</b><span>${esc(it.price || "")}</span></div>`).join("");
  }

  // mini hub: same menu entries as hub.html (Cutroom › Webpage › Spooners Hub menu)
  const HUB_ICON = {
    raids: "M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2",
    horde: "M12 3a7 7 0 00-7 7v3l2 2v3h3v-2h4v2h3v-3l2-2v-3a7 7 0 00-7-7zM9 11h.01M15 11h.01",
    character: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0",
    shop: "M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2",
    loot: "M3 10h18v10H3zM3 10l2-5h14l2 5M12 10v4M10 14h4",
    link: "M10 14a4 4 0 005.66 0l3-3a4 4 0 00-5.66-5.66l-1 1M14 10a4 4 0 00-5.66 0l-3 3a4 4 0 005.66 5.66l1-1",
    discord: "M4 5h16v11H9l-5 4z",
    schedule: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  };
  const HUB_DEFAULT = [
    { key: "raids", name: "RAIDS", tag: "Live", kicker: "TEAM UP IN CHAT", desc: "Join the stream raid and fight the boss together with chat commands. Beat it and everyone gets 3 big chests of coins." },
    { key: "horde", name: "HORDE", tag: "Live", kicker: "SURVIVE THE WAVES", desc: "Robot waves grow every round. Survive every third wave and everyone still standing gets a big chest of coins." },
    { key: "character", name: "CHARACTER", tag: "", kicker: "BUILD YOUR SPOONER", desc: "Pick what your Spooner wears and colour it. Save, and your stream avatar wears it too." },
    { key: "shop", name: "SHOP", tag: "Coins", kicker: "SPEND YOUR COINS", desc: "Buy colours, add-ons and companions. Each cosmetic levels up to 10, and every level raises your Aura." },
    { key: "loot", name: "LOOT", tag: "", kicker: "RAID REWARDS", desc: "Every boss you help beat drops 3 big chests of coins. Sign in to collect them." },
    { key: "link", name: "LINK CHAT", tag: "YT · TW", kicker: "YOUTUBE & TWITCH", desc: "Played raids from YouTube or Twitch chat? Get a code in the Hub and type it in chat. Your coins from that name become yours." },
    { key: "discord", name: "DISCORD", tag: "", kicker: "ONIONS SPOON ALLIANCE", desc: "Hang out with the community, watch streams and catch raid alerts." },
    { key: "schedule", name: "SCHEDULE", tag: "", kicker: "NEXT STREAM", desc: "See when the next stream and raid go live." },
  ];
  let hubSel = 0;
  const hubEntries = () => { const e = S.hub && Array.isArray(S.hub.entries) && S.hub.entries.length ? S.hub.entries : HUB_DEFAULT; return e.filter((x) => x.show !== false); };
  function renderHubMenu() {
    const ents = hubEntries(); if (hubSel >= ents.length) hubSel = 0;
    $("hMenu").innerHTML = ents.map((e, i) => `<button class="hmb" type="button" data-i="${i}" aria-pressed="${i === hubSel}">` +
      `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${HUB_ICON[e.key] || HUB_ICON.raids}"/></svg>` +
      `<span class="nm">${esc(e.name)}</span><span class="tg">${esc(e.tag || "")}</span></button>`).join("");
    renderHubDetail();
  }
  function renderHubDetail() {
    const e = hubEntries()[hubSel]; if (!e) return;
    const fact = (k, v) => `<div class="hfact"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`;
    const r = S.raids || {}, dc = discordUrl();
    let facts = "", cta = `<a class="hcta" href="hub.html#${esc(e.key)}"><span>Open in the Hub</span><b aria-hidden="true">→</b></a>`;
    if (e.key === "raids") { facts = fact("When", r.when || "Weekends on Discord") + (r.modes || []).slice(0, 4).map((m) => fact("Mode", m.name)).join("") + fact("Victory reward", "3 big chests each"); if (dc) cta = `<a class="hcta" href="${esc(dc)}" target="_blank" rel="noopener"><span>Join the raid</span><b aria-hidden="true">→</b></a>`; }
    else if (e.key === "horde") { facts = fact("When", r.when || "Weekends on Discord") + fact("Waves", "Bigger every round") + fact("Commands", "!shoot · !slash · !grenade") + fact("Every 3rd wave", "1 big chest each"); if (dc) cta = `<a class="hcta" href="${esc(dc)}" target="_blank" rel="noopener"><span>Join the raid</span><b aria-hidden="true">→</b></a>`; }
    else if (e.key === "discord") { facts = fact("Server", S.community || "OnionS Spoon Alliance") + ((S.discord || {}).voiceChannel ? fact("Raid voice channel", S.discord.voiceChannel) : ""); if (dc) cta = `<a class="hcta" href="${esc(dc)}" target="_blank" rel="noopener"><span>Open Discord</span><b aria-hidden="true">→</b></a>`; }
    else if (e.key === "schedule") { facts = slotsLive().slice().sort((a, b) => a.day - b.day || toMin(a.start) - toMin(b.start)).slice(0, 5).map((s) => fact(`${DAYS[s.day]} ${fmt(s.start)}`, s.game || "TBA")).join("") || fact("Schedule", "Coming soon"); cta = `<a class="hcta" href="#schedule" data-open="schedule"><span>Full schedule</span><b aria-hidden="true">→</b></a>`; }
    $("hDetail").innerHTML = `<div class="kick">${esc(e.kicker || "")}</div><h3>${esc(e.name)}</h3><div class="bubble">${esc(e.desc || "")}</div>` +
      (facts ? `<div class="hfacts">${facts}</div>` : "") + cta;
    const so = $("hDetail").querySelector("[data-open]");
    if (so) so.addEventListener("click", (ev) => { ev.preventDefault(); openPanel("schedule"); });
  }
  $("hMenu").addEventListener("click", (ev) => { const b = ev.target.closest(".hmb"); if (!b) return; hubSel = +b.dataset.i; renderHubMenu(); });
  $("hMenu").addEventListener("mouseover", (ev) => {
    const b = ev.target.closest(".hmb"); if (!b || +b.dataset.i === hubSel || !matchMedia("(hover:hover)").matches) return;
    hubSel = +b.dataset.i; [...$("hMenu").children].forEach((x, i) => x.setAttribute("aria-pressed", i === hubSel)); renderHubDetail();
  });
  $("spName").addEventListener("input", () => { $("hPlateName").textContent = ($("spName").value.trim() || "Guest").toUpperCase(); });

  // ---------------------------------------------------------------- discord
  function renderDiscord() {
    const dc = S.discord || {};
    $("dcServer").textContent = S.community || "OnionS Spoon Alliance";
    const r = S.raids || {};
    $("raidWhen").textContent = r.when || "";
    $("raidWhen").hidden = !r.when;
    $("raidHow").textContent = r.how || "";
    $("raidModes").innerHTML = (r.modes || []).map((m) => `<div class="raid">${m.image ? `<img src="${esc(m.image)}" alt="" loading="lazy">` : ""}<div class="rb"><h4>${esc(m.name)}</h4><p>${esc(m.text)}</p></div></div>`).join("");
    $("dcTeaser").textContent = r.when ? `Raids & Horde Mode · ${r.when}` : "Raids, Horde Mode and the OnionS Spoon Alliance.";
    const w = S._widget;
    const box = $("dcLive");
    if (w && typeof w.presence_count === "number") {
      const faces = (w.members || []).slice(0, 14).map((m) => `<img src="${esc(safeUrl(m.avatar_url))}" alt="" title="${esc(m.username)}" loading="lazy">`).join("");
      box.innerHTML = `<div class="online"><span class="dot"></span>${w.presence_count} Spooners online now</div><div class="avatars">${faces}</div>` +
        (dc.voiceChannel ? `<p class="small" style="color:#e2f4fb">Raids happen in the <b>${esc(dc.voiceChannel)}</b> voice channel.</p>` : "");
      box.hidden = false;
    } else box.hidden = true;
    setDiscordButtons();
  }
  async function loadWidget() {
    const id = S.discord && String(S.discord.guildId || "").trim();
    if (!/^\d{5,25}$/.test(id || "")) return;
    try {
      const r = await fetch(`https://discord.com/api/guilds/${id}/widget.json`, { cache: "no-store" });
      if (!r.ok) return;           // 403 = Server Widget is turned off in Discord
      S._widget = await r.json();
      renderDiscord(); renderLinks();
    } catch (e) { /* offline or blocked: the page works without it */ }
  }

  // ---------------------------------------------------------------- schedule
  function platTags(p) {
    if (p === "Both") return '<span class="tag tw">Twitch</span><span class="tag yt">YouTube</span>';
    if (p === "Twitch") return '<span class="tag tw">Twitch</span>';
    if (p === "YouTube") return '<span class="tag yt">YouTube</span>';
    if (p === "Discord") return '<span class="tag dc">Discord</span>';
    return "";
  }
  function fmtTags(f) { return f === "Both" ? '<span class="tag">Landscape</span><span class="tag">Vertical</span>' : f ? `<span class="tag">${esc(f)}</span>` : ""; }
  // Automatic raids (Cutroom › Webpage › Schedule): the Spoon Raid lobby runs by itself on these days, a raid every N minutes
  function autoRaidOn(i) {
    const a = S.autoRaids || {}; if (!a.on) return false;
    const want = String(a.days || "").toLowerCase();
    return DAYS.some((d, k) => k === i && want.includes(d.toLowerCase()));
  }
  function autoRaidSlot(i, lbl) {
    if (!autoRaidOn(i)) return "";
    const a = S.autoRaids || {}, url = safeUrl(S.links && S.links.discord);
    const when = a.from && a.to ? `${fmt(a.from)} – ${fmt(a.to)} ${esc(lbl)}` : "All day";
    return `<div class="slot confirmed auto-raid"><span class="slot-time">${when}</span><span class="slot-game">⚔ Automatic raids${a.every ? ` · every ${esc(a.every)} min` : ""}</span>` +
      `<div class="tags"><span class="tag">Discord</span></div><span class="slot-notes">${esc(a.where || "In the Discord")}${url ? ` · <a href="${esc(url)}" target="_blank" rel="noopener">join</a>` : ""}</span></div>`;
  }
  function renderSchedule() {
    const lbl = S.tzLabel || "CT", w = wall(new Date()), dates = weekDates();
    $("weekNote").textContent = S.weekNote || ""; $("weekNote").hidden = !S.weekNote;
    $("week").innerHTML = DAYS.map((d, i) => {
      const ss = schedule().filter((s) => +s.day === i).sort((a, b) => toMin(a.start) - toMin(b.start));
      const dt = dates[i].toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
      return `<div class="day${i === w.day ? " today" : ""}"><div class="day-h"><span class="day-name">${d}</span>${i === w.day ? '<span class="today-tag">TODAY</span>' : `<span class="day-date">${dt}</span>`}</div>` +
        (ss.length ? ss.map((s) => `<div class="slot ${esc(s.status)}"><span class="slot-time">${fmt(s.start)}${s.end ? " – " + fmt(s.end) : ""} ${esc(lbl)}</span>` +
          `<span class="slot-game">${esc(s.game || "TBA")}</span><div class="tags">${platTags(s.platform)}${fmtTags(s.format)}${s.status === "tentative" ? '<span class="tag st">Maybe</span>' : s.status === "cancelled" ? '<span class="tag">Cancelled</span>' : ""}</div>` +
          (s.notes ? `<span class="slot-notes">${esc(s.notes)}</span>` : "") + "</div>").join("") : (autoRaidOn(i) ? "" : '<span class="offday">No stream</span>')) + autoRaidSlot(i, lbl) + "</div>";
    }).join("");
    renderCascade(lbl, w, dates);
    $("shelves").innerHTML = SHELVES.map((st) => {
      const mine = (S.games || []).filter((g) => g.status === st);
      const seen = st === "Now playing" && (S.auto || {}).games !== false ? ((A && A.games) || []) : [];     // games you went live with lately (Cutroom fills these in)
      const gs = mine.concat(seen.filter((g) => g && g.name && !(S.games || []).some((x) => String(x.name || "").toLowerCase() === String(g.name).toLowerCase()))
        .map((g) => ({ name: g.name, notes: g.last ? "Last streamed " + monthDay(g.last) : "" })));
      return `<div class="shelf"><div class="shelf-h"><span>${st}</span><span>${gs.length}</span></div>` +
        (gs.length ? gs.map((g) => `<div class="game"><b>${esc(g.name)}</b>${g.notes ? `<span>${esc(g.notes)}</span>` : ""}</div>`).join("") : '<span class="small">Nothing here yet</span>') + "</div>";
    }).join("");
    const pt = S.patreon || {}, purl = safeUrl(S.links && S.links.patreon);
    $("patreonView").innerHTML = `<div class="patreon"><div class="patreon-hero"><h3>Patreon</h3><p>${esc(pt.blurb || "")}</p>` +
      (purl ? `<a class="btn btn-patreon" href="${esc(purl)}" target="_blank" rel="noopener">Join on Patreon</a>` : "") + "</div>" +
      `<div class="tiers">${(pt.tiers || []).map((t) => `<div class="tier"><b>${esc(t.name)}</b>${t.price ? `<span class="price">${esc(t.price)}</span>` : ""}<p>${esc(t.perks)}</p></div>`).join("")}</div></div>`;
    $("tzNote").textContent = `All times are ${lbl} (${tz().replace("_", " ")}).`;
    renderNext();
  }
  // Each stream is a window, cascading down and to the right from today. Click a title bar to open that window.
  let activeWin = "";
  function renderCascade(lbl, w, dates) {
    const order = (s) => ((+s.day - w.day + 7) % 7) * 1440 + toMin(s.start);
    const list = schedule().filter((s) => s.day >= 0 && s.day <= 6).slice().sort((a, b) => order(a) - order(b));
    const nx = nextStream();
    if (!list.some((s) => s.id === activeWin)) activeWin = (nx && nx.s.id) || (list[0] && list[0].id) || "";
    const box = $("cascade");
    box.style.setProperty("--n", Math.max(1, list.length));
    box.innerHTML = list.length ? list.map((s, i) => {
      const ahead = (+s.day - w.day + 7) % 7;      // the coming date for this stream, so past days show next week's date
      const dt = new Date(dates[w.day].getTime() + ahead * 86400000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
      const live = nx && nx.live && nx.s === s, on = s.id === activeWin;
      const badge = live ? '<span class="win-badge live">LIVE</span>' : +s.day === w.day ? '<span class="win-badge">TODAY</span>' :
        s.status === "tentative" ? '<span class="win-badge maybe">MAYBE</span>' : s.status === "cancelled" ? '<span class="win-badge off">CANCELLED</span>' : "";
      return `<article class="win ${esc(s.status)}${on ? " front" : ""}" style="--i:${i}" data-id="${esc(s.id)}">` +
        `<button type="button" class="win-bar" aria-expanded="${on}"><span class="win-dots" aria-hidden="true"><i></i><i></i><i></i></span>` +
        `<span class="win-day">${DAYS[s.day]} · ${dt}</span><span class="win-title">${esc(s.game || "TBA")}</span>${badge}` +
        `<span class="win-time">${fmt(s.start)}${s.end ? " – " + fmt(s.end) : ""} ${esc(lbl)}</span></button>` +
        `<div class="win-body"><div class="win-in"><div class="win-game">${esc(s.game || "TBA")}</div>` +
        `<div class="tags">${platTags(s.platform)}${fmtTags(s.format)}${s.discord ? '<span class="tag dc">Discord event</span>' : ""}</div>` +
        (s.notes ? `<p class="win-notes">${esc(s.notes)}</p>` : "") +
        (s.link ? `<p class="win-notes"><a href="${esc(s.link)}" target="_blank" rel="noopener">Open the event in Discord ↗</a></p>` : "") +
        `<p class="win-when">${DAYS_LONG[s.day]}, ${fmt(s.start)}${s.end ? " to " + fmt(s.end) : ""} ${esc(lbl)}</p></div></div></article>`;
    }).join("") : '<p class="offday">No streams this week yet.</p>';
    const busy = new Set(list.map((s) => +s.day));
    const off = DAYS.filter((_, i) => !busy.has(i));
    $("offDays").textContent = off.length && list.length ? `No stream: ${off.join(" · ")}` : "";
  }
  function replayCascade() {
    const box = $("cascade"); box.classList.remove("play"); void box.offsetWidth; box.classList.add("play");
  }
  $("cascade").addEventListener("click", (e) => {
    const bar = e.target.closest(".win-bar"); if (!bar) return;
    const win = bar.parentElement; activeWin = win.dataset.id;
    $("cascade").querySelectorAll(".win").forEach((x) => { const on = x === win; x.classList.toggle("front", on); x.querySelector(".win-bar").setAttribute("aria-expanded", on); });
  });
  document.querySelector("#view-week .viewtoggle").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-mode]"); if (!b) return;
    const grid = b.dataset.mode === "grid";
    document.querySelectorAll("#view-week .viewtoggle button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    $("week").hidden = !grid; $("cascade").hidden = grid; $("offDays").hidden = grid;
    if (!grid) replayCascade();
  });
  function renderNext() {
    const nx = nextStream(), lbl = S.tzLabel || "CT", card = $("nextCard");
    if (!nx) { card.innerHTML = '<span class="onair">NO STREAMS SET</span><div class="next-game">Check back soon</div>'; $("schedTeaser").textContent = "New schedule coming soon"; return; }
    const s = nx.s;
    const plat = s.platform === "Both" ? "Twitch + YouTube" : s.platform || "";
    let cd = "";
    if (!nx.live) {
      const left = Math.max(0, Math.floor((nx.at.getTime() - Date.now()) / 1000));
      const parts = [[Math.floor(left / 86400), "days"], [Math.floor(left % 86400 / 3600), "hrs"], [Math.floor(left % 3600 / 60), "min"], [left % 60, "sec"]];
      cd = `<div class="countdown">${parts.map(([v, u]) => `<div><b>${String(v).padStart(2, "0")}</b><span>${u}</span></div>`).join("")}</div>`;
    }
    let local = "";
    if (nx.at) {
      const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (mine && mine !== tz()) local = ` · ${nx.at.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })} your time`;
    }
    card.innerHTML = `<span class="onair${nx.live ? " live" : ""}">${nx.live ? "● LIVE NOW" : "NEXT STREAM"}</span>` +
      `<div class="next-game">${esc(s.game || "TBA")}</div><div class="next-meta">${nx.title ? esc(nx.title) + "<br>" : ""}${DAYS_LONG[s.day]}${s.start ? " · " + fmt(s.start) : ""}${s.end ? " – " + fmt(s.end) : ""} ${s.start ? esc(lbl) : ""}${esc(local)}<br>${esc(plat)}</div>${cd}` +
      (nx.live ? `<div class="row"><a class="btn btn-a" href="#watch">Watch now</a></div>` : "");
    $("schedTeaser").textContent = nx.live ? `Live now: ${s.game || ""}` : `Next: ${DAYS[s.day]} ${fmt(s.start)} ${lbl} · ${s.game || "TBA"}`;
  }
  document.querySelector("#schedule .tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]"); if (!b) return;
    document.querySelectorAll("#schedule .tabs button").forEach((x) => x.setAttribute("aria-selected", x === b));
    ["week", "games", "patreon"].forEach((v) => { $("view-" + v).hidden = v !== b.dataset.view; });
  });

  // calendar file: one weekly repeating event per stream
  function ics() {
    const pad = (n) => String(n).padStart(2, "0");
    const now = new Date(), w = wall(now);
    const base = Date.UTC(w.y, w.m - 1, w.d);
    const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//flapvsjack//schedule//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:" + (S.channel || "Stream") + " streams",
      "BEGIN:VTIMEZONE", "TZID:America/Chicago", "BEGIN:DAYLIGHT", "TZOFFSETFROM:-0600", "TZOFFSETTO:-0500", "TZNAME:CDT", "DTSTART:19700308T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU", "END:DAYLIGHT",
      "BEGIN:STANDARD", "TZOFFSETFROM:-0500", "TZOFFSETTO:-0600", "TZNAME:CST", "DTSTART:19701101T020000", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU", "END:STANDARD", "END:VTIMEZONE"];
    const tzid = tz() === "America/Chicago" ? "America/Chicago" : tz();
    const link = safeUrl(S.links && S.links.twitch) || safeUrl(S.links && S.links.youtube) || location.href;
    for (const s of slotsLive()) {
      const ahead = s.date ? Math.max(0, daysUntil(s.date, w)) : (s.day - w.day + 7) % 7;   // this week's one, then every week (a Discord event: once)
      const d = new Date(base + ahead * 86400000);
      const ymd = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
      const st = toMin(s.start), en0 = toMin(s.end || s.start) || st + 120, en = en0 <= st ? en0 + 1440 : en0;
      const endDate = new Date(base + ahead * 86400000 + Math.floor(en / 1440) * 86400000);
      const ymdEnd = `${endDate.getUTCFullYear()}${pad(endDate.getUTCMonth() + 1)}${pad(endDate.getUTCDate())}`;
      const t = (m) => `${pad(Math.floor(m % 1440 / 60))}${pad(m % 60)}00`;
      const txt = (v) => String(v || "").replace(/[\\;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
      lines.push("BEGIN:VEVENT", `UID:${s.id || ymd + t(st)}-${(S.channel || "stream").replace(/\W/g, "")}@spooners`, "DTSTAMP:" + stamp,
        `DTSTART;TZID=${tzid}:${ymd}T${t(st)}`, `DTEND;TZID=${tzid}:${ymdEnd}T${t(en)}`, ...(s.date ? [] : ["RRULE:FREQ=WEEKLY"]),
        "SUMMARY:" + txt(`${S.channel || "Stream"}: ${s.game || "Live"}`), "DESCRIPTION:" + txt(`${s.platform || ""} ${s.notes || ""}`.trim() + "\n" + link),
        "URL:" + link, "STATUS:" + (s.status === "tentative" ? "TENTATIVE" : "CONFIRMED"),
        "BEGIN:VALARM", "TRIGGER:-PT15M", "ACTION:DISPLAY", "DESCRIPTION:" + txt(`${S.channel} goes live in 15 minutes`), "END:VALARM", "END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }
  $("icsBtn").addEventListener("click", () => {
    const blob = new Blob([ics()], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `${S.channel || "stream"}-schedule.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
  window.__siteIcs = () => ics();   // used by tests

  // ---------------------------------------------------------------- watch
  let playerKind = "twitch", forcePlayer = false, wasLive = null;
  // Your newest uploads, one per stream: "Title | HORIZONTAL" and "Title | VERTICAL" are the same stream (the landscape one is kept)
  function streamVids() {
    const tail = /\s*[|·\-–—]\s*(horizontal|vertical|landscape|portrait)\s*$/i, seen = new Map(), out = [];
    ((A && A.videos) || []).forEach((v) => {
      if (!v || !/^[\w-]{11}$/.test(v.id || "")) return;
      const m = String(v.title || "").match(tail), title = String(v.title || "").replace(tail, "").trim(), key = title.toLowerCase() || v.id;
      const row = Object.assign({}, v, { title: title || v.title, tall: !!(m && /vertical|portrait/i.test(m[1])) });
      if (!seen.has(key)) { seen.set(key, out.length); out.push(row); }
      else if (out[seen.get(key)].tall && !row.tall) out[seen.get(key)] = row;
    });
    return out;
  }
  function renderPlayer() {
    const box = $("player"), host = location.hostname, wv = S.watch || {};
    if (!liveNow() && !forcePlayer) {            // offline: the newest video and when the next stream is, not an empty player
      const v = (S.auto || {}).videos === false ? null : streamVids()[0], next = ($("schedTeaser") || {}).textContent || "";
      const link = safeUrl(S.links && S.links[playerKind]);
      box.innerHTML = `<div class="off"${v ? ` style="background-image:url(https://i.ytimg.com/vi/${v.id}/hqdefault.jpg)"` : ""}><div><span class="offtag">Offline right now</span>` +
        `<h3>${esc(next || "Back soon")}</h3>${v ? `<p>Latest: ${esc(v.title)}</p>` : ""}<div class="row">` +
        (v ? `<a class="btn btn-white" href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">Watch the latest video</a>` : link ? `<a class="btn btn-white" href="${esc(link)}" target="_blank" rel="noopener">Open ${playerKind === "twitch" ? "Twitch" : "YouTube"}</a>` : "") +
        `<button class="btn btn-outline-w" type="button" data-showplayer>Show the player anyway</button></div></div></div>`;
      return;
    }
    if (playerKind === "twitch") {
      const ch = String(wv.twitchChannel || "").replace(/[^\w]/g, "");
      if (ch && host) box.innerHTML = `<iframe title="Twitch player" src="https://player.twitch.tv/?channel=${ch}&parent=${encodeURIComponent(host)}&muted=true&autoplay=false" allowfullscreen></iframe>`;
      else box.innerHTML = `<div class="ph"><div><h3>Twitch</h3><p>The player shows here once the site is online.</p>${safeUrl(S.links.twitch) ? `<a class="btn btn-a" href="${esc(S.links.twitch)}" target="_blank" rel="noopener">Open Twitch</a>` : ""}</div></div>`;
    } else {
      const id = String(wv.youtubeChannelId || "").replace(/[^\w-]/g, "");
      if (id) box.innerHTML = `<iframe title="YouTube live player" src="https://www.youtube.com/embed/live_stream?channel=${id}&mute=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
      else box.innerHTML = `<div class="ph"><div><h3>YouTube</h3><p>Catch the live stream and every video on the channel.</p>${safeUrl(S.links.youtube) ? `<a class="btn btn-a" href="${esc(S.links.youtube)}" target="_blank" rel="noopener">Open YouTube</a>` : ""}</div></div>`;
    }
  }
  $("player").addEventListener("click", (e) => { if (e.target.closest("[data-showplayer]")) { forcePlayer = true; renderPlayer(); } });
  document.querySelector("#watch .tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-player]"); if (!b || b.dataset.player === playerKind) return;
    playerKind = b.dataset.player;
    document.querySelectorAll("#watch .tabs button").forEach((x) => x.setAttribute("aria-selected", x === b));
    renderPlayer();
  });

  // ---------------------------------------------------------------- community
  function renderCommunity() {
    const goalHtml = (g, autoCount, fallback, about, unit) => {     // the number is the headline; what it unlocks sits under the bar
      const cur = Math.max(0, autoCount != null ? +autoCount : +g.current || 0), tgt = Math.max(1, +g.target || 1), pct = Math.min(100, Math.round((cur / tgt) * 100));
      return `<span class="label">${esc(g.label || fallback)}</span>` +
        `<h3 class="goalbig">${about && autoCount != null ? "~" : ""}${cur.toLocaleString()} <small>/ ${tgt.toLocaleString()}${unit ? " " + esc(unit) : ""}</small></h3>` +
        `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${tgt}" aria-valuenow="${cur}"><i style="width:${pct}%"></i></div>` +
        `<div class="goalnums"><span>${pct}%</span><span>${tgt - cur > 0 ? (tgt - cur).toLocaleString() + " to go" : "Goal reached!"}</span></div>` +
        (g.reward ? `<p class="goalwin"><b>Unlocks:</b> ${esc(g.reward)}</p>` : "");
    };
    const g = S.goal || {};
    $("goalCard").hidden = g.show === false;
    const auto = g.auto && A && A.followers && A.followers.count != null;     // Cutroom keeps the follower count up to date
    const gUnit = g.auto ? (/youtube/.test(g.auto) ? "followers + subs" : "followers") : "";
    $("goalCard").innerHTML = goalHtml(g, auto ? A.followers.count : null, "Community goal", false, gUnit) +
      (g.auto && safeUrl(S.links && S.links.twitch) ? `<a class="btn btn-a" href="${esc(safeUrl(S.links.twitch))}" target="_blank" rel="noopener">Follow on Twitch</a>` : "");
    // YouTube subscriber goal (Cutroom fills the count in by itself when "Count" is YouTube subscribers)
    const yg = S.ytGoal || {};
    $("ytGoalCard").hidden = yg.show === false || !(+yg.target > 0);
    const ya = yg.auto && A && A.youtubeSubs != null ? A.youtubeSubs : null;
    $("ytGoalCard").innerHTML = goalHtml(yg, ya, "YouTube sub goal", true, "subscribers") +
      (safeUrl(S.links && S.links.youtube) ? `<a class="btn btn-a" href="${esc(safeUrl(S.links.youtube))}?sub_confirmation=1" target="_blank" rel="noopener">Subscribe on YouTube</a>` : "");
    const so = S.shoutout || {};
    $("shoutCard").hidden = so.show === false || !so.name;
    $("shoutCard").innerHTML = `<span class="label">${esc(so.title || "Spooner of the week")}</span><div class="bigname">${esc(so.name)}</div>` +
      (so.reason ? `<p style="margin:0">${esc(so.reason)}</p>` : "") +
      ((so.extra || []).length ? `<div class="extra">${so.extra.map((x) => `<span>${esc(x.label)}: <b>${esc(x.name)}</b></span>`).join("")}</div>` : "");
    const top = (S.auto || {}).top === false ? [] : ((A && A.top) || []).filter((t) => t && t.name && String(t.name).toLowerCase() !== String(S.channel || "").toLowerCase()).slice(0, 5);   // from your Spooners coins data, without you
    $("topCard").hidden = top.length < 3;                    // a board with one or two names looks empty
    $("topCard").innerHTML = `<span class="label">Top Spooners</span><h3>${esc((A && A.topBy) || "Leaders")}</h3><ol class="toplist">` +
      top.map((t) => `<li><b>${esc(t.name)}</b><span>${esc(t.stat || "")}</span></li>`).join("") + "</ol>";
    const manual = (S.clips || []).filter((c) => safeUrl(c.url)).map((c) => ({ url: safeUrl(c.url), title: c.title, note: c.note, kind: c.kind, vid: ytId(c.url) }));
    const have = new Set(manual.map((c) => c.vid).filter(Boolean));
    const vids = (S.auto || {}).videos === false ? [] : streamVids().filter((v) => !have.has(v.id));   // newest uploads, one per stream
    const clips = manual.concat(vids.map((v) => ({ url: `https://www.youtube.com/${v.short ? "shorts/" : "watch?v="}${v.id}`, title: v.title, note: v.date ? monthDay(v.date) : "", kind: v.short ? "short" : "video", vid: v.id }))).slice(0, 6);
    const KIND = { vod: "VOD", short: "Short", video: "Video", clip: "Clip" };
    $("clipsWrap").hidden = !clips.length;
    $("clips").innerHTML = clips.map((c) => `<a class="clip" href="${esc(c.url)}" target="_blank" rel="noopener"><div class="thumb${c.kind === "short" && !c.vid ? " vertical" : ""}">` +
      (c.vid ? `<img src="https://i.ytimg.com/vi/${c.vid}/mqdefault.jpg" alt="" loading="lazy"><span class="kindtag">${KIND[c.kind] || "Clip"}</span>` : esc(KIND[c.kind] || "Clip")) + "</div>" +
      `<div class="cb"><b>${esc(c.title || "Watch")}</b>${c.note ? `<span class="small">${esc(c.note)}</span>` : ""}</div></a>`).join("");
  }

  // ---------------------------------------------------------------- map + pin yourself
  const CONT = {
    "Africa": "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW",
    "Asia": "AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE",
    "Europe": "AL AD AT BY BE BA BG HR CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA GI FO IM JE GG",
    "North America": "US CA MX AG BS BB BZ CR CU DM DO SV GD GT HT HN JM NI PA KN LC VC TT PR GL BM KY AW CW",
    "South America": "AR BO BR CL CO EC GY PY PE SR UY VE GF FK",
    "Oceania": "AU NZ FJ KI MH FM NR PW PG WS SB TO TV VU GU NC PF",
    "Antarctica": "AQ",
  };
  let regionName = (c) => c;
  try { const dn = new Intl.DisplayNames(["en"], { type: "region" }); regionName = (c) => dn.of(c) || c; } catch (e) { /* old browser */ }
  const continentOf = (code) => Object.keys(CONT).find((k) => CONT[k].split(" ").includes(String(code || "").toUpperCase())) || "";
  function fillCountries(cont) {
    const codes = cont ? CONT[cont].split(" ") : Object.values(CONT).join(" ").split(" ");
    $("countryList").innerHTML = codes.map(regionName).sort().map((n) => `<option value="${esc(n)}"></option>`).join("");
  }
  function guessFromBrowser() {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const region = (navigator.language || "").split("-")[1] || "";
    let cont = continentOf(region);
    if (!cont) {
      const top = zone.split("/")[0];
      cont = { Europe: "Europe", Africa: "Africa", Asia: "Asia", Australia: "Oceania", Pacific: "Oceania", Antarctica: "Antarctica" }[top] ||
        (top === "America" ? (/Sao_Paulo|Argentina|Bogota|Lima|Santiago|Caracas|Montevideo|Asuncion|La_Paz|Guayaquil|Manaus|Recife|Fortaleza|Belem|Cayenne|Paramaribo|Guyana/.test(zone) ? "South America" : "North America") : "");
    }
    return { cont, country: region && continentOf(region) ? regionName(region) : "" };
  }
  function renderMap() {
    const m = S.map || {};
    $("mapBlurb").textContent = m.blurb || "";
    const mid = String(m.mid || "").replace(/[^\w-]/g, "");
    $("mapFrame").innerHTML = mid ? `<iframe title="Spooners map" src="https://www.google.com/maps/d/embed?mid=${mid}" loading="lazy"></iframe>` : "";
    $("mapFrame").hidden = !mid;
    const sel = $("pinContinent");
    if (!sel.options.length) {
      sel.innerHTML = '<option value="">Choose…</option>' + Object.keys(CONT).map((c) => `<option>${c}</option>`).join("");
      const g = guessFromBrowser(); if (g.cont) sel.value = g.cont; if (g.country) $("pinCountry").value = g.country;
      fillCountries(sel.value);
      sel.addEventListener("change", () => fillCountries(sel.value));
    }
    const ready = !!safeUrl(m.scriptUrl);
    let done = false; try { done = localStorage.getItem("spooner-pinned") === "1"; } catch (e) { /* storage off */ }
    $("pinSubmit").disabled = !ready;
    if (!ready) msg("Map sign-ups open soon.", "");
    else if (done) msg("You're already on the map. Thanks, Spooner!", "ok");
    loadTally();
  }
  function msg(t, cls) { const p = $("pinMsg"); p.textContent = t; p.className = "formmsg " + (cls || ""); }
  $("pinLocate").addEventListener("click", () => {
    if (!navigator.geolocation) { msg("Your browser can't share a location. Fill it in by hand.", "bad"); return; }
    msg("Finding you…", "");
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        const { latitude, longitude } = pos.coords;
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=5&addressdetails=1&accept-language=en&lat=${latitude.toFixed(2)}&lon=${longitude.toFixed(2)}`);
        const j = await r.json(), a = j.address || {}, cc = String(a.country_code || "").toUpperCase();
        const cont = continentOf(cc);
        if (cont) { $("pinContinent").value = cont; fillCountries(cont); }
        $("pinCountry").value = a.country || (cc ? regionName(cc) : "");
        $("pinState").value = a.state || a.province || a.region || a.county || "";
        msg("Filled in. Only your continent, country and state are saved.", "ok");
      } catch (e) { msg("Couldn't look up your area. Fill it in by hand.", "bad"); }
    }, () => msg("Location wasn't shared. Fill it in by hand.", "bad"), { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  });
  $("pinForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = safeUrl(S.map && S.map.scriptUrl); if (!url) return;
    const data = { name: $("pinName").value.trim().slice(0, 40), continent: $("pinContinent").value, country: $("pinCountry").value.trim().slice(0, 60), state: $("pinState").value.trim().slice(0, 60) };
    if (!data.continent || !data.country) { msg("Choose your continent and country.", "bad"); return; }
    $("pinSubmit").disabled = true; msg("Adding you…", "");
    try {
      await fetch(url, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(data) });
      try { localStorage.setItem("spooner-pinned", "1"); } catch (e2) { /* storage off */ }
      msg("You're on the list! Your pin shows up on the map soon.", "ok");
      setTimeout(loadTally, 2500);
    } catch (err) { msg("Couldn't send it. Check your connection and try again.", "bad"); }
    $("pinSubmit").disabled = false;
  });
  async function loadTally() {
    const url = safeUrl(S.map && S.map.scriptUrl); if (!url) { $("tally").hidden = true; return; }
    try {
      const r = await fetch(url + (url.includes("?") ? "&" : "?") + "action=tally", { cache: "no-store" });
      const j = await r.json();
      const rows = (j.regions || []).slice(0, 24);
      if (!rows.length) { $("tally").hidden = true; return; }
      $("tally").innerHTML = `<span><b>${+j.total || 0}</b> Spooners pinned</span>` + rows.map((x) => `<span>${esc(x.name)} <b>${+x.count || 0}</b></span>`).join("");
      $("tally").hidden = false;
    } catch (e) { $("tally").hidden = true; }
  }

  // ---------------------------------------------------------------- support + links
  function renderSupport() {
    $("supportGrid").innerHTML = (S.support || []).filter((s) => safeUrl(s.url)).map((s) =>
      `<div class="scard"><h3>${esc(s.name)}</h3><p>${esc(s.perk || "")}</p><a class="btn btn-a" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.button || "Support on " + s.name)}</a></div>`).join("");
  }
  function renderLinks() { $("heroLinks").innerHTML = linkChips(); $("footLinks").innerHTML = linkChips(); setDiscordButtons(); }

  // ---------------------------------------------------------------- everything
  function renderLive() {
    const lv = liveNow(), bar = $("liveBanner"); if (!bar) return;
    bar.hidden = !lv; document.body.classList.toggle("is-live", !!lv);
    if (wasLive !== !!lv) { const first = wasLive === null; wasLive = !!lv; if (!first) renderPlayer(); }   // going live swaps the offline card for the player
    applyLayout();
    if (!lv) return;
    const url = safeUrl(lv.url) || safeUrl((S.links || {}).twitch);
    bar.innerHTML = `<span class="lb-dot"></span><b>LIVE NOW</b><span class="lb-t">${esc(lv.title || "")}${lv.game ? `<span class="lb-g"> · ${esc(lv.game)}</span>` : ""}</span>` +
      `<a class="btn btn-white" href="#watch">Watch here</a>${url ? `<a class="btn btn-a lb-tw" href="${esc(url)}" target="_blank" rel="noopener">Open Twitch</a>` : ""}`;
  }
  // News: your posts (Cutroom › Webpage › News & updates) and new Discord events, newest first
  function newsPosts() {
    const lbl = S.tzLabel || "CT";
    const own = (S.posts || []).filter((p) => p && (p.title || p.text)).map((p) => ({ kind: p.kind === "update" ? "update" : "news", title: p.title || "", text: p.text || "",
      date: /^\d{4}-\d{2}-\d{2}$/.test(p.date || "") ? p.date : "", link: safeUrl(p.link) }));
    const ev = S.discordSync === false ? [] : ((A && A.events) || []).filter((e) => e && e.date).map((e) => {
      const w = wall(new Date((+e.first || 0) * 1000));
      return { kind: "stream", title: e.name || "Stream", text: e.notes || "", link: safeUrl(e.link), date: todayStr(w),
        when: `${DAYS_LONG[+e.day] || ""}, ${monthDay(e.date)} · ${fmt(e.start)}${e.end ? " – " + fmt(e.end) : ""} ${lbl}` };
    });
    const pipe = ((A && A.news) || []).filter((p) => p && (p.title || p.text)).map((p) => ({ kind: "news", title: p.title || "", text: p.text || "",
      date: /^\d{4}-\d{2}-\d{2}$/.test(p.date || "") ? p.date : "", when: p.when || "", img: /^assets\/news\/[\w.-]+$/.test(p.img || "") ? p.img : "" }));   // Discord #pipeline
    return own.concat(pipe, ev).sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 6);
  }
  const monthDay = (ymd) => { const [y, m, d] = String(ymd || "").split("-").map(Number); return y ? new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : ""; };
  function renderNews() {
    const box = $("newsGrid"), band = $("news"); if (!box || !band) return;
    const posts = newsPosts(); band.hidden = !posts.length;
    const LABEL = { stream: "New stream", update: "Spooners update", news: "News" };
    box.innerHTML = posts.map((p) => `<article class="news news-${p.kind}">${p.img ? `<img class="news-img" src="${esc(p.img)}" alt="" loading="lazy">` : ""}<div class="news-top"><span class="pill${p.kind === "stream" ? "" : " pill-soft"}">${LABEL[p.kind]}</span>` +
      `${p.date ? `<span class="news-date">${esc(monthDay(p.date))}</span>` : ""}</div><h3>${esc(p.title)}</h3>` +
      (p.when ? `<p class="news-when">${esc(p.when)}</p>` : "") + (p.text ? `<p class="news-text">${esc(p.text)}</p>` : "") +
      (p.link ? `<a class="btn btn-a" href="${esc(p.link)}" target="_blank" rel="noopener">${p.kind === "stream" ? "Open the Discord event" : "Read more"}</a>` : "") + "</article>").join("");
  }
  function renderGallery() {    // pictures and videos sent from Cutroom ("Send to… › Website gallery")
    const g = (S.gallery || []).filter((x) => x && /^assets\/gallery\/[^/]+$/.test(x.src || ""));
    const wrap = $("galleryWrap"); if (!wrap) return;
    wrap.hidden = !g.length;
    $("gallery").innerHTML = g.map((x) => x.kind === "video"
      ? `<figure class="gal"><video src="${esc(x.src)}" controls preload="metadata" playsinline></video>${x.title ? `<figcaption>${esc(x.title)}</figcaption>` : ""}</figure>`
      : `<figure class="gal"><a href="${esc(x.src)}" target="_blank" rel="noopener"><img src="${esc(x.src)}" alt="${esc(x.title || "")}" loading="lazy"></a>${x.title ? `<figcaption>${esc(x.title)}</figcaption>` : ""}</figure>`).join("");
  }
  // ---------------------------------------------------------------- your own sections, About, panel art, section order
  const ytId = (u) => { const m = String(u || "").match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/); return m ? m[1] : ""; };
  const safeImg = (v) => { const p = String(v || "").trim(); return /^assets\/[\w.\/ -]+\.(png|jpe?g|webp|gif)$/i.test(p) && !p.includes("..") ? p : safeUrl(p); };
  function renderBlocks() {          // Cutroom › Webpage › Your own sections
    const main = $("main"); main.querySelectorAll("section.block").forEach((x) => x.remove());
    (S.blocks || []).forEach((b) => {
      if (!b || !b.id) return;
      const sec = document.createElement("section");
      sec.className = "band block"; sec.id = "block-" + String(b.id).replace(/[^\w-]/g, ""); sec.dataset.key = "block:" + b.id;
      const img = safeImg(b.img);
      const btns = [1, 2, 3, 4].map((i) => (safeUrl(b["b" + i + "Url"]) && b["b" + i + "Label"] ? `<a class="btn btn-white" href="${esc(safeUrl(b["b" + i + "Url"]))}" target="_blank" rel="noopener">${esc(b["b" + i + "Label"])}</a>` : "")).join("");
      let inner = "";
      if (b.type === "video") {
        const id = ytId(b.video);
        inner = (b.text ? `<p class="lead">${esc(b.text)}</p>` : "") + (id ? `<div class="player"><iframe title="${esc(b.title || "Video")}" src="https://www.youtube-nocookie.com/embed/${id}" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen></iframe></div>` : "") + (btns ? `<div class="row blockbtns">${btns}</div>` : "");
      } else if (b.type === "faq") {
        const qa = String(b.faq || "").split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).map((x) => { const l = x.split("\n"); return [l[0], l.slice(1).join("\n")]; });
        inner = (b.text ? `<p class="lead">${esc(b.text)}</p>` : "") + `<div class="faqs">${qa.map(([q, a]) => `<details class="faq"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div>`;
      } else {
        inner = `<div class="blockgrid${img ? (b.imgSide === "left" ? " img-left" : " img-right") : ""}"><div class="blocktext">${b.text ? `<p class="lead">${esc(b.text)}</p>` : ""}${btns ? `<div class="row blockbtns">${btns}</div>` : ""}</div>` +
          (img ? `<img class="blockimg" src="${esc(img)}" alt="" loading="lazy">` : "") + "</div>";
      }
      sec.innerHTML = `<div class="in">${b.title ? `<div class="sec-h"><h2>${esc(b.title)}</h2></div>` : ""}${inner}</div>`;
      main.appendChild(sec);
    });
  }
  // Roadmap (15 Dec 2026): data/roadmap.json is kept up to date by Cutroom › Build › Roadmap by itself.
  // Four tabs, left to right: Done, Testing, Building, Planned, with an arching line from each tab to the next.
  // SHOW dims the other areas; click a feature to see all its updates.
  let RM = null, RMF = "ALL", RMO = "", rmBound = false;
  const RM_STAGES = [["done", "DONE"], ["testing", "TESTING"], ["building", "BUILDING"], ["planned", "PLANNED"]];
  const rmAgo = (s) => { if (!s) return ""; const m = Math.round((Date.now() / 1000 - s) / 60); return m < 60 ? "just now" : m < 1440 ? Math.round(m / 60) + " h ago" : m < 2880 ? "yesterday" : Math.round(m / 1440) + " days ago"; };
  function renderRoadmap() {
    const sec = $("roadmap"); if (!sec) return;
    if (RM === null) {
      RM = false;
      fetch("data/roadmap.json?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        .then((j) => { RM = j || {}; renderRoadmap(); });
      return;
    }
    if (!RM) return;
    const feats = Array.isArray(RM.features) ? RM.features : [], g = RM.game || {};
    sec.hidden = !feats.length && !g.spooners;
    $("rmGame").innerHTML = [["spooners", "Spooners game"], ["raids", "Raids"]].filter(([k]) => g[k] && g[k].total)
      .map(([k, n]) => `<div class="rmbar"><span class="rmn">${esc(n)}</span><div class="bar"><i style="width:${Math.max(0, Math.min(100, +g[k].pct || 0))}%"></i></div><b>${esc(Math.round(+g[k].pct || 0))}%</b></div>`).join("");
    const areas = [...new Set(feats.map((f) => f.area).filter(Boolean))];
    if (RMF !== "ALL" && !areas.includes(RMF)) RMF = "ALL";
    const today = (f) => f.updated && Date.now() / 1000 - f.updated < 86400;
    $("rmTools").innerHTML = feats.length ? `<span class="lbl">SHOW</span>${["ALL"].concat(areas).map((x) => `<button type="button" data-rmf="${esc(x)}" class="${x === RMF ? "on" : ""}">${esc(x.toUpperCase())}</button>`).join("")}` : "";
    const w = $("rmGrid");
    w.innerHTML = feats.length ? `<svg class="rm4-arcs" aria-hidden="true"></svg><div class="rm4-cols">${RM_STAGES.map(([k, n]) => {
      const fs = feats.filter((f) => f.status === k).sort((x, y) => (y.updated || 0) - (x.updated || 0));
      return `<div class="rm4-col ${k}"><div class="rm4-tab">${n} <span>${fs.length}</span></div><div class="rm4-list">${fs.map((f) => {
        const s = (f.steps || [])[0], dim = RMF !== "ALL" && f.area !== RMF, open = RMO === f.name;
        return `<div class="rm4-item${dim ? " dim" : ""}${open ? " open" : ""}${today(f) ? " today" : ""}" data-rmopen="${esc(f.name)}" role="button" tabindex="0" aria-expanded="${open}" title="Click to see all its updates">
          <div class="ar">${esc(f.area || "")}${today(f) ? `<span class="new">TODAY</span>` : ""}</div><h3>${esc(f.name)}</h3>${f.note ? `<p>${esc(f.note)}</p>` : ""}
          ${s ? `<small>${esc(rmAgo(s.at))}</small>` : ""}
          ${f.watch && /^https:\/\//i.test(f.watch) ? `<a class="watch" href="${esc(f.watch)}" target="_blank" rel="noopener">▶ Watch it being built</a>` : ""}
          ${open ? `<div class="rm4-more">${(f.steps || []).length ? `<ul>${f.steps.map((x) => `<li><small>${esc(rmAgo(x.at))} · ${esc(x.where || "")}</small><br>${esc(x.note)}</li>`).join("")}</ul>` : "No updates yet."}</div>` : ""}</div>`;
      }).join("") || `<div class="rm4-none">Nothing here yet</div>`}</div></div>`;
    }).join("")}</div>` : `<p>The roadmap fills in soon.</p>`;
    rmArcs(w);
    if (!rmBound) {
      rmBound = true;
      sec.addEventListener("click", (e) => {
        const f = e.target.closest("[data-rmf]"), o = e.target.closest("[data-rmopen]");
        if (f) { RMF = f.dataset.rmf; renderRoadmap(); return; }
        if (e.target.closest(".watch")) return;
        if (o) { RMO = RMO === o.dataset.rmopen ? "" : o.dataset.rmopen; renderRoadmap(); }
      });
      sec.addEventListener("keydown", (e) => { const o = e.target.closest("[data-rmopen]"); if (o && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); o.click(); } });
      addEventListener("resize", () => requestAnimationFrame(() => rmArcs($("rmGrid"))));
    }
  }
  function rmArcs(w) {               // an arching line from the top of each tab to the next one, with an arrowhead
    const svg = w && w.querySelector(".rm4-arcs"); if (!svg) return;
    const tabs = [...w.querySelectorAll(".rm4-tab")], box = w.getBoundingClientRect();
    const rows = new Set(tabs.map((t) => Math.round(t.getBoundingClientRect().top)));
    if (tabs.length < 2 || rows.size > 1) { svg.innerHTML = ""; return; }      // stacked on a phone: no arcs
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    let d = "";
    for (let i = 0; i < tabs.length - 1; i++) {
      const a = tabs[i].getBoundingClientRect(), b = tabs[i + 1].getBoundingClientRect();
      const x1 = a.left - box.left + a.width * 0.62, x2 = b.left - box.left + b.width * 0.38, y = a.top - box.top - 2, h = Math.min(46, (x2 - x1) * 0.35);
      d += `<path d="M${x1} ${y} Q${(x1 + x2) / 2} ${y - h * 2} ${x2} ${y}"/><path class="hd" d="M${x2 - 9} ${y - 10} L${x2} ${y} L${x2 + 3} ${y - 13}"/>`;
    }
    svg.innerHTML = d;
  }
  function renderAbout() {
    const a = S.about || {}, sec = $("about"); if (!sec) return;
    const text = a.text || S.tagline || "";
    sec.hidden = a.show === false || !text;
    $("aboutTitle").textContent = a.title || `About ${S.channel || "the stream"}`;
    $("aboutText").textContent = text;
    $("aboutImg").src = safeImg(a.img) || "assets/logo-512.png";
  }
  function renderPanelArt() {        // a picture behind each of the three panels (yours, or one picked for you)
    const p = S.panels || {};
    for (const [k, el] of Object.entries(panels)) {
      let bg = el.querySelector(":scope > .p3-bg");
      if (!bg) { bg = document.createElement("div"); bg.className = "p3-bg"; bg.setAttribute("aria-hidden", "true"); el.prepend(bg); }
      const own = p.art === false ? "" : safeImg((p[k] || {}).img);      // a picture you set yourself still wins
      const anim = p.art !== false && !own;                               // otherwise the OBS intro's slanted bars drift behind the panel
      bg.classList.toggle("anim", anim);
      if (anim && !bg.firstChild) bg.innerHTML = '<i class="bars"></i><i class="bars b2"></i>';
      if (!anim) bg.textContent = "";
      bg.style.backgroundImage = own ? `url("${own.replace(/"/g, "%22")}")` : "none";
    }
  }
  const BUILTIN = ["news", "about", "watch", "community", "map", "roadmap", "support"];
  function layoutList() {            // Cutroom › Webpage › Page layout: the order of the sections and which ones show
    const all = BUILTIN.concat((S.blocks || []).filter((b) => b && b.id).map((b) => "block:" + b.id)), seen = new Set(), out = [];
    (Array.isArray(S.layout) ? S.layout : []).forEach((x) => { if (x && all.includes(x.key) && !seen.has(x.key)) { seen.add(x.key); out.push({ key: x.key, show: x.show !== false }); } });
    all.forEach((k) => { if (!seen.has(k)) out.push({ key: k, show: true }); });
    return out;
  }
  function applyLayout() {
    const main = $("main"); if (!main || !S) return;
    const find = (k) => (k.startsWith("block:") ? [...main.querySelectorAll("section.block")].find((x) => x.dataset.key === k) : $(k));
    layoutList().forEach((x) => { const e = find(x.key); if (!e) return; main.appendChild(e); e.classList.toggle("sec-off", !x.show); });
    const lv = liveNow(), watch = $("watch");
    if (watch) {                     // live: the player jumps above everything
      if (lv && !watch.classList.contains("sec-off")) main.insertBefore(watch, main.firstElementChild);
      const h = watch.querySelector("h2"); if (h) h.textContent = lv ? "Live now" : "Watch live";
    }
    let n = 0;
    [...main.children].forEach((e) => { if (!e.classList.contains("band") || e.classList.contains("band-a") || e.classList.contains("sec-off") || e.hidden) return; e.classList.toggle("band-b", n++ % 2 === 1); });
    document.querySelectorAll('.mainnav a[href^="#"]:not([data-open])').forEach((a) => { const t = $(a.getAttribute("href").slice(1)); a.hidden = !t || t.hidden || t.classList.contains("sec-off"); });
  }
  // numbers on the goal cards count up the first time they scroll into view
  const counted = new Set();
  function countUp() {
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.querySelectorAll("#community .card .goalnums span:first-child").forEach((el) => {
      const card = el.closest(".card"), key = card.id; if (counted.has(key)) return;
      const m = el.textContent.match(/^(about )?([\d,.\s]+)( \/ .*)$/); if (!m) return;
      const end = +m[2].replace(/\D/g, ""), bar = card.querySelector(".bar i"), w = bar ? bar.style.width : "";
      const io = new IntersectionObserver((es) => {
        if (!es[0].isIntersecting) return; io.disconnect();
        if (counted.has(key) || !el.isConnected) return; counted.add(key);
        if (bar) { bar.style.transition = "none"; bar.style.width = "0%"; void bar.offsetWidth; bar.style.transition = ""; bar.style.width = w; }
        const t0 = performance.now();
        const step = (now) => { const k = Math.min(1, (now - t0) / 900), e = 1 - Math.pow(1 - k, 3); if (!el.isConnected) return;
          el.textContent = (m[1] || "") + Math.round(end * e).toLocaleString() + m[3]; if (k < 1) requestAnimationFrame(step); };
        requestAnimationFrame(step);
      }, { threshold: 0.4 });
      io.observe(card);
    });
  }
  // inside Cutroom's preview: an Edit chip on every section jumps to its fields in the editor
  const inEditor = (() => { try { return window.parent !== window && /^\/webpage/.test(window.parent.location.pathname); } catch (e) { return false; } })();
  function editChips() {
    if (!inEditor) return;
    document.documentElement.classList.add("in-editor");
    const add = (el, key) => {
      if (!el || el.querySelector(":scope > .editchip")) return;
      const b = document.createElement("button"); b.type = "button"; b.className = "editchip"; b.textContent = "✎ Edit";
      b.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); window.parent.postMessage({ type: "edit-section", key }, location.origin); });
      el.appendChild(b);
    };
    Object.entries(panels).forEach(([k, p]) => add(p.querySelector(".p3-scroll"), k));
    BUILTIN.forEach((k) => add($(k), k));
    document.querySelectorAll("section.block").forEach((x) => add(x, x.dataset.key));
  }
  function renderAll() {
    applyTheme(); applyStyle();
    if (window.SiteCustom) window.SiteCustom.apply(S);          // your own words and backgrounds (Cutroom › Webpage › Words & backgrounds)
    document.title = `${S.channel || "flapvsjack"} · ${S.community || "OnionS Spoon Alliance"}`;
    $("brandName").textContent = S.channel || "flapvsjack"; $("footName").textContent = `${S.channel || ""} · ${S.community || ""}`;
    renderLinks(); renderHub(); renderDiscord(); renderSchedule(); renderPlayer(); renderCommunity(); renderMap(); renderSupport(); renderLive(); renderGallery(); renderNews();
    renderBlocks(); renderAbout(); renderRoadmap(); renderPanelArt(); applyLayout(); editChips(); countUp();
    ensurePhonePanel();
    layout(false);
  }
  function start(data) {
    const widget = S && S._widget;
    S = data; if (widget) S._widget = widget;
    renderAll();
    if (!widget) loadWidget();
    clearInterval(tick); tick = setInterval(renderNext, 1000);
  }
  addEventListener("message", (e) => {   // live preview from Cutroom (same PC only)
    if (e.data && e.data.type === "site-data" && e.data.data && /^(http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(e.origin)) start(e.data.data);
  });
  const want = location.hash.replace("#", "");
  const loadAuto = () => fetch("data/auto.json?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  Promise.all([fetch("data/site.json", { cache: "no-store" }).then((r) => r.json()), loadAuto()]).then(([d, a]) => {
    A = a; start(d);
    if (panels[want]) openPanel(want);
    setInterval(() => { if (document.hidden) return; fetch("data/site.json?t=" + Date.now(), { cache: "no-store" }).then((r) => r.json())
      .then((n) => { if (JSON.stringify(n.live || null) !== JSON.stringify(S.live || null)) { S.live = n.live; renderLive(); renderNext(); } }).catch(() => {});
      loadAuto().then((a2) => { if (a2 && JSON.stringify(a2) !== JSON.stringify(A)) { A = a2; renderSchedule(); renderCommunity(); renderNews(); renderPanelArt(); applyLayout(); } }); }, 120000);
  }).catch(() => { document.body.insertAdjacentHTML("afterbegin", '<p style="padding:12px;background:#fde8e8;margin:0">The schedule couldn\'t load. Refresh the page to try again.</p>'); });
})();
