(() => {
  "use strict";

  if (window.__SAARTHI__ && window.__SAARTHI__.watcher) return;

  window.__SAARTHI__ = window.__SAARTHI__ || {};

  // ---------------------------------------------------------------------------
  // Module-level state
  // ---------------------------------------------------------------------------
  let active = false;
  let callbacks = {};
  let currentTargetId = null;
  let expectedAction = null;
  let lastVisibleNavCount = 0;

  let mutationObserver = null;
  let mutationDebounceTimer = null;
  let hoverDebounceTimer = null;

  // Track pending timers so stop() can clear them all.
  const pendingTimers = new Set();

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  function isOurHost(target) {
    try {
      const sanitizer = window.__SAARTHI__ && window.__SAARTHI__.sanitizer;
      if (sanitizer && typeof sanitizer.isOurHost === "function") {
        return !!sanitizer.isOurHost(target);
      }
    } catch (_) {
      // ignore
    }
    return false;
  }

  function scrubSensitiveText(text) {
    try {
      const sanitizer = window.__SAARTHI__ && window.__SAARTHI__.sanitizer;
      if (sanitizer && typeof sanitizer.scrubSensitiveText === "function") {
        return sanitizer.scrubSensitiveText(text || "");
      }
    } catch (_) {
      // ignore
    }
    return String(text || "");
  }

  function collectSnapshot() {
    try {
      const sanitizer = window.__SAARTHI__ && window.__SAARTHI__.sanitizer;
      if (sanitizer && typeof sanitizer.collectSnapshot === "function") {
        return sanitizer.collectSnapshot();
      }
    } catch (_) {
      // ignore
    }
    return null;
  }

  function currentUrl() {
    return location.origin + location.pathname;
  }

  function scheduleTimer(fn, delay) {
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      if (!active) return;
      try {
        fn();
      } catch (_) {
        // ignore callback errors
      }
    }, delay);
    pendingTimers.add(id);
    return id;
  }

  function clearAllTimers() {
    for (const id of pendingTimers) {
      clearTimeout(id);
    }
    pendingTimers.clear();
    if (mutationDebounceTimer) {
      clearTimeout(mutationDebounceTimer);
      mutationDebounceTimer = null;
    }
    if (hoverDebounceTimer) {
      clearTimeout(hoverDebounceTimer);
      hoverDebounceTimer = null;
    }
  }

  function countVisibleNavItems(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.elements)) return 0;
    let count = 0;
    for (const e of snapshot.elements) {
      if (!e) continue;
      if (e.is_visible && (e.tag === "a" || (typeof e.parent_menu === "string" && e.parent_menu !== ""))) {
        count++;
      }
    }
    return count;
  }

  // ---------------------------------------------------------------------------
  // Click handler (capture phase)
  // ---------------------------------------------------------------------------
  function onClickCapture(event) {
    if (!active) return;
    if (isOurHost(event.target)) return;
    if (!currentTargetId) return;

    const target = event.target;
    if (!target || typeof target.closest !== "function") return;

    // 1) Did the user click our current target?
    let matchedTarget = null;
    try {
      matchedTarget = target.closest('[data-saarthi-id="' + CSS.escape(currentTargetId) + '"]');
    } catch (_) {
      matchedTarget = null;
    }

    if (matchedTarget) {
      const urlBefore = currentUrl();
      const targetIdAtClick = currentTargetId;
      scheduleTimer(() => {
        if (currentUrl() === urlBefore) {
          if (typeof callbacks.onTargetClicked === "function") {
            callbacks.onTargetClicked({ targetId: targetIdAtClick });
          }
        }
      }, 150);
      return;
    }

    // 2) Otherwise, check for any other interactive element.
    const interactiveEl = target.closest(
      'a, button, [role="button"], [role="menuitem"], [role="tab"], summary, input[type="submit"], input[type="button"]'
    );
    if (!interactiveEl) return;

    // Read a safe scrubbed label without touching input value attributes.
    const rawLabel =
      interactiveEl.innerText ||
      interactiveEl.textContent ||
      interactiveEl.getAttribute("aria-label") ||
      interactiveEl.getAttribute("value") ||
      "";
    const safeText = scrubSensitiveText(rawLabel);

    const urlBefore = currentUrl();
    scheduleTimer(() => {
      if (currentUrl() === urlBefore) {
        if (typeof callbacks.onOtherClicked === "function") {
          callbacks.onOtherClicked({ clicked_text: safeText });
        }
      }
    }, 700);
  }

  // ---------------------------------------------------------------------------
  // Change handler (capture phase)
  // ---------------------------------------------------------------------------
  function onChoiceChange(event) {
    if (!active) return;
    if (isOurHost(event.target)) return;

    const target = event.target;
    if (!target || !target.tagName) return;

    const tag = target.tagName.toLowerCase();
    let isChoice = false;

    if (tag === "select") {
      isChoice = true;
    } else if (tag === "input") {
      const type = (target.getAttribute("type") || "").toLowerCase();
      if (type === "checkbox" || type === "radio") {
        isChoice = true;
      }
    }

    if (!isChoice) return;

    const urlBefore = currentUrl();
    const targetId = target.getAttribute("data-saarthi-id") || "";

    scheduleTimer(() => {
      if (currentUrl() === urlBefore) {
        if (typeof callbacks.onChoiceMade === "function") {
          callbacks.onChoiceMade({ targetId });
        }
      }
    }, 500);
  }

  // ---------------------------------------------------------------------------
  // Hover / focus / transition handlers (capture phase)
  // ---------------------------------------------------------------------------
  function isNavRelated(target) {
    if (!target || typeof target.closest !== "function") return false;
    try {
      return !!target.closest(
        "nav, .navbar, .dropdown, .dropdown-menu, ul, li, [aria-expanded]"
      );
    } catch (_) {
      return false;
    }
  }

  function handleHoverSignal(event) {
    if (!active) return;
    if (isOurHost(event.target)) return;
    if (!isNavRelated(event.target)) return;

    if (hoverDebounceTimer) {
      clearTimeout(hoverDebounceTimer);
      hoverDebounceTimer = null;
    }

    hoverDebounceTimer = scheduleTimer(() => {
      hoverDebounceTimer = null;
      const snapshot = collectSnapshot();
      if (!snapshot) return;

      const visibleCount = countVisibleNavItems(snapshot);
      const expanded =
        visibleCount > lastVisibleNavCount ||
        (expectedAction === "HOVER_OR_CLICK" && visibleCount > lastVisibleNavCount);

      if (expanded) {
        lastVisibleNavCount = visibleCount;
        if (typeof callbacks.onMenuExpanded === "function") {
          callbacks.onMenuExpanded(snapshot);
        }
      } else {
        // Keep the baseline in sync so we don't drift.
        lastVisibleNavCount = visibleCount;
      }
    }, 150);
  }

  // ---------------------------------------------------------------------------
  // MutationObserver
  // ---------------------------------------------------------------------------
  function startMutationObserver() {
    if (mutationObserver) {
      mutationObserver.disconnect();
      mutationObserver = null;
    }

    const root = document.body || document.documentElement;
    if (!root || typeof MutationObserver === "undefined") return;

    mutationObserver = new MutationObserver((mutations) => {
      if (!active) return;

      let relevant = false;
      for (const m of mutations) {
        if (!isOurHost(m.target)) {
          relevant = true;
          break;
        }
      }
      if (!relevant) return;

      if (mutationDebounceTimer) return; // already scheduled

      mutationDebounceTimer = scheduleTimer(() => {
        mutationDebounceTimer = null;
        if (typeof callbacks.onDomMutated === "function") {
          callbacks.onDomMutated();
        }
      }, 600);
    });

    mutationObserver.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "aria-expanded"],
    });
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------
  function start(cbs) {
    // Clean up any prior run first.
    stop();

    callbacks = cbs && typeof cbs === "object" ? cbs : {};
    active = true;

    // Initialize baseline visible nav count.
    const initialSnapshot = collectSnapshot();
    lastVisibleNavCount = countVisibleNavItems(initialSnapshot);

    document.addEventListener("click", onClickCapture, { capture: true });
    document.addEventListener("change", onChoiceChange, { capture: true });
    document.addEventListener("mouseover", handleHoverSignal, { capture: true });
    document.addEventListener("focusin", handleHoverSignal, { capture: true });
    document.addEventListener("transitionend", handleHoverSignal, { capture: true });

    startMutationObserver();
  }

  function stop() {
    active = false;

    document.removeEventListener("click", onClickCapture, { capture: true });
    document.removeEventListener("change", onChoiceChange, { capture: true });
    document.removeEventListener("mouseover", handleHoverSignal, { capture: true });
    document.removeEventListener("focusin", handleHoverSignal, { capture: true });
    document.removeEventListener("transitionend", handleHoverSignal, { capture: true });

    clearAllTimers();

    if (mutationObserver) {
      mutationObserver.disconnect();
      mutationObserver = null;
    }

    callbacks = {};
  }

  function setCurrentTarget(targetId) {
    currentTargetId = targetId || null;
  }

  function setExpectedAction(actionType) {
    expectedAction = actionType || null;
  }

  window.__SAARTHI__.watcher = {
    start,
    stop,
    setCurrentTarget,
    setExpectedAction,
  };
})();
