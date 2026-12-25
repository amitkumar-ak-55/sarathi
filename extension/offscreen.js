// Saarthi offscreen document: mic recording + audio playback.
// Runs in offscreen.html (extension origin; reasons: USER_MEDIA, AUDIO_PLAYBACK).

let mediaRecorder = null;
let mediaStream = null;
let chunks = [];
let mimeType = "";
let autoStopTimer = null;

let currentAudio = null;
let currentObjectUrl = null;

function sendToBackground(payload) {
  try {
    chrome.runtime.sendMessage(payload);
  } catch (err) {
    // Background may be unavailable; ignore.
  }
}

function cleanupRecorder() {
  if (autoStopTimer) {
    clearTimeout(autoStopTimer);
    autoStopTimer = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch (err) {
        // ignore
      }
    });
    mediaStream = null;
  }
}

function stopRecorder() {
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    try {
      mediaRecorder.stop();
    } catch (err) {
      // ignore
    }
  }
}

function blobToBase64(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : "");
    };
    reader.onerror = () => resolve("");
    reader.readAsDataURL(blob);
  });
}

async function startMic(sendResponse) {
  try {
    if (navigator.permissions && navigator.permissions.query) {
      const perm = await navigator.permissions.query({ name: "microphone" });
      if (perm.state !== "granted") {
        sendResponse({ ok: false, needsPermission: true });
        return;
      }
    }
  } catch (err) {
    // Permissions API may not support microphone; fall through to getUserMedia.
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    sendResponse({ ok: false, needsPermission: true });
    return;
  }

  // Clean up any prior recording session.
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    try {
      mediaRecorder.stop();
    } catch (err) {
      // ignore
    }
  }
  cleanupRecorder();

  mediaStream = stream;
  chunks = [];

  const preferred = "audio/webm;codecs=opus";
  const fallback = "audio/webm";
  mimeType = MediaRecorder.isTypeSupported(preferred) ? preferred : fallback;

  try {
    mediaRecorder = new MediaRecorder(stream, { mimeType });
  } catch (err) {
    mediaRecorder = new MediaRecorder(stream);
    mimeType = mediaRecorder.mimeType || fallback;
  }

  mediaRecorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  mediaRecorder.onstop = async () => {
    const capturedMime = mimeType;
    const capturedChunks = chunks;
    chunks = [];

    cleanupRecorder();
    mediaRecorder = null;

    const blob = new Blob(capturedChunks, { type: capturedMime });
    const base64 = await blobToBase64(blob);

    sendToBackground({
      target: "background",
      type: "OFFSCREEN_MIC_DATA",
      base64,
      mimeType: blob.type || capturedMime,
      size: blob.size,
    });
  };

  mediaRecorder.start();
  sendToBackground({
    target: "background",
    type: "OFFSCREEN_MIC_STATUS",
    status: "recording",
  });

  autoStopTimer = setTimeout(() => {
    autoStopTimer = null;
    stopRecorder();
  }, 25000);

  sendResponse({ ok: true });
}

function stopMic(sendResponse) {
  if (autoStopTimer) {
    clearTimeout(autoStopTimer);
    autoStopTimer = null;
  }
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    try {
      mediaRecorder.stop();
    } catch (err) {
      // ignore
    }
  } else {
    cleanupRecorder();
  }
  sendResponse({ ok: true });
}

function base64ToBytes(base64) {
  const binary = atob(base64 || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function stopAudio() {
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.src = "";
      currentAudio.load();
    } catch (err) {
      // ignore
    }
    currentAudio = null;
  }
  if (currentObjectUrl) {
    try {
      URL.revokeObjectURL(currentObjectUrl);
    } catch (err) {
      // ignore
    }
    currentObjectUrl = null;
  }
}

function playAudio(msg, sendResponse) {
  stopAudio();

  let bytes;
  try {
    bytes = base64ToBytes(msg.base64);
  } catch (err) {
    sendToBackground({
      target: "background",
      type: "OFFSCREEN_AUDIO_STATUS",
      status: "error",
    });
    sendResponse({ ok: false });
    return;
  }

  const blob = new Blob([bytes], { type: msg.mimeType || "audio/mpeg" });
  const objectUrl = URL.createObjectURL(blob);
  currentObjectUrl = objectUrl;

  const audio = new Audio(objectUrl);
  currentAudio = audio;

  audio.addEventListener("playing", () => {
    sendToBackground({
      target: "background",
      type: "OFFSCREEN_AUDIO_STATUS",
      status: "playing",
    });
  });

  audio.addEventListener("ended", () => {
    if (currentObjectUrl === objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch (err) {
        // ignore
      }
      currentObjectUrl = null;
    }
    if (currentAudio === audio) {
      currentAudio = null;
    }
    sendToBackground({
      target: "background",
      type: "OFFSCREEN_AUDIO_STATUS",
      status: "ended",
    });
  });

  audio.addEventListener("error", () => {
    if (currentObjectUrl === objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch (err) {
        // ignore
      }
      currentObjectUrl = null;
    }
    if (currentAudio === audio) {
      currentAudio = null;
    }
    sendToBackground({
      target: "background",
      type: "OFFSCREEN_AUDIO_STATUS",
      status: "error",
    });
  });

  audio.play().catch(() => {
    sendToBackground({
      target: "background",
      type: "OFFSCREEN_AUDIO_STATUS",
      status: "error",
    });
  });

  sendResponse({ ok: true });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== "offscreen") return false;

  switch (msg.type) {
    case "OFFSCREEN_START_MIC":
      startMic(sendResponse);
      return true;
    case "OFFSCREEN_STOP_MIC":
      stopMic(sendResponse);
      return true;
    case "OFFSCREEN_PLAY_AUDIO":
      playAudio(msg, sendResponse);
      return true;
    case "OFFSCREEN_STOP_AUDIO":
      stopAudio();
      sendResponse({ ok: true });
      return true;
    default:
      return false;
  }
});
