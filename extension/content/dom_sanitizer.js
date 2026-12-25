(() => {
  if (window.__SAARTHI__ && window.__SAARTHI__.sanitizer) return;

  const ACTION_INPUT_TYPES = new Set(["submit", "button", "reset", "image"]);
  const CHOICE_INPUT_TYPES = new Set(["checkbox", "radio"]);
  const GENERIC_LABELS = new Set([
    "click here", "more", "apply", "continue", "submit", "proceed", "view", "open",
  ]);
  const UTILITY_KEYWORDS = [
    "skip to navigation", "skip to main content", "screen reader access", "text size", "sitemap",
  ];
  const HOST_SELECTORS = [
    "#__saarthi_widget_host__", "#__saarthi_probe_host__", "#saarthi-overlay-root",
  ];

  const scrubSensitiveText = (str) => {
    if (!str) return "";
    return String(str)
      .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "[REDACTED]")
      .replace(/\b\d{12}\b/g, "[REDACTED]")
      .replace(/\b(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, "[REDACTED]")
      .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, "[REDACTED]")
      .replace(/\b\d{6,}\b/g, "[REDACTED]");
  };

  const isOurHost = (node) => {
    if (!node) return false;
    const el = node.nodeType === 3 ? node.parentElement : node;
    if (!el || typeof el.closest !== "function") return false;
    return HOST_SELECTORS.some((selector) => Boolean(el.closest(selector)));
  };

  const classifyKind = (el) => {
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute("type") || "").toLowerCase();
    const role = (el.getAttribute("role") || "").toLowerCase();

    if (
      tag === "a" ||
      tag === "button" ||
      role === "button" ||
      role === "menuitem" ||
      role === "tab" ||
      tag === "summary" ||
      (tag === "input" && ACTION_INPUT_TYPES.has(type))
    ) {
      return "action";
    }
    if (tag === "select" || (tag === "input" && CHOICE_INPUT_TYPES.has(type))) {
      return "user_choice";
    }
    if (
      tag === "textarea" ||
      tag === "input" ||
      (el.hasAttribute("contenteditable") && el.getAttribute("contenteditable") !== "false")
    ) {
      return "private_text_input";
    }
    return "action";
  };

  const isElementActuallyVisible = (el) => {
    if (!el || !el.isConnected || isOurHost(el)) return false;
    let visible = false;
    if (typeof el.checkVisibility === "function") {
      try {
        visible = el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      } catch (_) {
        visible = false;
      }
    } else {
      const style = window.getComputedStyle(el);
      visible =
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        parseFloat(style.opacity) !== 0;
    }
    if (!visible) return false;
    const rect = el.getBoundingClientRect();
    return rect.width >= 8 && rect.height >= 8;
  };

  const getPrivateInputMetadata = (el) => {
    if (el.id) {
      try {
        const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (label) return scrubSensitiveText(label.textContent).slice(0, 120).trim();
      } catch (_) { /* ignore */ }
    }
    const closestLabel = el.closest("label");
    if (closestLabel) return scrubSensitiveText(closestLabel.textContent).slice(0, 120).trim();
    return scrubSensitiveText(
      el.getAttribute("placeholder") || el.getAttribute("aria-label") || el.getAttribute("type") || ""
    ).slice(0, 120).trim();
  };

  const getParentMenu = (el) => {
    const sub = el.closest(".dropdown-menu, ul ul");
    const parentLi = sub ? sub.closest("li") : null;
    const trigger = parentLi ? parentLi.querySelector(":scope > a, :scope > button") : null;
    return trigger ? scrubSensitiveText(trigger.textContent).slice(0, 80).trim() : "";
  };

  const getContextHint = (el) => {
    const ancestor = el.closest("h1, h2, h3, .panel-heading, .card, tr, section");
    if (ancestor) {
      return scrubSensitiveText(ancestor.textContent).replace(/\s+/g, " ").substring(0, 50).trim();
    }
    return "";
  };

  const getQuadrant = (rect, iw, ih) => {
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const x = cx < iw / 3 ? "left" : cx < (2 * iw) / 3 ? "center" : "right";
    const y = cy < ih / 3 ? "top" : cy < (2 * ih) / 3 ? "middle" : "bottom";
    if (x === "center" && y === "middle") return "center";
    return `${y}-${x}`;
  };

  const detectActiveModal = () => {
    const candidates = Array.from(document.querySelectorAll('[role="dialog"], .modal.in, .modal.show'));
    const fixedElements = Array.from(document.querySelectorAll("div, section, aside")).filter((el) => {
      const s = window.getComputedStyle(el);
      return s.position === "fixed" && parseInt(s.zIndex, 10) >= 1000;
    });
    const all = [...new Set([...candidates, ...fixedElements])];

    for (const node of all) {
      if (isOurHost(node) || !isElementActuallyVisible(node)) continue;
      const rect = node.getBoundingClientRect();
      if (rect.width > 150 && rect.height > 100) {
        const children = node.querySelectorAll('a, button, input, select, [role="button"], [onclick]');
        const hasVisibleInteractive = Array.from(children).some(isElementActuallyVisible);
        if (hasVisibleInteractive) return { hasActiveModal: true, activeModalNode: node };
      }
    }
    return { hasActiveModal: false, activeModalNode: null };
  };

  const collectSnapshot = () => {
    const iw = window.innerWidth || 1;
    const ih = window.innerHeight || 1;
    const { hasActiveModal, activeModalNode } = detectActiveModal();

    const url = window.location.origin + window.location.pathname;
    const page_title = scrubSensitiveText(document.title).slice(0, 120).trim();
    const page_headings = Array.from(document.querySelectorAll("h1, h2, h3, .panel-heading"))
      .filter(isElementActuallyVisible)
      .slice(0, 5)
      .map((h) => scrubSensitiveText(h.textContent).replace(/\s+/g, " ").slice(0, 120).trim())
      .filter(Boolean);

    const selector =
      'a, button, [role="button"], [role="menuitem"], [role="tab"], input, textarea, select, [contenteditable], summary, [onclick]';
    const allCandidates = Array.from(document.querySelectorAll(selector)).filter((el) => {
      if (isOurHost(el)) return false;
      if (el.getAttribute("contenteditable") === "false") return false;
      if (el.tagName === "INPUT" && (el.getAttribute("type") || "").toLowerCase() === "hidden") {
        return false;
      }
      return true;
    });

    const modalVisible = [];
    const mainVisible = [];
    const utilityVisible = [];
    const hiddenNav = [];

    allCandidates.forEach((el) => {
      const kind = classifyKind(el);
      const isPrivate = kind === "private_text_input";
      const visible = isElementActuallyVisible(el);
      const textRaw = isPrivate
        ? ""
        : (el.textContent || el.getAttribute("value") || "").replace(/\s+/g, " ").trim();
      const scrubbedText = scrubSensitiveText(textRaw).substring(0, 120);
      const lowerText = scrubbedText.toLowerCase();

      const isUtility =
        UTILITY_KEYWORDS.some((k) => lowerText.includes(k)) ||
        /^a[\s+\-]*$/.test(lowerText) ||
        lowerText === "search";

      if (visible) {
        if (isUtility) {
          utilityVisible.push({ el, kind, isPrivate, visible, scrubbedText });
        } else if (activeModalNode && activeModalNode.contains(el)) {
          modalVisible.push({ el, kind, isPrivate, visible, scrubbedText });
        } else {
          mainVisible.push({ el, kind, isPrivate, visible, scrubbedText });
        }
      } else if (!isPrivate && (el.tagName === "A" || el.getAttribute("role") === "menuitem")) {
        if (el.closest("nav, .navbar, .dropdown-menu, ul ul") && hiddenNav.length < 30) {
          hiddenNav.push({ el, kind, isPrivate, visible, scrubbedText });
        }
      }
    });

    const finalElements = [...modalVisible, ...mainVisible, ...utilityVisible, ...hiddenNav].slice(0, 100);
    const processed = finalElements.map(({ el, kind, isPrivate, visible, scrubbedText }, idx) => {
      const sid = `s_${idx + 1}`;
      el.setAttribute("data-saarthi-id", sid);

      const rect = el.getBoundingClientRect();
      let text = scrubbedText;
      let context_hint = "";

      if (isPrivate) {
        text = getPrivateInputMetadata(el);
      } else if (GENERIC_LABELS.has(text.toLowerCase())) {
        context_hint = getContextHint(el);
      }

      return {
        id: sid,
        tag: el.tagName.toLowerCase(),
        interaction_kind: kind,
        is_private_input: isPrivate,
        is_visible: visible,
        text,
        aria_label: scrubSensitiveText(el.getAttribute("aria-label") || "").slice(0, 120),
        placeholder: scrubSensitiveText(el.getAttribute("placeholder") || "").slice(0, 120),
        input_type: (el.getAttribute("type") || "").toLowerCase(),
        context_hint,
        parent_menu: visible ? "" : getParentMenu(el),
        quadrant: getQuadrant(rect, iw, ih),
      };
    });

    return {
      url,
      page_title,
      page_headings,
      has_active_modal: hasActiveModal,
      elements: processed,
    };
  };

  window.__SAARTHI__ = window.__SAARTHI__ || {};
  window.__SAARTHI__.sanitizer = {
    collectSnapshot,
    isElementActuallyVisible,
    classifyKind,
    scrubSensitiveText,
    isOurHost,
  };
})();
