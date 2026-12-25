// Saarthi Chrome MV3 Background Service Worker
// Handles content script injection, tab lifecycle, offscreen/mic permissions,
// session state persistence, and backend API proxying.

"use strict";

// ---------------------------------------------------------------------------
// 1. Constants & Config
// ---------------------------------------------------------------------------

const DEFAULT_BACKEND_URL = "http://localhost:8000";
const RENDER_BACKEND_URL = "https://saarthi-api.onrender.com";

const VALID_BACKEND_URLS = [DEFAULT_BACKEND_URL, RENDER_BACKEND_URL];

const CONTENT_FILES = [
  "content/dom_sanitizer.js",
  "content/spotlight.js",
  "content/action_watcher.js",
  "content/demo_fallback.js",
  "content/widget.js",
  "content/content.js",
];

const STATE_KEY = "saarthi_state";

// In-memory mirror of session state for fast synchronous access.
let state = {
  guided_tab_id: null,
  session_active: false,
  widget_visible: false,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getBackendUrl() {
  try {
    const stored = await chrome.storage.local.get(["backend_url"]);
    const url = stored && stored.backend_url;
    if (typeof url === "string" && VALID_BACKEND_URLS.includes(url)) {
      return url;
    }
  } catch (e) {
    // Fall through to default.
  }
  return DEFAULT_BACKEND_URL;
}

function isAllowedPortalUrl(urlStr) {
  if (!urlStr || typeof urlStr !== "string") return false;
  let hostname;
  try {
    hostname = new URL(urlStr).hostname.toLowerCase();
  } catch (e) {
    return false;
  }
  return (
    hostname === "parivahan.gov.in" ||
    hostname.endsWith(".parivahan.gov.in") ||
    hostname === "epfindia.gov.in" ||
    hostname.endsWith(".epfindia.gov.in") ||
    hostname === "localhost" ||
    hostname === "127.0.0.1"
  );
}

async function loadState() {
  try {
    const stored = await chrome.storage.session.get([STATE_KEY]);
    const saved = stored && stored[STATE_KEY];
    if (saved && typeof saved === "object") {
      state = Object.assign({}, state, saved);
    }
  } catch (e) {
    // Ignore; keep in-memory state.
  }
  return state;
}

async function saveState() {
  try {
    await chrome.storage.session.set({ [STATE_KEY]: state });
  } catch (e) {
    // Ignore storage errors.
  }
}

// ---------------------------------------------------------------------------
// 2. Content Script Injection & Tab Lifecycle
// ---------------------------------------------------------------------------

async function ensureInjected(tabId) {
  try {
    const pong = await chrome.tabs.sendMessage(tabId, { type: "PING" });
    if (pong && pong.ok) {
      return true;
    }
  } catch (e) {
    // Not injected yet; proceed to inject.
  }
  await chrome.scripting.executeScript({
    target: { tabId },
    files: CONTENT_FILES,
  });
  return false;
}

chrome.action.onClicked.addListener((tab) => {
  (async () => {
    if (!tab || typeof tab.id !== "number") return;
    const url = tab.url || "";
    if (!/^https?:\/\//i.test(url)) return;

    // Overwrite guided_tab_id with the clicked tab; never let old state win.
    state.guided_tab_id = tab.id;
    state.session_active = true;
    state.widget_visible = true;
    await saveState();

    const alreadyLoaded = await ensureInjected(tab.id);
    if (alreadyLoaded) {
      try {
        await chrome.tabs.sendMessage(tab.id, { type: "WIDGET_TOGGLE" });
      } catch (e) {
        // Ignore.
      }
    } else {
      await sleep(120);
      try {
        await chrome.tabs.sendMessage(tab.id, { type: "WIDGET_SHOW" });
      } catch (e) {
        // Ignore.
      }
    }
  })();
});

chrome.tabs.onCreated.addListener((newTab) => {
  (async () => {
    if (!newTab) return;
    await loadState();
    if (
      state.session_active &&
      typeof state.guided_tab_id === "number" &&
      newTab.openerTabId === state.guided_tab_id
    ) {
      state.guided_tab_id = newTab.id;
      await saveState();
    }
  })();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  (async () => {
    if (!changeInfo || changeInfo.status !== "complete") return;
    await loadState();
    if (!state.session_active) return;
    if (tabId !== state.guided_tab_id) return;
    const url = (tab && tab.url) || "";
    if (!isAllowedPortalUrl(url)) return;

    await ensureInjected(tabId);
    await sleep(400);

    let normalized = url;
    try {
      const urlObj = new URL(url);
      normalized = urlObj.origin + urlObj.pathname;
    } catch (e) {
      // Keep raw url.
    }

    try {
      await chrome.tabs.sendMessage(tabId, {
        type: "TAB_NAVIGATED",
        url: normalized,
      });
    } catch (e) {
      // Ignore.
    }
  })();
});

// ---------------------------------------------------------------------------
// 3. Offscreen & Mic Permission Lifecycle
// ---------------------------------------------------------------------------

async function ensureOffscreenDocument() {
  let exists = false;
  try {
    if (chrome.runtime.getContexts) {
      const contexts = await chrome.runtime.getContexts({
        contextTypes: ["OFFSCREEN_DOCUMENT"],
      });
      exists = Array.isArray(contexts) && contexts.length > 0;
    } else if (chrome.offscreen && chrome.offscreen.hasDocument) {
      const has = await chrome.offscreen.hasDocument();
      exists = typeof has === "boolean" ? has : Boolean(has);
    }
  } catch (e) {
    exists = false;
  }

  if (exists) return;

  try {
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["USER_MEDIA", "AUDIO_PLAYBACK"],
      justification:
        "Record user voice and play TTS guidance without portal CSP blocks.",
    });
  } catch (e) {
    // May already exist due to race; ignore.
  }
}

