/* Your own words and backgrounds, set in Cutroom › Webpage › Words & backgrounds.
   Any element with data-t="key" shows site.json text[key] instead of its built-in words (blank = built-in).
   Any element with data-bg="key" gets bg[key]: {color, img, strength 0-100, pos}. Used by index.html and hub.html. */
(function () {
  "use strict";
  var css = ".bgx{position:absolute;inset:0;z-index:0;background:center/cover no-repeat;pointer-events:none}" +
    ".has-bgx>:not(.bgx):not(.p3-scroll){position:relative;z-index:1}.has-bgx>.p3-scroll{z-index:1}";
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
  function apply(D) {
    D = D || {}; style();
    var T = (D.text && typeof D.text === "object") ? D.text : {};
    document.querySelectorAll("[data-t]").forEach(function (el) {
      if (el.dataset.tdef === undefined) el.dataset.tdef = el.innerHTML;          // the built-in words (from the page itself)
      var v = T[el.dataset.t];
      if (v != null && String(v).trim() !== "") setText(el, v);
      else if (el.innerHTML !== el.dataset.tdef) el.innerHTML = el.dataset.tdef;
    });
    var B = (D.bg && typeof D.bg === "object") ? D.bg : {};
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
  window.SiteCustom = { apply: apply };
})();
