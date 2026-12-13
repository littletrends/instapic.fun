(function () {
  const COPY = {
    pageTitle: "Your Instapic Bonus",
    pageSubtitle: "Your strip, collage, motion extras, and freeze frames.",
    collageTitle: "Collage Video",
    collageText: "Your main bonus feature built from the session.",
    stripTitle: "Photo Strip",
    stripText: "Your web-ready single strip.",
    boomerangTitle: "Boomerang",
    boomerangText: "A looping motion moment from your session.",
    gifTitle: "GIF",
    gifText: "A quick animated moment from your session.",
    freezeSectionTitle: "Freeze Frames",
    shuffleAll: "🔀 Shuffle All",
    applyFreezeChanges: "Create My New Bonus Set"
  };

  let freezeOffsets = [0, 0, 0, 0];
  let gifStart = 0;
  let boomerangStart = 0;
  let guestEditsLocked = false;
  let hostCanManageLock = false;
  let hostPin = "";

  function qs(sel, root = document) {
    return root.querySelector(sel);
  }

  function qsa(sel, root = document) {
    return Array.from(root.querySelectorAll(sel));
  }

  function track(event, asset, detail) {
    try {
      window.InstapicCore?.trackBonusEvent?.(event, asset || "", detail || "");
    } catch (_) {}
  }

  function setText(selector, text) {
    const el = qs(selector);
    if (el && typeof text === "string") el.textContent = text;
  }

  function cardTitle(card) {
    const h = qs(".card-head h2", card) || qs(".card-head h3", card);
    return (h?.textContent || "").trim();
  }

  function cardBody(card) {
    return qs(".card-head p", card);
  }

  function removeSessionVideoSection() {
    const headings = qsa(".section-title");
    const sessionHeading = headings.find(el =>
      (el.textContent || "").trim().toLowerCase() === "session video"
    );
    if (!sessionHeading) return;
    const next = sessionHeading.nextElementSibling;
    if (next) next.remove();
    sessionHeading.remove();
  }

  function applyCopy() {
    setText(".bonus-head h1", COPY.pageTitle);
    setText(".bonus-head p", COPY.pageSubtitle);

    qsa(".card").forEach((card) => {
      const title = cardTitle(card);
      const h = qs(".card-head h2", card) || qs(".card-head h3", card);
      const p = cardBody(card);
      if (!h || !p) return;

      if (title === "Collage Video") {
        h.textContent = COPY.collageTitle;
        p.textContent = COPY.collageText;
      } else if (title === "Photo Strip") {
        h.textContent = COPY.stripTitle;
        p.textContent = COPY.stripText;
      } else if (title === "Boomerang") {
        h.textContent = COPY.boomerangTitle;
        p.textContent = COPY.boomerangText;
      } else if (title === "GIF") {
        h.textContent = COPY.gifTitle;
        p.textContent = COPY.gifText;
      }
    });

    const freezeHeading = qsa(".section-title").find(el =>
      (el.textContent || "").trim().toLowerCase() === "freeze frames"
    );
    if (freezeHeading) freezeHeading.textContent = COPY.freezeSectionTitle;
  }

  function tightenFreezeButtonsOnMobile() {
    if (window.innerWidth > 700) return;
    qsa("#stills-grid .actions").forEach((actions) => {
      actions.style.flexDirection = "column";
      actions.style.alignItems = "stretch";
    });
  }

  function polishCards() {
    qsa(".card").forEach((card) => {
      card.style.borderColor = "rgba(255,255,255,0.12)";
    });
  }

  function cacheBust(url) {
    const u = new URL(url, window.location.href);
    u.searchParams.set("v", Date.now().toString());
    return u.toString();
  }

  function refreshMediaInPlace(type) {
    const map = {
      boomerang: { frameId: "boomerang-frame" },
      gif: { frameId: "gif-frame" },
      collage: { frameId: "collage-frame" },
      strip: { frameId: "strip-frame" }
    };
    const item = map[type];
    if (!item) return;

    const frame = document.getElementById(item.frameId);
    if (!frame) return;

    const video = frame.querySelector("video");
    const img = frame.querySelector("img");

    if (video) {
      const nextUrl = cacheBust(video.currentSrc || video.src);
      video.src = nextUrl;
      video.load();
      const p = video.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
      return;
    }

    if (img) {
      img.src = cacheBust(img.currentSrc || img.src);
    }
  }

  function refreshFreezeImages() {
    qsa("#stills-grid img").forEach((img) => {
      img.src = cacheBust(img.currentSrc || img.src);
    });
  }

  function getGuestShareUrl() {
    const code = window.InstapicCore?.getCodeFromUrl?.() || "";
    const u = new URL(window.location.href);
    u.search = "";
    u.hash = "";
    u.pathname = u.pathname.replace(/\/[^/]*$/, "/bonus.html");
    u.searchParams.set("code", code);
    return u.toString();
  }

  function patchShareButtons() {
    // Social share menu is owned by bonus_runtime.js (Share… / X / Facebook / Copy).
    // Do not rebind .share-btn here — that would collapse the multi-target menu.
  }

  async function runRegenerate(type, btn) {
    if (guestEditsLocked) {
      notifyLocked();
      return false;
    }
    const core = window.InstapicCore;
    const code = core?.getCodeFromUrl?.();
    if (!code || !core?.API_BASE) return false;

    const oldLabel = btn ? btn.textContent : "";
    if (btn) {
      btn.textContent = "Regenerating...";
      btn.disabled = true;
    }

    try {
      const res = await fetch(
        `${core.API_BASE}/api/regenerate/${encodeURIComponent(code)}?type=${encodeURIComponent(type)}`,
        { method: "POST" }
      );

      let data = {};
      try { data = await res.json(); } catch (_) {}

      if (!res.ok || data.ok === false) {
        if (data.error === "guest_edits_locked") {
          guestEditsLocked = true;
          applyEditLockUi();
          notifyLocked();
        }
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      refreshMediaInPlace(type);

      if (btn) {
        btn.textContent = "Done";
        setTimeout(() => {
          btn.textContent = oldLabel;
          btn.disabled = false;
          applyEditLockUi();
        }, 1200);
      }
      return true;
    } catch (err) {
      console.error("regen failed", type, err);
      if (btn) {
        btn.textContent = "Failed";
        setTimeout(() => {
          btn.textContent = oldLabel;
          btn.disabled = false;
          applyEditLockUi();
        }, 1500);
      }
      return false;
    }
  }

  function addShuffleAllButton() {
    const motionGrid = qs(".motion-grid");
    if (!motionGrid || qs("#shuffle-all-btn")) return;

    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.justifyContent = "center";
    wrap.style.margin = "0 0 18px 0";

    const btn = document.createElement("button");
    btn.id = "shuffle-all-btn";
    btn.className = "btn";
    btn.type = "button";
    btn.textContent = COPY.shuffleAll;

    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const old = btn.textContent;
      btn.textContent = "Shuffling...";
      track("shuffle_started", "GIF + Boomerang", "");

      const a = await runRegenerate("boomerang");
      const b = await runRegenerate("gif");

      btn.textContent = (a || b) ? "Done" : "Failed";
      track(
        (a || b) ? "shuffle_completed" : "shuffle_failed",
        "GIF + Boomerang",
        `boomerang=${a ? "ok" : "failed"}, gif=${b ? "ok" : "failed"}`
      );
      setTimeout(() => {
        btn.textContent = old;
        btn.disabled = false;
      }, 1400);
    });

    wrap.appendChild(btn);
    motionGrid.parentNode.insertBefore(wrap, motionGrid);
  }

  function updateFreezeOffsetLabels() {
    qsa(".freeze-adjust-readout").forEach((el, idx) => {
      const v = freezeOffsets[idx] || 0;
      el.textContent = `${v >= 0 ? "+" : ""}${v.toFixed(1)}s`;
    });
  }

  function notifyLocked() {
    const msg = "Host has locked this session — edits are off until they unlock.";
    if (window.InstapicCore?.showFlash) {
      window.InstapicCore.showFlash(msg, "error");
    } else {
      console.warn(msg);
    }
  }

  function applyEditLockUi() {
    const locked = !!guestEditsLocked;
    document.body.classList.toggle("bonus-edits-locked", locked);

    qsa(".freeze-adjust-row button, #apply-freeze-btn, #shuffle-all-btn, .motion-choice input").forEach((btn) => {
      if (!btn) return;
      btn.disabled = locked;
      btn.style.opacity = locked ? "0.45" : "";
      btn.title = locked ? "Edits locked by host" : "";
    });

    const banner = qs("#bonus-edit-lock-banner");
    if (banner) {
      banner.hidden = !locked;
      banner.textContent = locked
        ? "🔒 Host locked edits — view & download only until unlocked."
        : "";
    }

    const hostBtn = qs("#host-edit-lock-btn");
    if (hostBtn) {
      hostBtn.hidden = !hostCanManageLock;
      hostBtn.textContent = locked ? "🔓 Unlock guest edits" : "🔒 Lock guest edits";
    }
  }

  function refreshHostLockContext() {
    const host = window.__instapicHostContext || {};
    const meta = window.__instapicBonusMeta || {};
    hostPin = String(host.pin || "").replace(/\D/g, "");
    // Host lock only for real private-event sessions while host is logged in
    // (from event portal). Regular / main sessions never get the button.
    hostCanManageLock = !!(
      host.loggedIn &&
      host.fromEvent &&
      hostPin &&
      meta.is_event &&
      meta.event_code
    );
    guestEditsLocked = !!meta.guest_edits_locked;
    applyEditLockUi();
    // Hide whole wrap when neither host tools nor locked banner needed
    const wrap = qs("#host-edit-lock-wrap");
    if (wrap) {
      wrap.hidden = !(hostCanManageLock || guestEditsLocked);
      wrap.style.display = wrap.hidden ? "none" : "flex";
    }
  }

  async function setGuestEditLock(locked) {
    const core = window.InstapicCore;
    const code = core?.getCodeFromUrl?.();
    if (!code || !core?.API_BASE || !hostPin) return false;

    const res = await fetch(
      `${core.API_BASE}/api/session-edit-lock/${encodeURIComponent(code)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locked: !!locked, pin: hostPin }),
      }
    );
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (!res.ok || data.ok === false) {
      throw new Error(data.message || data.error || `HTTP ${res.status}`);
    }
    guestEditsLocked = !!data.guest_edits_locked;
    if (window.__instapicBonusMeta) {
      window.__instapicBonusMeta.guest_edits_locked = guestEditsLocked;
    }
    applyEditLockUi();
    return true;
  }

  function ensureHostLockControls() {
    if (qs("#host-edit-lock-wrap")) {
      refreshHostLockContext();
      return;
    }

    const head = qs(".bonus-head");
    if (!head) return;

    const wrap = document.createElement("div");
    wrap.id = "host-edit-lock-wrap";
    wrap.hidden = true;
    wrap.style.display = "none";
    wrap.style.flexDirection = "column";
    wrap.style.alignItems = "center";
    wrap.style.gap = "8px";
    wrap.style.marginTop = "12px";

    const banner = document.createElement("div");
    banner.id = "bonus-edit-lock-banner";
    banner.hidden = true;
    banner.style.padding = "8px 12px";
    banner.style.borderRadius = "10px";
    banner.style.background = "rgba(255,80,120,0.18)";
    banner.style.border = "1px solid rgba(255,120,160,0.35)";
    banner.style.color = "#ffd0e0";
    banner.style.fontSize = "0.9rem";
    banner.style.textAlign = "center";
    banner.style.maxWidth = "28rem";

    const btn = document.createElement("button");
    btn.id = "host-edit-lock-btn";
    btn.type = "button";
    btn.className = "btn alt";
    btn.hidden = true;
    btn.style.minWidth = "180px";
    btn.addEventListener("click", async () => {
      const next = !guestEditsLocked;
      const old = btn.textContent;
      btn.disabled = true;
      btn.textContent = next ? "Locking…" : "Unlocking…";
      try {
        await setGuestEditLock(next);
        if (window.InstapicCore?.showFlash) {
          window.InstapicCore.showFlash(
            next ? "Guest edits locked for this session." : "Guest edits unlocked.",
            "ok"
          );
        }
      } catch (err) {
        console.error("edit lock failed", err);
        btn.textContent = "Failed";
        if (window.InstapicCore?.showFlash) {
          window.InstapicCore.showFlash(err.message || "Could not change lock", "error");
        }
        setTimeout(() => {
          btn.textContent = old;
          btn.disabled = false;
          applyEditLockUi();
        }, 1400);
        return;
      }
      btn.disabled = false;
    });

    wrap.appendChild(banner);
    wrap.appendChild(btn);
    head.appendChild(wrap);
    refreshHostLockContext();
  }

  // ===== Smooth freeze arrows (staged 13/12/2026) =====
  // Each arrow tap shows the chosen moment straight away by seeking the session
  // video inside the phone (no server round trip, nothing blanks). If the phone
  // cannot decode/seek that video, it falls back to the old server frame grab,
  // but the new picture is only swapped in once it has fully loaded.
  const freezeSmooth = {
    video: null,
    state: "idle", // idle | loading | ready | failed
    waiters: [],
    duration: 0,
    canvases: [null, null, null, null],
    tokens: [0, 0, 0, 0],
    timers: [0, 0, 0, 0],
    busy: false,
    pending: null,
    canvasToken: [0, 0, 0, 0],
    done: [false, false, false, false]
  };
  const FREEZE_PREVIEW_DEBOUNCE_MS = 60;
  const FREEZE_VIDEO_READY_TIMEOUT_MS = 9000;
  const FREEZE_SEEK_TIMEOUT_MS = 3000;

  function freezeBaseTimes(duration) {
    // Same positions the Mother uses in _freeze_base_times().
    const full = Math.max(0.1, Number(duration) || 0);
    if (full <= 4.0) return [0.1, 0.2, 0.3, 0.4];
    const start = full * 0.20;
    const span = Math.max(0.1, full * 0.80 - start);
    return [0.00, 0.33, 0.66, 1.00].map(f => Math.round((start + span * f) * 1000) / 1000);
  }

  function freezeCardParts(index) {
    const card = qsa("#stills-grid .card")[index];
    if (!card) return null;
    const img = qs("img", card);
    if (!img) return null;
    return { card, img };
  }

  function ensureFreezeVideo() {
    const F = freezeSmooth;
    if (F.state === "ready") return Promise.resolve(true);
    if (F.state === "failed") return Promise.resolve(false);
    if (F.state === "loading") return new Promise(res => F.waiters.push(res));
    const core = window.InstapicCore;
    const code = core?.getCodeFromUrl?.();
    if (!code || !core?.API_BASE) return Promise.resolve(false);
    F.state = "loading";
    return new Promise(resolve => {
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        F.state = ok ? "ready" : "failed";
        resolve(ok);
        const w = F.waiters.splice(0);
        w.forEach(fn => fn(ok));
      };
      const video = document.createElement("video");
      video.className = "freeze-source-video";
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.setAttribute("muted", "");
      video.preload = "auto";
      video.setAttribute("aria-hidden", "true");
      video.tabIndex = -1;
      video.style.cssText = "position:fixed;left:-10px;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1;";
      F.video = video;
      const checkReady = () => {
        if (video.readyState >= 1 && video.videoWidth > 0 && Number.isFinite(video.duration) && video.duration > 0) {
          F.duration = video.duration;
          finish(true);
        }
      };
      video.addEventListener("loadedmetadata", checkReady);
      video.addEventListener("loadeddata", checkReady);
      video.addEventListener("canplay", checkReady);
      video.addEventListener("error", () => finish(false));
      window.setTimeout(() => { checkReady(); if (!settled) finish(false); }, FREEZE_VIDEO_READY_TIMEOUT_MS);
      video.src = core.API_BASE + "/api/motion-preview-video/" + encodeURIComponent(code);
      document.body.appendChild(video);
      try { video.load(); } catch (_) {}
    });
  }

  function seekFreezeVideo(video, time) {
    return new Promise(resolve => {
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        video.removeEventListener("seeked", onSeeked);
        resolve(ok);
      };
      const onSeeked = () => finish(video.videoWidth > 0);
      video.addEventListener("seeked", onSeeked);
      window.setTimeout(() => finish(false), FREEZE_SEEK_TIMEOUT_MS);
      try {
        if (Math.abs(video.currentTime - time) < 0.005 && video.readyState >= 2) {
          finish(true);
          return;
        }
        video.currentTime = time;
      } catch (_) {
        finish(false);
      }
    });
  }

  function showFreezeCanvasFrame(index, video) {
    const parts = freezeCardParts(index);
    if (!parts) return false;
    const img = parts.img;
    const frame = img.parentNode;
    if (!frame) return false;
    let canvas = freezeSmooth.canvases[index];
    if (!canvas || !canvas.isConnected) {
      canvas = document.createElement("canvas");
      canvas.className = "freeze-live-preview";
      canvas.setAttribute("aria-hidden", "true");
      canvas.style.position = "absolute";
      canvas.style.pointerEvents = "none";
      canvas.style.transform = "none";
      freezeSmooth.canvases[index] = canvas;
    }
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return false;
    if (canvas.width !== vw || canvas.height !== vh) {
      canvas.width = vw;
      canvas.height = vh;
    }
    try {
      canvas.getContext("2d").drawImage(video, 0, 0, vw, vh);
    } catch (_) {
      return false;
    }
    if (getComputedStyle(frame).position === "static") frame.style.position = "relative";
    // Lay the canvas exactly over the picture that is showing now.
    const fr = frame.getBoundingClientRect();
    const ir = img.getBoundingClientRect();
    canvas.style.left = (ir.left - fr.left) + "px";
    canvas.style.top = (ir.top - fr.top) + "px";
    canvas.style.width = ir.width + "px";
    canvas.style.height = ir.height + "px";
    if (canvas.parentNode !== frame) frame.appendChild(canvas);
    canvas.style.display = "block";
    return true;
  }

  function showFreezeCanvasImage(index, image) {
    const parts = freezeCardParts(index);
    if (!parts) return false;
    const img = parts.img;
    const frame = img.parentNode;
    if (!frame) return false;
    let canvas = freezeSmooth.canvases[index];
    if (!canvas || !canvas.isConnected) {
      canvas = document.createElement("canvas");
      canvas.className = "freeze-live-preview";
      canvas.setAttribute("aria-hidden", "true");
      canvas.style.position = "absolute";
      canvas.style.pointerEvents = "none";
      canvas.style.transform = "none";
      freezeSmooth.canvases[index] = canvas;
    }
    const w = image.naturalWidth, h = image.naturalHeight;
    if (!w || !h) return false;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    try { canvas.getContext("2d").drawImage(image, 0, 0, w, h); } catch (_) { return false; }
    if (getComputedStyle(frame).position === "static") frame.style.position = "relative";
    const fr = frame.getBoundingClientRect();
    const ir = img.getBoundingClientRect();
    canvas.style.left = (ir.left - fr.left) + "px";
    canvas.style.top = (ir.top - fr.top) + "px";
    canvas.style.width = ir.width + "px";
    canvas.style.height = ir.height + "px";
    if (canvas.parentNode !== frame) frame.appendChild(canvas);
    canvas.style.display = "block";
    return true;
  }

  function hideFreezeCanvas(index) {
    const canvas = freezeSmooth.canvases[index];
    if (canvas) canvas.style.display = "none";
  }

  async function serverFreezePreviewNoBlank(index, token) {
    // Old server frame grab, but the current picture stays until the new one is fully loaded.
    const core = window.InstapicCore;
    const code = core?.getCodeFromUrl?.();
    if (!code || !core?.API_BASE) return;
    const parts = freezeCardParts(index);
    if (!parts) return;
    const offset = freezeOffsets[index] || 0;
    try {
      const res = await fetch(
        core.API_BASE + "/api/preview-freeze/" + encodeURIComponent(code) + "?index=" + (index + 1) + "&offset=" + encodeURIComponent(offset)
      );
      let data = {};
      try { data = await res.json(); } catch (_) {}
      if (!res.ok || data.ok === false || !data.url) {
        if (data.error === "guest_edits_locked") {
          guestEditsLocked = true;
          applyEditLockUi();
          notifyLocked();
        }
        return;
      }
      if (token !== freezeSmooth.tokens[index]) return; // a newer tap happened
      const url = cacheBust(core.API_BASE + data.url);
      const pre = new Image();
      pre.src = url;
      try {
        if (pre.decode) await pre.decode();
        else await new Promise((ok, bad) => { pre.onload = ok; pre.onerror = bad; });
      } catch (_) {
        return; // keep showing what is there
      }
      if (token !== freezeSmooth.tokens[index]) return;
      if (freezeSmooth.done[index]) return; // video frame for this tap is already showing
      if (showFreezeCanvasImage(index, pre)) {
        freezeSmooth.done[index] = true;
        return;
      }
      parts.img.style.transform = "none";
      parts.img.src = url;
    } catch (err) {
      console.error("preview freeze failed", index + 1, err);
    }
  }

  async function videoFreezePreview(index, token) {
    const ok = await ensureFreezeVideo();
    if (!ok || token !== freezeSmooth.tokens[index] || freezeSmooth.done[index]) return false;
    const video = freezeSmooth.video;
    const dur = freezeSmooth.duration || video.duration;
    const base = freezeBaseTimes(dur);
    const offset = freezeOffsets[index] || 0;
    const t = Math.max(0, Math.min(base[index] + offset, Math.max(0, dur - 0.05)));
    const seeked = await seekFreezeVideo(video, t);
    if (token !== freezeSmooth.tokens[index] || freezeSmooth.done[index]) return false;
    if (seeked && showFreezeCanvasFrame(index, video)) {
      freezeSmooth.done[index] = true;
      return true;
    }
    if (!seeked) freezeSmooth.state = "failed";
    return false;
  }

  async function runFreezeJob(job) {
    const { index, token } = job;
    if (token !== freezeSmooth.tokens[index]) return;
    freezeSmooth.done[index] = false;
    // Race: the phone's own video seek and the server frame grab start together.
    // Whichever is ready first is drawn on top; the old picture stays until then.
    const videoTry = videoFreezePreview(index, token).catch(() => false);
    const serverTry = serverFreezePreviewNoBlank(index, token).catch(() => {});
    const videoOk = await videoTry;
    if (!videoOk) await serverTry;
  }

  function pumpFreezeJobs() {
    const F = freezeSmooth;
    if (F.busy || !F.pending) return;
    const job = F.pending;
    F.pending = null;
    F.busy = true;
    runFreezeJob(job).catch(() => {}).then(() => {
      F.busy = false;
      pumpFreezeJobs();
    });
  }

  async function previewFreeze(index) {
    if (guestEditsLocked) {
      notifyLocked();
      return;
    }
    const parts = freezeCardParts(index);
    if (!parts) return;
    const F = freezeSmooth;
    const token = ++F.tokens[index];
    // Rapid taps: wait a moment and only fetch/seek the last chosen time.
    window.clearTimeout(F.timers[index]);
    F.timers[index] = window.setTimeout(() => {
      F.pending = { index, token };
      pumpFreezeJobs();
    }, FREEZE_PREVIEW_DEBOUNCE_MS);
  }

  function warmFreezeVideo() {
    // Start loading the session video once the arrows exist, so the first tap is instant.
    try { ensureFreezeVideo(); } catch (_) {}
  }

  function addFreezeAdjustControls() {
    const cards = qsa("#stills-grid .card");
    if (!cards.length) return;

    cards.forEach((card, idx) => {
      if (qs(".freeze-adjust-row", card)) return;

      // Freeze cards no longer always have .actions (download/share removed).
      // Mount controls after the media wrap, or at end of the card.
      const mountAfter = qs(".media-wrap", card) || qs(".actions", card);

      const row = document.createElement("div");
      row.className = "freeze-adjust-row";
      row.style.display = "flex";
      row.style.gap = "6px";
      row.style.alignItems = "center";
      row.style.justifyContent = "space-between";
      row.style.padding = "0 16px 12px 16px";
      row.style.flexWrap = "nowrap";

      const back = document.createElement("button");
      back.className = "btn alt";
      back.type = "button";
      back.textContent = "◀";

      const label = document.createElement("div");
      label.className = "freeze-adjust-readout";
      label.style.minWidth = "56px";
      label.style.textAlign = "center";
      label.style.fontSize = "13px";
      label.style.color = "rgba(255,255,255,0.86)";
      label.textContent = "+0.0s";

      const fwd = document.createElement("button");
      fwd.className = "btn alt";
      fwd.type = "button";
      fwd.textContent = "▶";

      back.addEventListener("click", async () => {
        if (guestEditsLocked) { notifyLocked(); return; }
        freezeOffsets[idx] = Math.max(-2.5, (freezeOffsets[idx] || 0) - 0.2);
        updateFreezeOffsetLabels();
        track("freeze_changed", `Freeze ${idx + 1}`, `${freezeOffsets[idx].toFixed(1)}s`);
        await previewFreeze(idx);
      });

      fwd.addEventListener("click", async () => {
        if (guestEditsLocked) { notifyLocked(); return; }
        freezeOffsets[idx] = Math.min(2.5, (freezeOffsets[idx] || 0) + 0.2);
        updateFreezeOffsetLabels();
        track("freeze_changed", `Freeze ${idx + 1}`, `${freezeOffsets[idx].toFixed(1)}s`);
        await previewFreeze(idx);
      });

      row.appendChild(back);
      row.appendChild(label);
      row.appendChild(fwd);

      if (mountAfter && mountAfter.parentNode === card) {
        if (mountAfter.nextSibling) {
          card.insertBefore(row, mountAfter.nextSibling);
        } else {
          card.appendChild(row);
        }
      } else {
        card.appendChild(row);
      }
    });

    updateFreezeOffsetLabels();
    warmFreezeVideo();
  }

  async function loadMotionPreviewInfo(type, ui) {
    if (guestEditsLocked) {
      notifyLocked();
      return;
    }
    const core = window.InstapicCore;
    const code = core?.getCodeFromUrl?.();
    if (!code || !core?.API_BASE) return;

    ui.readout.textContent = "Loading…";
    try {
      const res = await fetch(
        `${core.API_BASE}/api/motion-preview-info/${encodeURIComponent(code)}`
      );
      let data = {};
      try { data = await res.json(); } catch (_) {}
      if (!res.ok || data.ok === false || !data.url) {
        if (data.error === "guest_edits_locked") {
          guestEditsLocked = true;
          applyEditLockUi();
          notifyLocked();
        }
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      ui.slider.max = String(Number(data.duration || 0));
      ui.slider.value = String(Number(data.duration || 0) / 2);
      const sliderSelected = Number(ui.slider.value);
      ui.duration = Number(data.duration || 0);
      ui.readout.textContent = `${sliderSelected.toFixed(1)}s`;
      ui.videoUrl = `${core.API_BASE}${data.url}`;
      if (type === "gif") gifStart = Math.max(0, sliderSelected - 2.75);
      if (type === "boomerang") boomerangStart = Math.max(0, sliderSelected - 2.0);
      // Fetch the whole session video in the background now, so arrow taps
      // later just jump frames locally (same as the freeze-frame arrows).
      try {
        if (!ui.preloadVideo) {
          const pv = document.createElement("video");
          pv.className = "motion-source-preview";
          pv.muted = true;
          pv.playsInline = true;
          pv.setAttribute("playsinline", "");
          pv.setAttribute("muted", "");
          pv.preload = "auto";
          pv.controls = false;
          pv.src = ui.videoUrl;
          ui.preloadVideo = pv;
          try { pv.load(); } catch (_) {}
        }
      } catch (_) {}
    } catch (err) {
      console.error("motion preview info failed", type, err);
      ui.readout.textContent = "Preview failed";
    }
  }

  function setMotionLoading(ui, visible) {
    if (!ui.loadingEl || !ui.loadingEl.isConnected) {
      const banner = document.createElement("div");
      banner.className = "motion-loading-banner";
      banner.textContent = "Loading your chosen moment…";
      banner.style.position = "absolute";
      banner.style.inset = "0";
      banner.style.display = "none";
      banner.style.alignItems = "center";
      banner.style.justifyContent = "center";
      banner.style.padding = "18px";
      banner.style.textAlign = "center";
      banner.style.fontWeight = "800";
      banner.style.color = "white";
      banner.style.background = "rgba(35, 20, 30, 0.62)";
      banner.style.backdropFilter = "blur(2px)";
      banner.style.zIndex = "4";
      banner.style.pointerEvents = "none";
      ui.frame.appendChild(banner);
      ui.loadingEl = banner;
    }
    ui.loadingEl.style.display = visible ? "flex" : "none";
  }

  function playMotionPreview(type, ui) {
    if (guestEditsLocked) {
      notifyLocked();
      return;
    }
    if (!ui.videoUrl) return;

    const selected = Number(ui.slider.value);
    if (type === "gif") {
      gifStart = Math.max(
        0, Math.min(selected - 2.75, Math.max(0, Number(ui.duration || 0) - 5.5))
      );
    }
    if (type === "boomerang") {
      boomerangStart = Math.max(
        0, Math.min(selected - 2.0, Math.max(0, Number(ui.duration || 0) - 4.0))
      );
    }

    window.clearTimeout(ui.stopTimer);
    window.clearInterval(ui.stopWatcher);
    ui.playRequest += 1;
    const playRequest = ui.playRequest;

    let video = ui.frame.querySelector("video.motion-source-preview");
    if (!video && ui.preloadVideo) {
      video = ui.preloadVideo;
      video.style.width = "100%";
      video.style.height = "100%";
      video.style.objectFit = "cover";
      ui.frame.replaceChildren(video);
    }
    if (!video) {
      video = document.createElement("video");
      video.className = "motion-source-preview";
      video.src = ui.videoUrl;
      video.muted = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.preload = "auto";
      video.controls = false;
      video.style.width = "100%";
      video.style.height = "100%";
      video.style.objectFit = "cover";
      ui.frame.replaceChildren(video);
      video.load();
    }
    // Only cover the picture while the session video is loading for the first time.
    // Later arrow taps keep the current frame showing until the new one is ready.
    const motionAlreadyShown = video.readyState >= 2 && video.videoWidth > 0;
    if (!motionAlreadyShown) setMotionLoading(ui, true);
    else setMotionLoading(ui, false);

    const start = Math.max(0, selected);
    const showSelectedFrame = () => {
      if (playRequest !== ui.playRequest) return;
      video.pause();
      try { video.currentTime = start; } catch (_) {}
      const holdFrame = () => {
        if (playRequest !== ui.playRequest) return;
        video.pause();
      };
      if (Math.abs(video.currentTime - start) < 0.08) holdFrame();
      else video.addEventListener("seeked", holdFrame, { once: true });
    };
    if (video.readyState >= 1) showSelectedFrame();
    else video.addEventListener("loadedmetadata", showSelectedFrame, { once: true });
    video.addEventListener("error", () => setMotionLoading(ui, false), { once: true });
  }

  function playMotionExcerpt(type, ui) {
    if (guestEditsLocked || !ui.videoUrl) return;
    const video = ui.frame.querySelector("video.motion-source-preview");
    if (!video) return;

    window.clearTimeout(ui.stopTimer);
    window.clearInterval(ui.stopWatcher);
    ui.playRequest += 1;
    const playRequest = ui.playRequest;
    const chosen = Number(ui.slider.value);
    const sourceLength = type === "gif" ? 5.5 : 4.0;
    const start = Math.max(0, Math.min(
      chosen - (sourceLength / 2),
      Math.max(0, Number(ui.duration || 0) - sourceLength)
    ));
    const end = start + sourceLength;

    if (type === "gif") gifStart = start;
    if (type === "boomerang") boomerangStart = start;

    const stopExcerpt = () => {
      if (playRequest !== ui.playRequest) return;
      video.pause();
      setMotionLoading(ui, false);
      window.clearTimeout(ui.stopTimer);
      window.clearInterval(ui.stopWatcher);
      try { video.currentTime = chosen; } catch (_) {}
    };
    const beginExcerpt = () => {
      if (playRequest !== ui.playRequest) return;
      video.addEventListener("playing", () => setMotionLoading(ui, false), { once: true });
      const promise = video.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch(() => setMotionLoading(ui, false));
      }
      ui.stopWatcher = window.setInterval(() => {
        if (video.currentTime >= end || video.currentTime < start - 0.1) {
          stopExcerpt();
        }
      }, 50);
      ui.stopTimer = window.setTimeout(stopExcerpt, (sourceLength * 1000) + 250);
    };

    video.pause();
    try { video.currentTime = start; } catch (_) {}
    if (Math.abs(video.currentTime - start) < 0.08) beginExcerpt();
    else video.addEventListener("seeked", beginExcerpt, { once: true });
  }

  function addMotionChoice(type, frameId) {
    const frame = qs(`#${frameId}`);
    const card = frame?.closest(".card");
    if (!card || qs(`.motion-choice[data-type="${type}"]`, card)) return;

    const wrap = document.createElement("div");
    wrap.className = "motion-choice";
    wrap.dataset.type = type;
    wrap.style.padding = "0 16px 14px";

    const title = document.createElement("div");
    title.textContent = `Choose ${type === "gif" ? "GIF" : "Boomerang"} moment`;
    title.style.fontWeight = "700";
    title.style.marginBottom = "8px";

    // The generated motion and selected still share one portrait viewer.
    // This avoids showing GIF/Boomerang twice on the same card.
    frame.style.aspectRatio = "752 / 1376";
    frame.style.height = "auto";
    frame.style.overflow = "hidden";
    frame.style.position = "relative";

    const controls = document.createElement("div");
    controls.style.display = "flex";
    controls.style.alignItems = "center";
    controls.style.justifyContent = "space-between";
    controls.style.gap = "6px";
    controls.style.marginTop = "9px";

    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "30";
    slider.step = "0.2";
    slider.value = "0";
    slider.hidden = true;
    slider.setAttribute("aria-label", `Choose ${type} moment`);

    const back = document.createElement("button");
    back.className = "btn alt";
    back.type = "button";
    back.textContent = "◀";

    const readout = document.createElement("div");
    readout.style.minWidth = "56px";
    readout.style.textAlign = "center";
    readout.style.fontVariantNumeric = "tabular-nums";
    readout.textContent = "Loading…";

    const fwd = document.createElement("button");
    fwd.className = "btn alt";
    fwd.type = "button";
    fwd.textContent = "▶";

    const hint = document.createElement("div");
    hint.textContent = type === "gif"
      ? "Tap through the recording. When you stop, the 5.5-second moment around your chosen frame will play."
      : "Tap through the recording. When you stop, the chosen four seconds will play; the finished Boomerang reverses them for eight seconds.";
    hint.style.fontSize = "12px";
    hint.style.opacity = "0.78";
    hint.style.marginTop = "6px";

    controls.appendChild(back);
    controls.appendChild(readout);
    controls.appendChild(fwd);
    controls.appendChild(slider);
    wrap.appendChild(title);
    wrap.appendChild(controls);
    wrap.appendChild(hint);

    const actions = qs(".actions", card);
    if (actions) card.insertBefore(wrap, actions);
    else card.appendChild(wrap);

    const ui = {
      slider,
      readout,
      frame,
      videoUrl: "",
      previewTimer: 0,
      stopTimer: 0,
      stopWatcher: 0,
      playRequest: 0,
      duration: 0,
      loadingEl: null
    };

    const moveMoment = (amount) => {
      if (guestEditsLocked) { notifyLocked(); return; }
      const next = Math.max(
        0,
        Math.min(Number(slider.max || 0), Number(slider.value || 0) + amount)
      );
      slider.value = String(next);
      readout.textContent = `${Number(slider.value).toFixed(1)}s`;
      track("motion_changed", type === "gif" ? "GIF" : "Boomerang", readout.textContent);
      window.clearTimeout(ui.previewTimer);
      playMotionPreview(type, ui);
      ui.previewTimer = window.setTimeout(() => playMotionExcerpt(type, ui), 650);
    };
    back.addEventListener("click", () => moveMoment(-0.5));
    fwd.addEventListener("click", () => moveMoment(0.5));

    // Initialise the cursor without replacing the current generated motion.
    // Arrow taps seek to a still; playback starts only after tapping stops.
    loadMotionPreviewInfo(type, ui);
  }

  function addApplyFreezeChangesButton() {
    const grid = qs("#stills-grid");
    if (!grid || qs("#apply-freeze-btn")) return;

    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.justifyContent = "center";
    wrap.style.margin = "18px 0 0 0";

    const btn = document.createElement("button");
    btn.id = "apply-freeze-btn";
    btn.className = "btn";
    btn.type = "button";
    btn.textContent = COPY.applyFreezeChanges;

    btn.addEventListener("click", async () => {
      if (guestEditsLocked) {
        notifyLocked();
        return;
      }
      const core = window.InstapicCore;
      const code = core?.getCodeFromUrl?.();
      if (!code || !core?.API_BASE) return;

      const old = btn.textContent;
      btn.textContent = "Applying...";
      btn.disabled = true;
      track("bonus_create_started", "Bonus set", "");

      try {
        const res = await fetch(
          `${core.API_BASE}/api/update-bonus-choices/${encodeURIComponent(code)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              offsets: freezeOffsets,
              gif_start: gifStart,
              boomerang_start: boomerangStart
            })
          }
        );

        let data = {};
        try { data = await res.json(); } catch (_) {}

        if (!res.ok || data.ok === false) {
          if (data.error === "guest_edits_locked") {
            guestEditsLocked = true;
            applyEditLockUi();
            notifyLocked();
          }
          throw new Error(data.error || `HTTP ${res.status}`);
        }

        btn.textContent = "Done";
        track("bonus_create_completed", "Bonus set", "");
        setTimeout(() => {
          window.location.reload();
        }, 800);
      } catch (err) {
        console.error("freeze update failed", err);
        track("bonus_create_failed", "Bonus set", String(err?.message || err));
        btn.textContent = "Failed";
        setTimeout(() => {
          btn.textContent = old;
          btn.disabled = false;
          applyEditLockUi();
        }, 1600);
      }
    });

    wrap.appendChild(btn);
    // Sit directly under freeze frames, above footer nav (if present)
    const foot = qs(".bonus-foot");
    if (foot && foot.parentNode === grid.parentNode) {
      grid.parentNode.insertBefore(wrap, foot);
    } else if (grid.nextSibling) {
      grid.parentNode.insertBefore(wrap, grid.nextSibling);
    } else {
      grid.parentNode.appendChild(wrap);
    }
  }

  function injectButtons() {
    addShuffleAllButton();
    addMotionChoice("boomerang", "boomerang-frame");
    addMotionChoice("gif", "gif-frame");
    addFreezeAdjustControls();
    addApplyFreezeChangesButton();
    ensureHostLockControls();
    applyEditLockUi();
  }

  function initPatch() {
    removeSessionVideoSection();
    applyCopy();
    tightenFreezeButtonsOnMobile();
    polishCards();
    patchShareButtons();
    ensureHostLockControls();
    refreshHostLockContext();
  }

  document.addEventListener("instapic:bonus-meta", () => {
    ensureHostLockControls();
    refreshHostLockContext();
  });

  document.addEventListener("DOMContentLoaded", () => {
    initPatch();
  });
  window.addEventListener("load", () => {
    initPatch();
    injectButtons();
  });
  setTimeout(initPatch, 600);
  setTimeout(initPatch, 1600);
  setTimeout(injectButtons, 1200);
  setTimeout(injectButtons, 2500);
  setTimeout(injectButtons, 4500);
  setTimeout(patchShareButtons, 1800);
  setTimeout(refreshHostLockContext, 2000);
})();
