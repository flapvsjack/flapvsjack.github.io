/* Your own words and backgrounds, set in Cutroom › Webpage › Words & backgrounds.
   Any element with data-t="key" shows site.json text[key] instead of its built-in words (blank = built-in),
   is hidden when textHide[key] is true, and gets textAdd[key] shown right after it (new text you added).
   Any element with data-bg="key" gets bg[key]: {color, img, strength 0-100, pos}. Used by index.html and hub.html.
   In Cutroom's preview, "Click words to edit" makes every word on the page clickable: the click opens its box in Cutroom. */
(function () {
  "use strict";
  var css = ".bgx{position:absolute;inset:0;z-index:0;background:center/cover no-repeat;pointer-events:none}" +
    ".has-bgx>:not(.bgx):not(.p3-scroll){position:relative;z-index:1}.has-bgx>.p3-scroll{z-index:1}" +
    ".t-hide{display:none!important}" +
    "html.t-edit [data-t],html.t-edit [data-tadd]{outline:2px dashed rgba(255,79,163,.85);outline-offset:2px;cursor:text!important}" +
    "html.t-edit [data-t]:hover,html.t-edit [data-tadd]:hover{outline-style:solid;background-color:rgba(255,79,163,.18)}" +
    "html.t-edit .t-hide{display:revert!important;opacity:.35;text-decoration:line-through}" +
    "html.t-edit .t-hide.sr-only{position:static;width:auto;height:auto;clip:auto;overflow:visible}";
  var LAST = {}, editing = false;
  function style() {
    if (document.getElementById("site-custom-css")) return;
    var st = document.createElement("style"); st.id = "site-custom-css"; st.textContent = css; document.head.appendChild(st);
  }
  function setText(el, v) {               // plain text; a new line becomes a line break
    el.textContent = "";
    String(v).split("\n").forEach(function (line, i) {
      if (i) el.appendChild(document.createElement("br"));
      el.appendChild(document.createTextNode(line));
    });
  }
  function obj(x) { return (x && typeof x === "object") ? x : {}; }
  function apply(D) {
    D = D || {}; LAST = D; style();
    var T = obj(D.text), H = obj(D.textHide), A = obj(D.textAdd);
    document.querySelectorAll("[data-tadd]").forEach(function (x) { x.remove(); });
    document.querySelectorAll("[data-t]").forEach(function (el) {
      var k = el.dataset.t;
      if (el.dataset.tdef === undefined) el.dataset.tdef = el.innerHTML;          // the built-in words (from the page itself)
      var v = T[k];
      if (v != null && String(v).trim() !== "") setText(el, v);
      else if (el.innerHTML !== el.dataset.tdef) el.innerHTML = el.dataset.tdef;
      el.classList.toggle("t-hide", H[k] === true);
      var add = A[k];
      if (add != null && String(add).trim() !== "") {                              // your added text: same look, right after it
        var x = document.createElement(/^(A|BUTTON|LABEL)$/.test(el.tagName) ? "span" : el.tagName.toLowerCase());
        if (el.className) x.className = String(el.className).replace(/\bt-hide\b/, "").trim();
        x.dataset.tadd = k;
        setText(x, add);
        el.insertAdjacentElement("afterend", x);
      }
    });
    var B = obj(D.bg);
    document.querySelectorAll("[data-bg]").forEach(function (el) {
      var b = B[el.dataset.bg] || {};
      el.style.backgroundColor = /^#[0-9a-f]{6}$/i.test(b.color || "") ? b.color : "";
      var img = String(b.img || "").trim(), x = el.querySelector(":scope > .bgx");
      if (!img || /^\s*javascript:/i.test(img)) { if (x) x.remove(); el.classList.remove("has-bgx"); return; }
      if (!x) { x = document.createElement("div"); x.className = "bgx"; x.setAttribute("aria-hidden", "true"); el.insertBefore(x, el.firstChild); }
      el.classList.add("has-bgx");
      x.style.backgroundImage = 'url("' + encodeURI(img).replace(/"/g, "%22") + '")';
      var s = b.strength === "" || b.strength == null ? 40 : Number(b.strength);
      x.style.opacity = String(Math.max(0, Math.min(100, isFinite(s) ? s : 40)) / 100);
      x.style.backgroundPosition = { top: "center top", bottom: "center bottom", left: "left center", right: "right center" }[b.pos] || "center";
    });
  }

  // ---- Cutroom preview only: click a word to edit it ----
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && window.parent !== window;
  function page() { return /hub\.html$/.test(location.pathname) ? "hub.html" : "index.html"; }
  function onClick(e) {
    if (!editing) return;
    var el = e.target.closest && e.target.closest("[data-t],[data-tadd]");
    var msg;
    if (el) msg = { type: "word-pick", key: el.dataset.t || el.dataset.tadd, added: !el.dataset.t, page: page() };
    else {                                                                       // words the page fills in from your sections (raids, schedule…)
      var own = Array.prototype.some.call(e.target.childNodes || [], function (c) { return c.nodeType === 3 && c.textContent.trim(); });
      if (!own || e.target.closest("input,select,textarea")) return;     // only real words; empty space still works as normal
      var sec = e.target.closest("[data-key],section[id],article[id]");
      msg = { type: "edit-section", key: sec ? (sec.dataset.key || sec.id) : "" };
    }
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    window.parent.postMessage(msg, location.origin);
  }
  if (local) {
    document.addEventListener("click", onClick, true);
    addEventListener("message", function (e) {
      if (e.origin !== location.origin || !e.data || e.data.type !== "words-edit") return;
      editing = !!e.data.on; style();
      document.documentElement.classList.toggle("t-edit", editing);
    });
    try { window.parent.postMessage({ type: "words-ready" }, location.origin); } catch (err) { /* not in Cutroom */ }
  }
  window.SiteCustom = { apply: apply, reapply: function () { apply(LAST); } };
})();