async function startMicForTab(tabId) {
  await ensureOffscreenDocument();

  let resp = null;
  try {
    resp = await chrome.runtime.sendMessage({
      target: "offscreen",
      type: "OFFSCREEN_START_MIC",
    });
  } catch (e) {
    resp = null;
  }

  if (!resp || resp.needsPermission) {
    try {
      await chrome.tabs.create({
        url: chrome.runtime.getURL("permissions.html"),
      });
    } catch (e) {
      // Ignore.
    }
    if (typeof tabId === "number") {
      try {
        await chrome.tabs.sendMessage(tabId, {
          type: "MIC_STATUS",
          status: "awaiting_permission",
        });
      } catch (e) {
        // Ignore.
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 6. Backend fetch() Proxy helpers
// ---------------------------------------------------------------------------

async function apiFetch(path, options = {}, expectBinary = false) {
  const base = await getBackendUrl();
  const url = base + path;

  const opts = Object.assign({}, options);
  const headers = new Headers(opts.headers || {});
  headers.set("X-Saarthi-Client", "saarthi-extension");
  opts.headers = headers;

  let response;
  try {
    response = await fetch(url, opts);
  } catch (e) {
    return {
      ok: false,
      status: 0,
      error: (e && e.message) || "Network error",
    };
  }

  if (!response.ok) {
    let errText = "";
    try {
      errText = await response.text();
    } catch (e) {
      errText = "";
    }
    return {
      ok: false,
      status: response.status,
      error: errText || response.statusText || "Request failed",
    };
  }

  if (expectBinary) {
    try {
      const buffer = await response.arrayBuffer();
      return { ok: true, buffer, headers: response.headers };
    } catch (e) {
      return {
        ok: false,
        status: response.status,
        error: (e && e.message) || "Failed to read binary response",
      };
    }
  }

  try {
    const data = await response.json();
    return { ok: true, data };
  } catch (e) {
    return {
      ok: false,
      status: response.status,
      error: (e && e.message) || "Failed to parse JSON response",
    };
  }
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

// ---------------------------------------------------------------------------
// 4 & 5. Message Router (MV3 synchronous listener pattern)
// ---------------------------------------------------------------------------

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Synchronously ignore messages that are not for us or are for offscreen.
  if (!message || !message.type || message.target === "offscreen") {
    return false;
  }

  (async () => {
    try {
      switch (message.type) {
        // ---- Session state persistence ----
        case "STATE_GET": {
          await loadState();
          sendResponse({ ok: true, state });
          return;
        }

        case "STATE_SET": {
          await loadState();
          const payload = message.payload || message.state || {};
          const merged = Object.assign({}, state, payload);
          // Preserve guided_tab_id unless payload explicitly sets it.
          if (
            !Object.prototype.hasOwnProperty.call(payload, "guided_tab_id") &&
            typeof state.guided_tab_id === "number"
          ) {
            merged.guided_tab_id = state.guided_tab_id;
          }
          state = merged;
          await saveState();
          sendResponse({ ok: true, state: merged });
          return;
        }

        // ---- Mic lifecycle ----
        case "MIC_START": {
          await loadState();
          const tabId =
            (sender && sender.tab && sender.tab.id) || state.guided_tab_id;
          await startMicForTab(tabId);
          sendResponse({ ok: true });
          return;
        }

        case "MIC_STOP": {
          try {
            await chrome.runtime.sendMessage({
              target: "offscreen",
              type: "OFFSCREEN_STOP_MIC",
            });
          } catch (e) {
            // Ignore.
          }
          sendResponse({ ok: true });
          return;
        }

        case "MIC_PERMISSION_GRANTED": {
          await loadState();
          const guidedTabId = state.guided_tab_id;
          if (typeof guidedTabId === "number") {
            try {
              await chrome.tabs.sendMessage(guidedTabId, {
                type: "MIC_STATUS",
                status: "permission_granted",
              });
            } catch (e) {
              // Ignore.
            }
          }
          await startMicForTab(guidedTabId);
          sendResponse({ ok: true });
          return;
        }

        // ---- Offscreen relays ----
        case "OFFSCREEN_MIC_STATUS": {
          await loadState();
          const guidedTabId = state.guided_tab_id;
          if (typeof guidedTabId === "number") {
            try {
              await chrome.tabs.sendMessage(guidedTabId, {
                type: "MIC_STATUS",
                status: message.status,
                error: message.error,
              });
            } catch (e) {
              // Ignore.
            }
          }
          sendResponse({ ok: true });
          return;
        }

        case "OFFSCREEN_MIC_DATA": {
          await loadState();
          const guidedTabId = state.guided_tab_id;
          if (typeof guidedTabId === "number") {
            try {
              await chrome.tabs.sendMessage(guidedTabId, {
                type: "MIC_AUDIO_READY",
                base64: message.base64,
                mimeType: message.mimeType,
                size: message.size,
              });
            } catch (e) {
              // Ignore.
            }
          }
          sendResponse({ ok: true });
          return;
        }

        case "OFFSCREEN_AUDIO_STATUS": {
          await loadState();
          const guidedTabId = state.guided_tab_id;
          if (typeof guidedTabId === "number") {
            try {
              await chrome.tabs.sendMessage(guidedTabId, {
                type: "AUDIO_STATUS",
                status: message.status,
                error: message.error,
              });
            } catch (e) {
              // Ignore.
            }
          }
          sendResponse({ ok: true });
          return;
        }

        // ---- Backend API proxies ----
        case "API_STT_TRANSCRIBE": {
          const { base64, mimeType, language_code } = message;
          const bytes = base64ToUint8Array(base64 || "");
          const blob = new Blob([bytes], {
            type: mimeType || "audio/webm",
          });
          const formData = new FormData();
          formData.append("audio", blob, "recording.webm");
          formData.append("language_code", language_code || "hi");
          const res = await apiFetch("/api/v1/stt/transcribe", {
            method: "POST",
            body: formData,
          });
          sendResponse(res);
          return;
        }

        case "API_SESSION_CREATE": {
          const res = await apiFetch("/api/v1/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(message.payload || {}),
          });
          sendResponse(res);
          return;
        }

        case "API_SESSION_DELETE": {
          const sessionId =
            message.session_id ||
            message.id ||
            (message.payload && message.payload.session_id);
          if (!sessionId) {
            sendResponse({ ok: true });
            return;
          }
          const res = await apiFetch(
            `/api/v1/session/${encodeURIComponent(sessionId)}`,
            { method: "DELETE" }
          );
          sendResponse(res);
          return;
        }

        case "API_GUIDE_NEXT_STEP": {
          const res = await apiFetch("/api/v1/guide/next-step", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(message.payload || {}),
          });
          sendResponse(res);
          return;
        }

        case "API_TTS_SPEAK": {
          const res = await apiFetch(
            "/api/v1/tts/speak",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(message.payload || {}),
            },
            true
          );
          if (!res.ok) {
            sendResponse(res);
            return;
          }
          const base64 = arrayBufferToBase64(res.buffer);
          await ensureOffscreenDocument();
          try {
            await chrome.runtime.sendMessage({
              target: "offscreen",
              type: "OFFSCREEN_PLAY_AUDIO",
              base64,
              mimeType: "audio/mpeg",
            });
          } catch (e) {
            // Ignore offscreen send errors.
          }
          const fallback =
            res.headers &&
            res.headers.get &&
            res.headers.get("X-TTS-Fallback") === "true";
          sendResponse({ ok: true, fallback: Boolean(fallback) });
          return;
        }

        case "SET_BACKEND_URL": {
          const backendUrl = message.backend_url || message.url;
          if (
            typeof backendUrl === "string" &&
            VALID_BACKEND_URLS.includes(backendUrl)
          ) {
            await chrome.storage.local.set({ backend_url: backendUrl });
            sendResponse({ ok: true, backend_url: backendUrl });
          } else {
            sendResponse({
              ok: false,
              error: "Invalid backend_url",
            });
          }
          return;
        }

        default: {
          sendResponse({ ok: false, error: `Unknown message type: ${message.type}` });
          return;
        }
      }
    } catch (e) {
      sendResponse({
        ok: false,
        error: (e && e.message) || "Unhandled background error",
      });
    }
  })();

  return true;
});

// ---------------------------------------------------------------------------
// Startup: hydrate in-memory state from session storage.
// ---------------------------------------------------------------------------

loadState();
