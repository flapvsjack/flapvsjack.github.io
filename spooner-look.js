/* The Spooner as it looks in the game (22 Dec 2026): moving pictures made from the game's own 3D Spooner, used by
   index.html and hub.html. Click it and it cheers. Pictures: assets/spooner/ (idle, cheer and still, one set per colour
   dot). Remake them after the Spooner's look changes: Spooners\godot\tools\website_pictures\. */
(function () {
  "use strict";
  var DIR = "assets/spooner/", V = "?v=1", CHEER_MS = 1400;
  var COLOURS = ["ff4fa3", "3ee6ff", "ffcc33", "7ad35a", "9a6bff", "ff6b3d", "f2f2f2"];
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;
  function key(colour) { var c = String(colour || "").replace("#", "").toLowerCase(); return COLOURS.indexOf(c) < 0 ? "own" : c; }
  function make() {
    var img = document.createElement("img"), now = "own", timer = 0;
    img.className = "spooner3d"; img.width = 381; img.height = 462; img.draggable = false; img.decoding = "async";
    function rest() { img.src = DIR + (calm ? "still-" : "idle-") + now + ".webp" + V; }
    img.addEventListener("click", function () {
      if (calm) return;
      clearTimeout(timer);
      var pic = new Image(), mine = now;                         // swap when it's loaded, so it never blinks away
      pic.onload = function () { if (mine !== now) return; img.src = pic.src; timer = setTimeout(rest, CHEER_MS); };
      pic.src = DIR + "cheer-" + now + ".webp" + V;
    });
    rest();
    return {
      el: img,
      colour: function (c) { var k = key(c); if (k === now) return; now = k; clearTimeout(timer); rest(); },
      label: function (t) { img.alt = t; }
    };
  }
  window.SpoonerLook = { make: make, forBase: function (base) { return !base || base === "spooner-v2"; } };
})();
