/* bonus_pause.js (13/12/2026): pause the guest's looping videos when they are
   off screen, and while the freeze/GIF/boomerang arrows are being used, so the
   arrows get the phone's network and video decoder. Does not touch the arrow code. */
(function () {
  "use strict";
  var FRAMES = ["collage-frame", "gif-frame", "boomerang-frame"];
  var visible = new WeakMap();
  var resumeTimer = null;
  var busy = false;

  function managed() {
    var out = [];
    FRAMES.forEach(function (id) {
      var f = document.getElementById(id);
      if (f) f.querySelectorAll("video").forEach(function (v) { out.push(v); });
    });
    return out;
  }
  function autoPause(v) {
    if (!v.paused) { v.dataset.auPaused = "1"; try { v.pause(); } catch (_) {} }
  }
  function autoResume(v) {
    if (v.classList.contains("motion-source-preview") && v.dataset.motionPlaying !== "1") {
      delete v.dataset.auPaused;
      return;
    }
    if (v.dataset.auPaused === "1" && !busy && !document.hidden && visible.get(v)) {
      delete v.dataset.auPaused;
      var p = v.play(); if (p && p.catch) p.catch(function () {});
    }
  }
  if (!("IntersectionObserver" in window)) return;
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      var v = e.target;
      visible.set(v, e.isIntersecting);
      if (e.isIntersecting) autoResume(v); else autoPause(v);
    });
  }, { threshold: 0.2 });
  var watched = new WeakSet();
  function scan() {
    managed().forEach(function (v) {
      if (!watched.has(v)) { watched.add(v); io.observe(v); }
    });
  }
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  scan();

  function arrowsInUse() {
    busy = true;
    managed().forEach(autoPause);
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(function () {
      busy = false;
      managed().forEach(autoResume);
    }, 4000);
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest && ev.target.closest("button");
    if (b && /^[◀▶]$/.test((b.textContent || "").trim())) arrowsInUse();
  }, true);
  document.addEventListener("input", function (ev) {
    var t = ev.target;
    if (t && t.type === "range") arrowsInUse();
  }, true);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) managed().forEach(autoPause);
    else managed().forEach(autoResume);
  });
})();
