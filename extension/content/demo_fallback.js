(() => {
  if (window.__SAARTHI__ && window.__SAARTHI__.demoFallback) return;

  const steps = [
    {
      step_number: 1,
      status: "NEXT_STEP",
      action_type: "HOVER_OR_CLICK",
      target_label_en: "Online Services",
      spatial_hint: "top-left",
      bulbul_tone: "warm_patient",
      is_private_input: false,
      spoken_by_lang: {
        "od-IN": "ଉପର ବାମ ପାର୍ଶ୍ୱରେ ଥିବା 'Online Services' ବଟନ୍ ଉପରେ ହୋଭର୍ କରନ୍ତୁ କିମ୍ବା କ୍ଲିକ୍ କରନ୍ତୁ।",
        "hi-IN": "ऊपर बाएँ ओर 'Online Services' बटन पर होवर या क्लिक करें।"
      },
      step_summary_en: "Navigate to Online Services on Parivahan homepage."
    },
    {
      step_number: 2,
      status: "NEXT_STEP",
      action_type: "CLICK",
      target_label_en: "Driving License Related Services",
      spatial_hint: "top-left",
      bulbul_tone: "encouraging",
      is_private_input: false,
      spoken_by_lang: {
        "od-IN": "ଉପର ବାମ ମେନୁରୁ 'Driving License Related Services' ଚୟନ କରନ୍ତୁ।",
        "hi-IN": "ऊपर बाएँ मेनू से 'Driving License Related Services' चुनें।"
      },
      step_summary_en: "Click Driving License Related Services from the expanded menu."
    },
    {
      step_number: 3,
      status: "SELECT_CHOICE",
      action_type: "SELECT_OWN",
      target_label_en: "Select State Name",
      spatial_hint: "center",
      bulbul_tone: "warm_patient",
      is_private_input: false,
      spoken_by_lang: {
        "od-IN": "ମଝିରେ ଥିବା 'Select State Name' ବିକଳ୍ପ ଚୟନ କରନ୍ତୁ।",
        "hi-IN": "बीच में दिए गए 'Select State Name' विकल्प को चुनें।"
      },
      step_summary_en: "Select the state on the Sarathi state selection page."
    },
    {
      step_number: 4,
      status: "NEXT_STEP",
      action_type: "CLICK",
      target_label_en: "Close",
      spatial_hint: "top-right",
      bulbul_tone: "warm_patient",
      is_private_input: false,
      spoken_by_lang: {
        "od-IN": "ଉପର ଡାହାଣରେ ଥିବା 'Close' ବଟନ୍ କ୍ଲିକ୍ କରି ମୋଡାଲ୍ ବନ୍ଦ କରନ୍ତୁ।",
        "hi-IN": "ऊपर दाएँ ओर 'Close' बटन क्लिक करके मोडल बंद करें।"
      },
      step_summary_en: "Click Close to dismiss the modal popup."
    },
    {
      step_number: 5,
      status: "WRONG_PAGE",
      action_type: "RECOVER_MENU",
      target_label_en: "Driving Licence",
      spatial_hint: "top-left",
      bulbul_tone: "calm_recovery",
      is_private_input: false,
      spoken_by_lang: {
        "od-IN": "ଭୁଲ୍ ପୃଷ୍ଠାରେ ଥିଲେ ଉପର ବାମରୁ 'Driving Licence' ମେନୁକୁ ଫେରି ଆସନ୍ତୁ।",
        "hi-IN": "गलत पेज पर होने पर ऊपर बाईं ओर 'Driving Licence' मेनू पर वापस जाएँ।"
      },
      step_summary_en: "Recover by returning to the Driving Licence menu after a wrong page."
    },
    {
      step_number: 6,
      status: "NEXT_STEP",
      action_type: "CLICK",
      target_label_en: "Services on DL (Renewal/Duplicate/AEDL/IDP/Others)",
      spatial_hint: "center",
      bulbul_tone: "encouraging",
      is_private_input: false,
      spoken_by_lang: {
        "od-IN": "ମଝିରେ ଥିବା 'Services on DL (Renewal/Duplicate/AEDL/IDP/Others)' ବିକଳ୍ପ କ୍ଲିକ୍ କରନ୍ତୁ।",
        "hi-IN": "बीच में 'Services on DL (Renewal/Duplicate/AEDL/IDP/Others)' विकल्प क्लिक करें।"
      },
      step_summary_en: "Click Services on DL to proceed with renewal or related options."
    },
    {
      step_number: 7,
      status: "NEXT_STEP",
      action_type: "CLICK",
      target_label_en: "Continue",
      spatial_hint: "bottom-center",
      bulbul_tone: "warm_patient",
      is_private_input: false,
      spoken_by_lang: {
        "od-IN": "ତଳେ ମଝିରେ ଥିବା 'Continue' ବଟନ୍ କ୍ଲିକ୍ କରି ଆଗକୁ ବଢ଼ନ୍ତୁ।",
        "hi-IN": "नीचे बीच में 'Continue' बटन क्लिक करके आगे बढ़ें।"
      },
      step_summary_en: "Click Continue on the DL services detail page."
    },
    {
      step_number: 8,
      status: "GOAL_COMPLETE",
      action_type: "DONE",
      target_label_en: "Driving Licence Number",
      spatial_hint: "center",
      bulbul_tone: "privacy_reassure",
      is_private_input: true,
      spoken_by_lang: {
        "od-IN": "ଗୋପନୀୟ ଇନପୁଟ୍: ମଝିରେ ଥିବା 'Driving Licence Number' ଫିଲ୍ଡରେ ନମ୍ବର ଭରନ୍ତୁ।",
        "hi-IN": "निजी इनपुट: बीच में 'Driving Licence Number' फील्ड में नंबर भरें।"
      },
      step_summary_en: "Goal complete: enter the Driving Licence Number in the private field."
    }
  ];

  function getSteps(languageCode) {
    const out = [];
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      const spoken = s.spoken_by_lang && s.spoken_by_lang[languageCode]
        ? s.spoken_by_lang[languageCode]
        : (s.spoken_by_lang && s.spoken_by_lang["hi-IN"]) || "";
      out.push({
        step_number: s.step_number,
        status: s.status,
        action_type: s.action_type,
        target_label_en: s.target_label_en,
        spatial_hint: s.spatial_hint,
        spoken_instruction: spoken,
        step_summary_en: s.step_summary_en,
        bulbul_tone: s.bulbul_tone,
        is_private_input: s.is_private_input
      });
    }
    return out;
  }

  function getStepForSnapshot(index, languageCode, snapshot) {
    const clampedIndex = Math.max(0, Math.min(index, steps.length - 1));
    const step = steps[clampedIndex];
    const spoken = step.spoken_by_lang && step.spoken_by_lang[languageCode]
      ? step.spoken_by_lang[languageCode]
      : (step.spoken_by_lang && step.spoken_by_lang["hi-IN"]) || "";

    let target_id = "";
    if (snapshot && Array.isArray(snapshot.elements)) {
      const needle = step.target_label_en.toLowerCase();
      const match = snapshot.elements.find(function (el) {
        const text = (el.text || "").toLowerCase();
        const aria = (el.aria_label || "").toLowerCase();
        const ph = (el.placeholder || "").toLowerCase();
        if (text.includes(needle)) return true;
        if (aria.includes(needle)) return true;
        if (ph.includes(needle)) return true;
        return false;
      });
      if (match) {
        target_id = match.id || match.element_id || "";
      }
    }

    return {
      step_number: clampedIndex + 1,
      status: step.status,
      action_type: step.action_type,
      target_id: target_id,
      target_label_en: step.target_label_en,
      spatial_hint: step.spatial_hint,
      spoken_instruction: spoken,
      step_summary_en: step.step_summary_en,
      bulbul_tone: step.bulbul_tone,
      is_private_input: step.is_private_input,
      latency_ms: 0
    };
  }

  function getNextStepIndex(currentIndex) {
    return Math.min(Math.max(0, (currentIndex || 0) + 1), steps.length - 1);
  }

  window.__SAARTHI__ = window.__SAARTHI__ || {};
  window.__SAARTHI__.demoFallback = {
    getSteps,
    getStepForSnapshot,
    getNextStepIndex
  };
})();
