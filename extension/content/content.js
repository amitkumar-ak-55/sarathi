(() => {
  if (window.__SAARTHI_LOADED__) return;
  window.__SAARTHI_LOADED__ = true;

  const { sanitizer, spotlight, watcher, widget, demoFallback } = window.__SAARTHI__ || {};
  if (!sanitizer || !spotlight || !watcher || !widget || !demoFallback) return;

  const DEFAULT_STATE = {
    language_code: "od-IN",
    session_id: null,
    session_active: false,
    goal_text: "",
    step_number: 0,
    last_step: null,
    recording: false,
    paused_sensitive: false,
    widget_visible: false,
    is_demo_replay: false,
    demo_index: 0,
  };

  let state = { ...DEFAULT_STATE };

  const sendMsg = (msg) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (response) => {
          void chrome.runtime.lastError;
          resolve(response || null);
        });
      } catch (_) {
        resolve(null);
      }
    });

  const persistState = async () => {
    await sendMsg({ type: "STATE_SET", payload: { ...state } });
  };

  const applyGuideStep = async (step, allowAutoRescan, skipTts) => {
    if (!step) return;
    state.last_step = step;
    state.step_number = step.step_number || 0;
    state.paused_sensitive =
      step.status === "SENSITIVE_PAUSE" || step.status === "GOAL_COMPLETE";
    await persistState();

    widget.setStep(step);
    watcher.setCurrentTarget(step.target_id || "");
    watcher.setExpectedAction(step.action_type || "");

    let mode = "GUIDE";
    if (step.status === "SENSITIVE_PAUSE") mode = "PRIVACY_PAUSE";
    else if (step.status === "GOAL_COMPLETE") mode = "GOAL_COMPLETE";
    else if (step.status === "SELECT_CHOICE") mode = "SELECT_CHOICE";

    if (step.target_id) {
      const hl = spotlight.highlight(step.target_id, {
        mode,
        stepNumber: step.step_number,
        pillText: step.target_label_en,
        targetLabelEn: step.target_label_en,
      });
      if (
        (!hl || !hl.ok) &&
        hl &&
        hl.status === "NOT_FOUND" &&
        allowAutoRescan &&
        !state.is_demo_replay
      ) {
        await requestNextStep("RESCAN", "", null, false);
        return;
      }
    } else {
      spotlight.clear();
    }

    if (!skipTts && step.spoken_instruction) {
      await sendMsg({
        type: "API_TTS_SPEAK",
        payload: {
          text: step.spoken_instruction,
          language_code: state.language_code,
          bulbul_tone: step.bulbul_tone || "warm_patient",
        },
      });
    }
  };

  const requestNextStep = async (
    triggerEvent,
    lastClickedText = "",
    explicitSnapshot = null,
    allowAutoRescan = true
  ) => {
    if (state.is_demo_replay) {
      await runDemoStep(state.demo_index);
      return;
    }
    if (!state.session_id) return;

    widget.setStatusMessage("Thinking...");
    const snapshot = explicitSnapshot || sanitizer.collectSnapshot();
    const res = await sendMsg({
      type: "API_GUIDE_NEXT_STEP",
      payload: {
        session_id: state.session_id,
        trigger_event: triggerEvent,
        last_clicked_text: lastClickedText,
        dom_snapshot: snapshot,
      },
    });

    if (res && res.ok && res.data) {
      widget.setStatusMessage("");
      await applyGuideStep(res.data, allowAutoRescan, false);
    } else {
      widget.setStatusMessage((res && res.error) || "Guide error", true);
    }
  };

  const runDemoStep = async (index) => {
    state.demo_index = index;
    const snapshot = sanitizer.collectSnapshot();
    const step = demoFallback.getStepForSnapshot(index, state.language_code, snapshot);
    await persistState();
    await applyGuideStep(step, false, true);
    if (step && step.spoken_instruction) {
      try {
        await sendMsg({
          type: "API_TTS_SPEAK",
          payload: {
            text: step.spoken_instruction,
            language_code: state.language_code,
            bulbul_tone: step.bulbul_tone || "warm_patient",
          },
        });
      } catch (_) {
        /* offline demo: ignore TTS failure */
      }
    }
  };

  const handleAudioReady = async ({ base64, mimeType }) => {
    widget.setRecording(false);
    widget.setStatusMessage("Transcribing...");
    const sttRes = await sendMsg({
      type: "API_STT_TRANSCRIBE",
      base64,
      mimeType,
      language_code: state.language_code,
    });

    if (!sttRes || !sttRes.ok || !sttRes.data || !sttRes.data.transcript) {
      widget.setStatusMessage((sttRes && sttRes.error) || "Transcription failed", true);
      return;
    }

    const goalText = sttRes.data.transcript;
    const sessRes = await sendMsg({
      type: "API_SESSION_CREATE",
      payload: {
        goal_text: goalText,
        language_code: state.language_code,
        start_url: location.origin + location.pathname,
      },
    });

    if (!sessRes || !sessRes.ok || !sessRes.data || !sessRes.data.session_id) {
      widget.setStatusMessage((sessRes && sessRes.error) || "Session error", true);
      return;
    }

    state.session_active = true;
    state.session_id = sessRes.data.session_id;
    state.goal_text = goalText;
    await persistState();
    startWatcher();
    await requestNextStep("USER_SPOKE_GOAL");
  };

  const startWatcher = () => {
    watcher.start({
      onTargetClicked: () => {
        if (state.is_demo_replay) {
          runDemoStep(demoFallback.getNextStepIndex(state.demo_index));
        } else {
          requestNextStep("USER_CLICKED_TARGET");
        }
      },
      onOtherClicked: ({ clicked_text }) => {
        if (state.is_demo_replay) runDemoStep(4);
        else requestNextStep("USER_CLICKED_OTHER", clicked_text);
      },
      onChoiceMade: () => {
        if (state.is_demo_replay) {
          runDemoStep(demoFallback.getNextStepIndex(state.demo_index));
        } else {
          requestNextStep("USER_MADE_CHOICE");
        }
      },
      onMenuExpanded: (snapshot) => {
        if (!state.is_demo_replay) requestNextStep("MENU_EXPANDED", "", snapshot);
      },
      onDomMutated: () => {
        if (!state.is_demo_replay && state.session_active && !state.paused_sensitive) {
          const snap = sanitizer.collectSnapshot();
          if (snap.has_active_modal) requestNextStep("DOM_MUTATED", "", snap);
        }
      },
    });
  };

  const ensureWidgetMounted = () => {
    widget.mount({
      onToggleMic: () => sendMsg({ type: state.recording ? "MIC_STOP" : "MIC_START" }),
      onLanguageChange: (lang) => {
        state.language_code = lang;
        persistState();
      },
      onRepeatSlowly: () => {
        if (state.last_step && state.last_step.spoken_instruction) {
          sendMsg({
            type: "API_TTS_SPEAK",
            payload: {
              text: state.last_step.spoken_instruction,
              language_code: state.language_code,
              bulbul_tone: "slow_repeat",
              pace_override: 0.85,
            },
          });
        }
      },
      onRescan: () => requestNextStep("RESCAN"),
      onStop: () => {
        watcher.stop();
        spotlight.clear();
        spotlight.setDemoReplay(false);
        const sid = state.session_id;
        if (sid) sendMsg({ type: "API_SESSION_DELETE", session_id: sid });
        state = {
          ...DEFAULT_STATE,
          language_code: state.language_code,
          widget_visible: state.widget_visible,
        };
        widget.setDemoReplay(false);
        widget.resetToIdle();
        persistState();
      },
      onDoneTyping: () => {
        state.paused_sensitive = false;
        widget.setSensitivePause(false);
        requestNextStep("USER_DONE_TYPING");
      },
      onToggleDemoReplay: () => {
        state.is_demo_replay = !state.is_demo_replay;
        spotlight.setDemoReplay(state.is_demo_replay);
        widget.setDemoReplay(state.is_demo_replay);
        if (state.is_demo_replay) {
          runDemoStep(0);
        } else {
          spotlight.clear();
          widget.resetToIdle();
          persistState();
        }
      },
      onReplayNext: () => {
        runDemoStep(demoFallback.getNextStepIndex(state.demo_index));
      },
    });
  };

  const boot = async () => {
    const resp = await sendMsg({ type: "STATE_GET" });
    Object.assign(state, (resp && (resp.state || resp)) || {});

    if (new URLSearchParams(location.search).get("demo") === "1") {
      state.is_demo_replay = true;
    }

    ensureWidgetMounted();
    widget.setLanguage(state.language_code);
    widget.setDemoReplay(state.is_demo_replay);
    spotlight.setDemoReplay(state.is_demo_replay);

    if (state.session_active || state.is_demo_replay || state.widget_visible) {
      widget.show();
      startWatcher();
      if (state.last_step) {
        await applyGuideStep(state.last_step, true, true);
      } else if (state.is_demo_replay) {
        await runDemoStep(state.demo_index || 0);
      }
    }
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message !== "object") return false;

    if (message.type === "PING") {
      sendResponse({ ok: true });
      return true;
    }
    if (message.type === "WIDGET_TOGGLE") {
      state.widget_visible = !state.widget_visible;
      if (state.widget_visible) {
        widget.show();
        startWatcher();
      } else {
        widget.hide();
        watcher.stop();
      }
      persistState();
      sendResponse({ ok: true });
      return true;
    }
    if (message.type === "WIDGET_SHOW") {
      state.widget_visible = true;
      widget.show();
      startWatcher();
      persistState();
      sendResponse({ ok: true });
      return true;
    }
    if (message.type === "TAB_NAVIGATED") {
      (async () => {
        const r = await sendMsg({ type: "STATE_GET" });
        Object.assign(state, (r && (r.state || r)) || {});
        startWatcher();
        if (state.is_demo_replay) {
          await runDemoStep(state.demo_index);
        } else if (state.session_active) {
          await requestNextStep("TAB_NAVIGATED");
        }
        sendResponse({ ok: true });
      })();
      return true;
    }
    if (message.type === "MIC_STATUS") {
      state.recording = message.status === "recording";
      widget.setRecording(state.recording);
      if (message.status === "awaiting_permission") {
        widget.setStatusMessage("Grant mic permission in the opened tab...");
      } else if (message.status === "error") {
        widget.setStatusMessage(message.error || "Microphone error", true);
      } else if (state.recording) {
        widget.setStatusMessage("Listening...");
      }
      sendResponse({ ok: true });
      return true;
    }
    if (message.type === "MIC_AUDIO_READY") {
      (async () => {
        await handleAudioReady(message);
        sendResponse({ ok: true });
      })();
      return true;
    }
    if (message.type === "AUDIO_STATUS") {
      if (message.status === "error") {
        widget.setStatusMessage(message.error || "Audio playback failed", true);
      }
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });

  boot();
})();
