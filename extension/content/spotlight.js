(() => {
  "use strict";

  if (window.__SAARTHI__ && window.__SAARTHI__.spotlight) return;

  window.__SAARTHI__ = window.__SAARTHI__ || {};

  const OVERLAY_ROOT_ID = "saarthi-overlay-root";
  const RING_ID = "saarthi-spotlight-ring";
  const PILL_ID = "saarthi-spotlight-pill";
  const BADGE_ID = "saarthi-demo-replay-badge";

  const RING_PADDING = 4;
  const PILL_GAP = 10;
  const PILL_MARGIN = 8;

  const COLORS = {
    amber: "#f59e0b",
    saffron: "#ea580c",
    blue: "#2563eb",
    pillBg: "#111827",
    pillText: "#ffffff",
    bluePillBg: "#1e3a8a",
  };

  let overlayRoot = null;
  let shadowRoot = null;
  let containerEl = null;
  let ringEl = null;
  let pillEl = null;
  let badgeEl = null;

  let activeEl = null;
  let activeOptions = null;
  let rafId = null;
  let scrollListenerAttached = false;
  let resizeListenerAttached = false;
  let demoReplayActive = false;

  function log(...args) {
    try {
      console.log("[Saarthi Spotlight]", ...args);
    } catch (_) {
      /* noop */
    }
  }

  function ensureOverlay() {
    if (overlayRoot && overlayRoot.isConnected && shadowRoot) {
      return true;
    }

    const host = document.body || document.documentElement;
    if (!host) return false;

    let existing = document.getElementById(OVERLAY_ROOT_ID);
    if (existing && existing.__saarthiShadowRoot) {
      overlayRoot = existing;
      shadowRoot = existing.__saarthiShadowRoot;
      containerEl = shadowRoot.querySelector("#saarthi-spotlight-container");
      ringEl = shadowRoot.querySelector("#" + RING_ID);
      pillEl = shadowRoot.querySelector("#" + PILL_ID);
      badgeEl = shadowRoot.querySelector("#" + BADGE_ID);
      return true;
    }

    overlayRoot = document.createElement("div");
    overlayRoot.id = OVERLAY_ROOT_ID;
    overlayRoot.style.cssText = [
      "position: fixed",
      "inset: 0",
      "pointer-events: none",
      "z-index: 2147483647",
      "margin: 0",
      "padding: 0",
      "border: 0",
      "background: transparent",
      "overflow: visible",
    ].join(";");

    shadowRoot = overlayRoot.attachShadow({ mode: "closed" });
    overlayRoot.__saarthiShadowRoot = shadowRoot;

    const style = document.createElement("style");
    style.textContent = `
      :host {
        all: initial;
      }
      #saarthi-spotlight-container {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 2147483647;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      }
      #${RING_ID} {
        position: fixed;
        pointer-events: none;
        box-sizing: border-box;
        border-radius: 10px;
        border: 3px solid ${COLORS.amber};
        box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.35), 0 0 18px 4px rgba(234, 88, 12, 0.55);
        background: rgba(245, 158, 11, 0.08);
        display: none;
        transition: opacity 120ms ease-out;
        z-index: 2147483647;
      }
      #${RING_ID}.saarthi-ring-amber {
        border-color: ${COLORS.amber};
        box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.35), 0 0 18px 4px rgba(234, 88, 12, 0.55);
        background: rgba(245, 158, 11, 0.08);
        animation: saarthi-pulse-amber 1.4s ease-in-out infinite;
      }
      #${RING_ID}.saarthi-ring-blue {
        border-color: ${COLORS.blue};
        box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.30), 0 0 14px 2px rgba(37, 99, 235, 0.45);
        background: rgba(37, 99, 235, 0.08);
        animation: none;
      }
      @keyframes saarthi-pulse-amber {
        0% {
          box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.35), 0 0 18px 4px rgba(234, 88, 12, 0.55);
        }
        50% {
          box-shadow: 0 0 0 6px rgba(245, 158, 11, 0.20), 0 0 26px 8px rgba(234, 88, 12, 0.70);
        }
        100% {
          box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.35), 0 0 18px 4px rgba(234, 88, 12, 0.55);
        }
      }
      #${PILL_ID} {
        position: fixed;
        pointer-events: none;
        box-sizing: border-box;
        display: none;
        max-width: 320px;
        padding: 8px 14px;
        border-radius: 999px;
        background: ${COLORS.pillBg};
        color: ${COLORS.pillText};
        font-size: 13px;
        font-weight: 700;
        line-height: 1.25;
        letter-spacing: 0.01em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
        border: 1px solid rgba(255, 255, 255, 0.14);
        z-index: 2147483647;
      }
      #${PILL_ID}.saarthi-pill-blue {
        background: ${COLORS.bluePillBg};
        border-color: rgba(255, 255, 255, 0.22);
      }
      #${BADGE_ID} {
        position: fixed;
        top: 12px;
        right: 12px;
        pointer-events: none;
        background: #dc2626;
        color: #fff;
        font-weight: 800;
        font-size: 12px;
        letter-spacing: 0.06em;
        padding: 6px 12px;
        border-radius: 6px;
        border: 2px solid #fff;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
        z-index: 2147483647;
        display: none;
        white-space: nowrap;
      }
    `;

    containerEl = document.createElement("div");
    containerEl.id = "saarthi-spotlight-container";

    ringEl = document.createElement("div");
    ringEl.id = RING_ID;

    pillEl = document.createElement("div");
    pillEl.id = PILL_ID;

    badgeEl = document.createElement("div");
    badgeEl.id = BADGE_ID;
    badgeEl.textContent = "DEMO REPLAY MODE";

    containerEl.appendChild(ringEl);
    containerEl.appendChild(pillEl);
    containerEl.appendChild(badgeEl);

    shadowRoot.appendChild(style);
    shadowRoot.appendChild(containerEl);

    host.appendChild(overlayRoot);

    if (demoReplayActive) {
      badgeEl.style.display = "block";
    }

    return true;
  }

  function isPrivateInput(el) {
    try {
      const sanitizer = window.__SAARTHI__ && window.__SAARTHI__.sanitizer;
      if (sanitizer && typeof sanitizer.classifyKind === "function") {
        return sanitizer.classifyKind(el) === "private_text_input";
      }
    } catch (_) {
      /* noop */
    }
    return false;
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    try {
      const sanitizer = window.__SAARTHI__ && window.__SAARTHI__.sanitizer;
      if (sanitizer && typeof sanitizer.isElementActuallyVisible === "function") {
        return !!sanitizer.isElementActuallyVisible(el);
      }
    } catch (_) {
      /* noop */
    }
    try {
      const rect = el.getBoundingClientRect();
      return rect.width >= 4 && rect.height >= 4;
    } catch (_) {
      return false;
    }
  }

  function extractSafeText(el) {
    if (!el) return "";
    const privateInput = isPrivateInput(el);

    const readAttr = (name) => {
      try {
        const v = el.getAttribute(name);
        return typeof v === "string" ? v.trim() : "";
      } catch (_) {
        return "";
      }
    };

    const ariaLabel = readAttr("aria-label");
    if (ariaLabel) return ariaLabel;

    const placeholder = readAttr("placeholder");
    if (placeholder) return placeholder;

    const title = readAttr("title");
    if (title) return title;

    const name = readAttr("name");
    if (name) return name;

    const id = readAttr("id");
    if (id) return id;

    if (privateInput) {
      const type = readAttr("type");
      return type ? `[${type} input]` : "[private input]";
    }

    try {
      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (text) return text.slice(0, 120);
    } catch (_) {
      /* noop */
    }

    const type = readAttr("type");
    if (type) return `[${type}]`;

    return "";
  }

  function getTag(el) {
    try {
      return (el.tagName || "").toLowerCase();
    } catch (_) {
      return "";
    }
  }

  function roundRect(rect) {
    return {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
    };
  }

  function positionElements() {
    if (!activeEl || !ringEl || !pillEl) return;
    if (!activeEl.isConnected) {
      clear();
      return;
    }

    let rect;
    try {
      rect = activeEl.getBoundingClientRect();
    } catch (_) {
      return;
    }

    if (!rect || rect.width < 1 || rect.height < 1) {
      return;
    }

    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;

    const ringLeft = rect.left - RING_PADDING;
    const ringTop = rect.top - RING_PADDING;
    const ringWidth = rect.width + RING_PADDING * 2;
    const ringHeight = rect.height + RING_PADDING * 2;

    ringEl.style.left = `${Math.round(ringLeft)}px`;
    ringEl.style.top = `${Math.round(ringTop)}px`;
    ringEl.style.width = `${Math.round(ringWidth)}px`;
    ringEl.style.height = `${Math.round(ringHeight)}px`;
    ringEl.style.display = "block";

    const pillRect = pillEl.getBoundingClientRect();
    const pillWidth = pillRect.width || 200;
    const pillHeight = pillRect.height || 32;

    let pillLeft = rect.left + rect.width / 2 - pillWidth / 2;
    if (pillLeft < PILL_MARGIN) pillLeft = PILL_MARGIN;
    if (pillLeft + pillWidth > vw - PILL_MARGIN) {
      pillLeft = Math.max(PILL_MARGIN, vw - PILL_MARGIN - pillWidth);
    }

    let pillTop = rect.top - pillHeight - PILL_GAP;
    if (pillTop < PILL_MARGIN) {
      pillTop = rect.bottom + PILL_GAP;
    }
    if (pillTop + pillHeight > vh - PILL_MARGIN) {
      pillTop = Math.max(PILL_MARGIN, vh - PILL_MARGIN - pillHeight);
    }

    pillEl.style.left = `${Math.round(pillLeft)}px`;
    pillEl.style.top = `${Math.round(pillTop)}px`;
    pillEl.style.display = "block";
  }

  function onReposition() {
    positionElements();
  }

  function startTracking() {
    if (!scrollListenerAttached) {
      window.addEventListener("scroll", onReposition, true);
      scrollListenerAttached = true;
    }
    if (!resizeListenerAttached) {
      window.addEventListener("resize", onReposition);
      resizeListenerAttached = true;
    }
    if (rafId === null) {
      const tick = () => {
        if (!activeEl) {
          rafId = null;
          return;
        }
        positionElements();
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function stopTracking() {
    if (scrollListenerAttached) {
      window.removeEventListener("scroll", onReposition, true);
      scrollListenerAttached = false;
    }
    if (resizeListenerAttached) {
      window.removeEventListener("resize", onReposition);
      resizeListenerAttached = false;
    }
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function hideSpotlightElements() {
    if (ringEl) {
      ringEl.style.display = "none";
      ringEl.className = "";
    }
    if (pillEl) {
      pillEl.style.display = "none";
      pillEl.className = "";
      pillEl.textContent = "";
    }
  }

  function clear() {
    stopTracking();
    activeEl = null;
    activeOptions = null;
    hideSpotlightElements();
  }

  function applyModeStyling(mode, stepNumber, pillText) {
    if (!ringEl || !pillEl) return;

    const stepLabel = typeof stepNumber === "number" && stepNumber > 0 ? `Step ${stepNumber} · ` : "";

    if (mode === "PRIVACY_PAUSE" || mode === "GOAL_COMPLETE") {
      ringEl.className = "saarthi-ring-blue";
      pillEl.className = "saarthi-pill-blue";
      pillEl.textContent = "🔒 Saarthi Paused — Type Privately";
      return;
    }

    ringEl.className = "saarthi-ring-amber";
    pillEl.className = "";

    if (mode === "SELECT_CHOICE") {
      pillEl.textContent = `${stepLabel}${pillText || "Choose Your Option"}`;
    } else {
      pillEl.textContent = `${stepLabel}${pillText || "Click Here"}`;
    }
  }

  function highlight(targetId, options) {
    const opts = options && typeof options === "object" ? options : {};
    const mode = opts.mode || "GUIDE";
    const stepNumber = typeof opts.stepNumber === "number" ? opts.stepNumber : 0;
    const pillText = typeof opts.pillText === "string" ? opts.pillText : "";

    if (!targetId || typeof targetId !== "string") {
      clear();
      log("NOT_FOUND", targetId);
      return { ok: false, status: "NOT_FOUND", targetId };
    }

    let el = null;
    try {
      const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(targetId) : targetId.replace(/"/g, '\\"');
      el = document.querySelector(`[data-saarthi-id="${escaped}"]`);
    } catch (_) {
      el = null;
    }

    if (!el || !el.isConnected || !isElementVisible(el)) {
      clear();
      log("NOT_FOUND", targetId);
      return { ok: false, status: "NOT_FOUND", targetId };
    }

    if (!ensureOverlay()) {
      log("NOT_FOUND", targetId);
      return { ok: false, status: "NOT_FOUND", targetId };
    }

    try {
      el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    } catch (_) {
      /* noop */
    }

    activeEl = el;
    activeOptions = { mode, stepNumber, pillText };

    applyModeStyling(mode, stepNumber, pillText);

    positionElements();
    startTracking();

    const rect = el.getBoundingClientRect();
    const safeRect = roundRect(rect);
    const tag = getTag(el);
    const text = extractSafeText(el);

    return {
      ok: true,
      status: "FOUND",
      targetId,
      tag,
      text,
      rect: safeRect,
    };
  }

  function setDemoReplay(active) {
    demoReplayActive = !!active;
    if (!ensureOverlay()) return;
    if (!badgeEl) return;
    badgeEl.style.display = demoReplayActive ? "block" : "none";
  }

  function isDemoReplay() {
    return demoReplayActive;
  }

  window.__SAARTHI__.spotlight = {
    highlight,
    clear,
    setDemoReplay,
    isDemoReplay,
  };
})();
