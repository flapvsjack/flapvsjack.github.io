/* "This week" neon card on the Schedule (made in Cutroom › Scheduler with lemo-opuscar, 23 Dec 2026).
   Reads data/weekcard.json; shows nothing when it's missing. Loops silently; with reduced motion only the still shows. */
(function () {
  "use strict";
  fetch("data/weekcard.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).then(d => {
    if (!d || !d.video) return;
    const host = document.getElementById("view-week"); if (!host) return;
    const css = document.createElement("style");
    css.textContent = ".weekcard{margin:0 0 18px;display:flex;justify-content:center}.weekcard video,.weekcard img{width:min(460px,100%);aspect-ratio:1;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.35);background:#0b0a0e;display:block}.weekcard figcaption{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}";
    document.head.appendChild(css);
    const f = document.createElement("figure"); f.className = "weekcard";
    const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const alt = String(d.alt || "This week");
    if (still) { const i = document.createElement("img"); i.src = d.poster; i.alt = alt; f.appendChild(i); }
    else {
      const v = document.createElement("video"); v.src = d.video; v.poster = d.poster || ""; v.muted = true; v.loop = true; v.autoplay = true;
      v.playsInline = true; v.setAttribute("playsinline", ""); v.setAttribute("aria-label", alt); f.appendChild(v);
      v.play && v.play().catch(() => {});
    }
    const cap = document.createElement("figcaption"); cap.textContent = alt; f.appendChild(cap);
    host.insertBefore(f, host.firstChild);
  }).catch(() => {});
})();
