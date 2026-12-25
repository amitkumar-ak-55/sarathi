(() => {
  if (window.__SAARTHI__ && window.__SAARTHI__.widget) return;
  window.__SAARTHI__ = window.__SAARTHI__ || {};

  const HOST_ID = '__saarthi_widget_host__';
  const MAX_SECONDS = 25;
  const PRIVACY_TEXT =
    'Saarthi never clicks buttons and never reads what you type in form fields. Your spoken voice and visible webpage titles, headings, and button/menu labels are sent to our backend and Sarvam AI to guide you.';

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .wrap {
      position: fixed; bottom: 18px; right: 18px; z-index: 2147483647;
      pointer-events: auto; width: 340px; max-width: calc(100vw - 24px);
      color: #e2e8f0; font-size: 13px; line-height: 1.35;
    }
    .card {
      background: rgba(15, 23, 42, 0.88);
      backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
      border: 1px solid rgba(148, 163, 184, 0.28);
      border-radius: 14px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
      overflow: hidden; display: flex; flex-direction: column;
    }
    .card.collapsed { display: none; }
    .pill {
      display: none; align-items: center; gap: 8px; cursor: pointer;
      background: rgba(15, 23, 42, 0.88);
      backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
      border: 1px solid rgba(148, 163, 184, 0.28);
      border-radius: 999px; padding: 8px 14px; color: #e2e8f0;
      font-size: 13px; font-weight: 600; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
      user-select: none;
    }
    .pill.show { display: inline-flex; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #64748b; }
    .dot.active { background: #22c55e; box-shadow: 0 0 8px #22c55e; }
    .dot.rec { background: #ef4444; box-shadow: 0 0 8px #ef4444; }
    .hdr {
      display: flex; align-items: center; justify-content: space-between;
      padding: 10px 12px; cursor: grab; user-select: none;
      background: rgba(30, 41, 59, 0.6); border-bottom: 1px solid rgba(148, 163, 184, 0.18);
    }
    .hdr:active { cursor: grabbing; }
    .title { font-weight: 700; font-size: 14px; letter-spacing: 0.3px; }
    .iconbtn {
      background: rgba(148, 163, 184, 0.18); color: #e2e8f0; border: none;
      border-radius: 8px; width: 26px; height: 26px; cursor: pointer;
      font-size: 15px; line-height: 1; display: inline-flex; align-items: center; justify-content: center;
    }
    .iconbtn:hover { background: rgba(148, 163, 184, 0.32); }
    .body { padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px; }
    .demo-banner {
      display: none; background: rgba(234, 179, 8, 0.18); color: #fde68a;
      border: 1px solid rgba(234, 179, 8, 0.5); border-radius: 8px;
      padding: 6px 10px; font-size: 11px; font-weight: 700; letter-spacing: 0.6px;
      text-align: center;
    }
    .demo-banner.show { display: block; }
    .langrow { display: flex; gap: 6px; }
    .langbtn {
      flex: 1; background: rgba(148, 163, 184, 0.14); color: #cbd5e1;
      border: 1px solid rgba(148, 163, 184, 0.25); border-radius: 8px;
      padding: 6px 8px; font-size: 12px; cursor: pointer;
    }
    .langbtn.active { background: rgba(59, 130, 246, 0.35); color: #fff; border-color: rgba(59, 130, 246, 0.7); }
    .speakrow { display: flex; align-items: center; gap: 10px; }
    .speakbtn {
      flex: 1; background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #fff;
      border: none; border-radius: 10px; padding: 12px 10px; font-size: 14px;
      font-weight: 700; cursor: pointer; transition: transform 0.08s ease;
    }
    .speakbtn:active { transform: scale(0.97); }
    .speakbtn.rec { background: linear-gradient(135deg, #dc2626, #b91c1c); }
    .recbadge {
      display: none; align-items: center; gap: 6px; font-size: 11px;
      color: #fca5a5; font-weight: 700;
    }
    .recbadge.show { display: inline-flex; }
    .recdot { width: 8px; height: 8px; border-radius: 50%; background: #ef4444; animation: pulse 1s infinite; }
    @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.3; } }
    .timer { font-variant-numeric: tabular-nums; font-size: 12px; color: #94a3b8; min-width: 42px; text-align: right; }
    .stepcard {
      background: rgba(30, 41, 59, 0.55); border: 1px solid rgba(148, 163, 184, 0.2);
      border-radius: 10px; padding: 10px; display: flex; flex-direction: column; gap: 6px;
    }
    .statuspill {
      align-self: flex-start; font-size: 10px; font-weight: 700; letter-spacing: 0.6px;
      padding: 3px 8px; border-radius: 999px; background: rgba(59, 130, 246, 0.25);
      color: #93c5fd; border: 1px solid rgba(59, 130, 246, 0.5);
    }
    .statuspill.sensitive { background: rgba(234, 179, 8, 0.22); color: #fde68a; border-color: rgba(234, 179, 8, 0.55); }
    .statuspill.wrong { background: rgba(239, 68, 68, 0.22); color: #fca5a5; border-color: rgba(239, 68, 68, 0.55); }
    .statuspill.complete { background: rgba(34, 197, 94, 0.22); color: #86efac; border-color: rgba(34, 197, 94, 0.55); }
    .instr { font-size: 14px; font-weight: 600; color: #f1f5f9; }
    .summary { font-size: 12px; color: #cbd5e1; }
    .targetpill {
      align-self: flex-start; font-size: 12px; font-weight: 700; color: #fff;
      background: rgba(59, 130, 246, 0.4); border: 1px solid rgba(59, 130, 246, 0.7);
      border-radius: 8px; padding: 4px 10px;
    }
    .targetpill:empty { display: none; }
    .donetyping {
      display: none; background: linear-gradient(135deg, #f59e0b, #d97706); color: #1f2937;
      border: none; border-radius: 10px; padding: 11px 10px; font-size: 14px;
      font-weight: 800; cursor: pointer;
    }
    .donetyping.show { display: block; }
    .actions { display: flex; gap: 6px; }
    .actbtn {
      flex: 1; background: rgba(148, 163, 184, 0.16); color: #e2e8f0;
      border: 1px solid rgba(148, 163, 184, 0.28); border-radius: 8px;
      padding: 8px 6px; font-size: 11px; font-weight: 600; cursor: pointer;
    }
    .actbtn:hover { background: rgba(148, 163, 184, 0.28); }
    .actbtn.stop { background: rgba(239, 68, 68, 0.22); border-color: rgba(239, 68, 68, 0.5); color: #fca5a5; }
    .statusline { font-size: 11px; color: #94a3b8; min-height: 14px; }
    .statusline.error { color: #fca5a5; }
    .demofooter { border-top: 1px solid rgba(148, 163, 184, 0.18); padding-top: 8px; }
    .demolink {
      background: none; border: none; color: #94a3b8; font-size: 11px;
      cursor: pointer; padding: 0; text-decoration: underline;
    }
    .demodrawer { display: none; flex-direction: column; gap: 6px; margin-top: 8px; }
    .demodrawer.show { display: flex; }
    .demobtn {
      background: rgba(148, 163, 184, 0.16); color: #e2e8f0;
      border: 1px solid rgba(148, 163, 184, 0.28); border-radius: 8px;
      padding: 7px 8px; font-size: 11px; font-weight: 600; cursor: pointer;
    }
    .demobtn.active { background: rgba(234, 179, 8, 0.28); border-color: rgba(234, 179, 8, 0.6); color: #fde68a; }
    .demobtn.next { display: none; }
    .demobtn.next.show { display: block; }
    .privacy {
      font-size: 10px; color: #94a3b8; line-height: 1.35;
      border-top: 1px solid rgba(148, 163, 184, 0.18); padding-top: 8px;
    }
  `;

  let host = null;
  let shadow = null;
  let els = {};
  let callbacks = {};
  let state = {
    collapsed: false,
    recording: false,
    language: 'od-IN',
    demoReplay: false,
    sensitivePause: false,
    goalComplete: false,
    timerId: null,
    seconds: 0,
    demoDrawerOpen: false,
  };

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function buildDOM() {
    const wrap = el('div', 'wrap');
    const pill = el('div', 'pill');
    const pillDot = el('span', 'dot');
    pill.appendChild(pillDot);
    pill.appendChild(el('span', null, 'Saarthi'));
    pill.addEventListener('click', () => setCollapsed(false));

    const card = el('div', 'card');
    const hdr = el('div', 'hdr');
    hdr.appendChild(el('span', 'title', 'Saarthi'));
    const collapseBtn = el('button', 'iconbtn', '−');
    collapseBtn.type = 'button';
    collapseBtn.addEventListener('click', (e) => { e.stopPropagation(); setCollapsed(true); });
    hdr.appendChild(collapseBtn);

    const body = el('div', 'body');

    const demoBanner = el('div', 'demo-banner', 'DEMO REPLAY MODE');
    body.appendChild(demoBanner);

    const langRow = el('div', 'langrow');
    const langOd = el('button', 'langbtn active', 'ଓଡ଼ିଆ (od-IN)');
    const langHi = el('button', 'langbtn', 'हिन्दी (hi-IN)');
    langOd.type = 'button'; langHi.type = 'button';
    langOd.addEventListener('click', () => selectLanguage('od-IN'));
    langHi.addEventListener('click', () => selectLanguage('hi-IN'));
    langRow.appendChild(langOd); langRow.appendChild(langHi);
    body.appendChild(langRow);

    const speakRow = el('div', 'speakrow');
    const speakBtn = el('button', 'speakbtn', 'Tap to Speak');
    speakBtn.type = 'button';
    speakBtn.addEventListener('click', () => {
      if (typeof callbacks.onToggleMic === 'function') callbacks.onToggleMic();
    });
    const recBadge = el('span', 'recbadge');
    recBadge.appendChild(el('span', 'recdot'));
    recBadge.appendChild(el('span', null, 'Recording...'));
    const timer = el('span', 'timer', '00:00');
    speakRow.appendChild(speakBtn);
    speakRow.appendChild(recBadge);
    speakRow.appendChild(timer);
    body.appendChild(speakRow);

    const stepCard = el('div', 'stepcard');
    const statusPill = el('span', 'statuspill', 'NEXT_STEP');
    const instr = el('div', 'instr', '');
    const summary = el('div', 'summary', '');
    const targetPill = el('span', 'targetpill', '');
    stepCard.appendChild(statusPill);
    stepCard.appendChild(instr);
    stepCard.appendChild(summary);
    stepCard.appendChild(targetPill);
    body.appendChild(stepCard);

    const doneTyping = el('button', 'donetyping', "I'm done typing");
    doneTyping.type = 'button';
    doneTyping.addEventListener('click', () => {
      if (typeof callbacks.onDoneTyping === 'function') callbacks.onDoneTyping();
    });
    body.appendChild(doneTyping);

    const actions = el('div', 'actions');
    const repeatBtn = el('button', 'actbtn', 'Repeat Slowly');
    const rescanBtn = el('button', 'actbtn', 'Re-Scan Page');
    const stopBtn = el('button', 'actbtn stop', 'Done / Stop');
    repeatBtn.type = 'button'; rescanBtn.type = 'button'; stopBtn.type = 'button';
    repeatBtn.addEventListener('click', () => { if (typeof callbacks.onRepeatSlowly === 'function') callbacks.onRepeatSlowly(); });
    rescanBtn.addEventListener('click', () => { if (typeof callbacks.onRescan === 'function') callbacks.onRescan(); });
    stopBtn.addEventListener('click', () => { if (typeof callbacks.onStop === 'function') callbacks.onStop(); });
    actions.appendChild(repeatBtn); actions.appendChild(rescanBtn); actions.appendChild(stopBtn);
    body.appendChild(actions);

    const statusLine = el('div', 'statusline', '');
    body.appendChild(statusLine);

    const demoFooter = el('div', 'demofooter');
    const demoLink = el('button', 'demolink', 'Demo');
    demoLink.type = 'button';
    demoLink.addEventListener('click', () => toggleDemoDrawer());
    const demoDrawer = el('div', 'demodrawer');
    const demoModeBtn = el('button', 'demobtn', 'Enable Demo Replay Mode');
    demoModeBtn.type = 'button';
    demoModeBtn.addEventListener('click', () => {
      if (typeof callbacks.onToggleDemoReplay === 'function') callbacks.onToggleDemoReplay();
    });
    const demoNextBtn = el('button', 'demobtn next', 'Next Demo Step');
    demoNextBtn.type = 'button';
    demoNextBtn.addEventListener('click', () => {
      if (typeof callbacks.onReplayNext === 'function') callbacks.onReplayNext();
    });
    demoDrawer.appendChild(demoModeBtn);
    demoDrawer.appendChild(demoNextBtn);
    demoFooter.appendChild(demoLink);
    demoFooter.appendChild(demoDrawer);
    body.appendChild(demoFooter);

    const privacy = el('div', 'privacy', PRIVACY_TEXT);
    body.appendChild(privacy);

    card.appendChild(hdr);
    card.appendChild(body);
    wrap.appendChild(pill);
    wrap.appendChild(card);

    // Drag by header with pointer capture, clamped to viewport.
    let dragState = null;
    hdr.addEventListener('pointerdown', (e) => {
      if (e.target === collapseBtn) return;
      const rect = wrap.getBoundingClientRect();
      dragState = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
      hdr.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    hdr.addEventListener('pointermove', (e) => {
      if (!dragState) return;
      const w = wrap.offsetWidth, h = wrap.offsetHeight;
      let x = e.clientX - dragState.dx;
      let y = e.clientY - dragState.dy;
      x = Math.max(4, Math.min(window.innerWidth - w - 4, x));
      y = Math.max(4, Math.min(window.innerHeight - h - 4, y));
      wrap.style.left = x + 'px';
      wrap.style.top = y + 'px';
      wrap.style.right = 'auto';
      wrap.style.bottom = 'auto';
    });
    const endDrag = (e) => {
      if (!dragState) return;
      dragState = null;
      try { hdr.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    hdr.addEventListener('pointerup', endDrag);
    hdr.addEventListener('pointercancel', endDrag);

    // Ctrl+Shift+D toggles demo drawer inside widget.
    wrap.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
        e.preventDefault();
        toggleDemoDrawer();
      }
    });

    els = {
      wrap, pill, pillDot, card, hdr, collapseBtn, body,
      demoBanner, langOd, langHi, speakBtn, recBadge, timer,
      statusPill, instr, summary, targetPill, doneTyping,
      repeatBtn, rescanBtn, stopBtn, statusLine,
      demoLink, demoDrawer, demoModeBtn, demoNextBtn, privacy,
    };
    return wrap;
  }

  function toggleDemoDrawer() {
    state.demoDrawerOpen = !state.demoDrawerOpen;
    els.demoDrawer.classList.toggle('show', state.demoDrawerOpen);
  }

  function selectLanguage(lang) {
    state.language = lang;
    els.langOd.classList.toggle('active', lang === 'od-IN');
    els.langHi.classList.toggle('active', lang === 'hi-IN');
    if (typeof callbacks.onLanguageChange === 'function') callbacks.onLanguageChange(lang);
  }

  function setCollapsed(collapsed) {
    state.collapsed = collapsed;
    els.card.classList.toggle('collapsed', collapsed);
    els.pill.classList.toggle('show', collapsed);
    els.collapseBtn.textContent = collapsed ? '+' : '−';
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.min(MAX_SECONDS, sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return mm + ':' + ss;
  }

  function stopTimer() {
    if (state.timerId != null) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function startTimer() {
    stopTimer();
    state.seconds = 0;
    els.timer.textContent = formatTime(0);
    state.timerId = setInterval(() => {
      state.seconds += 1;
      els.timer.textContent = formatTime(state.seconds);
      if (state.seconds >= MAX_SECONDS) {
        stopTimer();
        if (state.recording) setRecording(false);
      }
    }, 1000);
  }

  function setRecording(recording) {
    state.recording = !!recording;
    els.speakBtn.classList.toggle('rec', state.recording);
    els.speakBtn.textContent = state.recording ? 'Tap to Stop' : 'Tap to Speak';
    els.recBadge.classList.toggle('show', state.recording);
    els.pillDot.classList.toggle('rec', state.recording);
    els.pillDot.classList.toggle('active', !state.recording);
    if (state.recording) startTimer();
    else { stopTimer(); els.timer.textContent = formatTime(0); }
  }

  function setStep(step) {
    if (!step || typeof step !== 'object') return;
    const status = step.status || step.step_status || 'NEXT_STEP';
    els.statusPill.textContent = status;
    els.statusPill.className = 'statuspill';
    if (status === 'SENSITIVE_PAUSE') els.statusPill.classList.add('sensitive');
    else if (status === 'WRONG_PAGE') els.statusPill.classList.add('wrong');
    else if (status === 'GOAL_COMPLETE') els.statusPill.classList.add('complete');

    els.instr.textContent = step.spoken_instruction || step.instruction || '';
    els.summary.textContent = step.step_summary_en || step.summary_en || '';
    els.targetPill.textContent = step.target_label_en || '';

    const isSensitive = status === 'SENSITIVE_PAUSE' || !!step.sensitive_pause;
    setSensitivePause(isSensitive);
    setGoalComplete(status === 'GOAL_COMPLETE');
  }

  function setStatusMessage(msg, isError) {
    if (!els.statusLine) return;
    els.statusLine.textContent = msg || '';
    els.statusLine.classList.toggle('error', !!isError);
  }

  function setSensitivePause(active) {
    state.sensitivePause = !!active;
    els.doneTyping.classList.toggle('show', state.sensitivePause);
  }

  function setDemoReplay(active) {
    state.demoReplay = !!active;
    els.demoBanner.classList.toggle('show', state.demoReplay);
    els.demoModeBtn.classList.toggle('active', state.demoReplay);
    els.demoModeBtn.textContent = state.demoReplay ? 'Disable Demo Replay Mode' : 'Enable Demo Replay Mode';
    els.demoNextBtn.classList.toggle('show', state.demoReplay);
  }

  function setGoalComplete(active) {
    state.goalComplete = !!active;
    if (state.goalComplete) {
      els.statusPill.textContent = 'GOAL_COMPLETE';
      els.statusPill.className = 'statuspill complete';
    }
  }

  function resetToIdle() {
    stopTimer();
    state.recording = false;
    state.seconds = 0;
    state.sensitivePause = false;
    state.goalComplete = false;
    els.speakBtn.classList.remove('rec');
    els.speakBtn.textContent = 'Tap to Speak';
    els.recBadge.classList.remove('show');
    els.timer.textContent = formatTime(0);
    els.statusPill.textContent = 'NEXT_STEP';
    els.statusPill.className = 'statuspill';
    els.instr.textContent = '';
    els.summary.textContent = '';
    els.targetPill.textContent = '';
    els.doneTyping.classList.remove('show');
    setStatusMessage('', false);
  }

  function mount(cb) {
    callbacks = cb || {};
    if (host && document.documentElement.contains(host)) {
      return;
    }
    host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      host.style.all = 'initial';
      host.style.position = 'fixed';
      host.style.bottom = '18px';
      host.style.right = '18px';
      host.style.zIndex = '2147483647';
      host.style.pointerEvents = 'auto';
      document.documentElement.appendChild(host);
    }
    shadow = host.shadowRoot || host.attachShadow({ mode: 'closed' });
    shadow.innerHTML = '';
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);
    shadow.appendChild(buildDOM());
    setCollapsed(false);
    setRecording(false);
    setDemoReplay(false);
    setSensitivePause(false);
    setGoalComplete(false);
    setStatusMessage('', false);
  }

  function show() {
    if (!host) return;
    host.style.display = 'block';
    setCollapsed(false);
  }

  function hide() {
    if (!host) return;
    host.style.display = 'none';
  }

  function toggle() {
    if (!host) return;
    if (host.style.display === 'none') show();
    else hide();
  }

  function isCollapsed() {
    return !!state.collapsed;
  }

  function setLanguage(lang) {
    if (lang !== 'od-IN' && lang !== 'hi-IN') return;
    selectLanguage(lang);
  }

  window.__SAARTHI__.widget = {
    mount,
    show,
    hide,
    toggle,
    isCollapsed,
    setLanguage,
    setRecording,
    setStep,
    setStatusMessage,
    setSensitivePause,
    setDemoReplay,
    setGoalComplete,
    resetToIdle,
  };
})();
