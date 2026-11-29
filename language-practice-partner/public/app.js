(() => {
  "use strict";

  const scenarioHints = {
    "Meeting someone new": "A relaxed first hello, with room to ask each other questions.",
    "At a café": "Choose something to drink, ask what’s good, and enjoy the little details.",
    "On campus": "Talk classes, favorite study spots, and campus life.",
    "Making weekend plans": "Share what you’re in the mood for and make a plan together.",
    "Travel and directions": "Ask your way around and discover a new place.",
    "Free conversation": "A little bit of everything. Follow the conversation where it goes."
  };
  const starterPrompts = {
    Tagalog: {
      greeting: "Kumusta! Ano ang pangalan mo?",
      hobby: "Ano ang gusto mong gawin sa libreng oras mo?",
      recommendation: "Ano ang mairerekomenda mo para sa araw na ito?"
    },
    English: {
      greeting: "Hi! What should I call you?",
      hobby: "What do you like to do in your free time?",
      recommendation: "What would you recommend for today?"
    },
    Japanese: {
      greeting: "こんにちは！お名前は何ですか？",
      hobby: "趣味は何ですか？",
      recommendation: "今日は何がおすすめですか？"
    },
    Korean: {
      greeting: "안녕하세요! 이름이 뭐예요?",
      hobby: "여가 시간에 무엇을 하는 것을 좋아해요?",
      recommendation: "오늘은 무엇을 추천해요?"
    }
  };
  const partnerSettings = window.PartnerSettings;
  const $ = (selector) => document.querySelector(selector);
  const languageSelect = $("#language");
  const levelSelect = $("#level");
  const scenarioSelect = $("#scenario");
  const form = $("#chat-form");
  const input = $("#message-input");
  const sendButton = $("#send-button");
  const messageList = $("#message-list");
  const welcomeCard = $("#welcome-card");
  const alertBox = $("#app-alert");
  const connection = $("#connection-status");
  const connectionLabel = $("#connection-label");
  const installButton = $("#install-button");
  const scenarioHint = $("#scenario-hint");
  const partnerContext = $("#partner-context");
  const historyList = $("#history-list");
  const historyEmpty = $("#history-empty");
  const avatarSelect = $("#avatar-select");
  const partnerPortrait = $("#partner-portrait");
  const historicLanguageWarning = $("#historic-language-warning");
  const voiceSelect = $("#voice-select");
  const previewPartnerButton = $("#preview-partner");
  const speakLatestButton = $("#speak-latest");
  const stopSpeakingButton = $("#stop-speaking");
  const speechStartButton = $("#speech-start");
  const speechStopButton = $("#speech-stop");
  const speechTranscript = $("#speech-transcript");
  const speechStatus = $("#speech-status");
  const liveStartButton = $("#live-start");
  const liveStopButton = $("#live-stop");
  const liveStatus = $("#live-status");
  const liveTranscript = $("#live-transcript");
  const starterButtons = [...document.querySelectorAll(".starter-prompt")];
  const avatarChoices = partnerSettings.PARTNERS;
  const voicePreferenceKey = "say-something-voice-preferences-v1";
  const recognitionConstructor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const speechSynthesisSupported =
    "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
  let conversations = [];
  let activeConversationId = "";
  let messages = [];
  let busy = false;
  let deferredInstallPrompt = null;
  let apiReady = false;
  let statusChecked = false;
  let recognition = null;
  let recognitionRun = 0;
  let recognitionStopping = false;
  let recognitionFailed = false;
  let recognitionFinalText = "";
  let recognitionBaseText = "";
  let listening = false;
  let speaking = false;
  let unsupportedActiveLanguage = "";
  let availableVoices = [];
  let speechPlayback = null;
  let liveAudioSession = null;
  let liveStarting = false;
  let liveActive = false;
  let liveRun = 0;
  let activeSpokenWord = null;
  let liveTranscriptParts = { user: "", model: "" };
  let voicePreferences = loadVoicePreferences();
  const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const speechAnimation = window.SpeechAnimation.createSpeechAnimation({
    getImages: () => [...document.querySelectorAll("[data-partner-avatar]")],
    isReducedMotion: () => Boolean(reducedMotionQuery?.matches)
  });
  liveAudioSession = window.LiveAudio.createLiveAudioSession({
    onStatus: (message) => setLiveStatus(message),
    onError: (message) => {
      setLiveStatus(message, true);
      if (liveAudioSession?.isActive()) void stopLiveConversation({ showStatus: false });
    },
    onTranscript: updateLiveTranscript,
    onTurnComplete: saveLiveTurn,
    onSpeaking: (value) => speechAnimation.setSpeaking(value)
  });

  const getSettings = () => ({
    language: languageSelect.value,
    level: levelSelect.value,
    scenario: scenarioSelect.value
  });

  const getConversationSettings = () => ({
    ...getSettings(),
    partner: voicePreferences.avatar
  });

  function createConversationId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `session-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }


  function getActiveConversation() {
    return conversations.find((item) => item.id === activeConversationId) || null;
  }

  function conversationTitle(conversation) {
    const firstMessage = conversation.messages.find((item) => item.role === "user");
    const title = firstMessage?.text.trim().replace(/\s+/g, " ");
    return title ? title.slice(0, 42) : `${conversation.settings.language} practice`;
  }

  function formatConversationDate(timestamp) {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "Date unavailable";
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(date);
  }

  function renderHistory() {
    historyList.replaceChildren();
    const ordered = [...conversations].sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    );
    historyEmpty.hidden = ordered.length > 0;

    for (const conversation of ordered) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "history-item";
      button.dataset.conversationId = conversation.id;
      button.setAttribute(
        "aria-current",
        conversation.id === activeConversationId ? "true" : "false"
      );

      const title = document.createElement("span");
      title.className = "history-item-title";
      title.textContent = conversationTitle(conversation);

      const date = document.createElement("time");
      date.className = "history-item-date";
      date.dateTime = conversation.createdAt;
      date.textContent = formatConversationDate(conversation.createdAt);

      button.append(title, date);
      historyList.append(button);
    }
  }

  function saveState() {
    try {
      const conversation = getActiveConversation();
      if (!conversation) return;
      if (!unsupportedActiveLanguage) conversation.settings = getSettings();
      conversation.partner = avatarChoices[voicePreferences.avatar]
        ? voicePreferences.avatar
        : "sunny";
      conversation.messages = messages.map((item) => ({
        role: item.role,
        text: item.text,
        ...(item.correction ? { correction: item.correction } : {}),
        ...(item.explanation ? { explanation: item.explanation } : {})
      }));
      conversation.updatedAt = new Date().toISOString();
      ConversationStore.save(localStorage, {
        conversations,
        activeId: activeConversationId
      });
      localStorage.removeItem(ConversationStore.LEGACY_KEY);
      conversations.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      renderHistory();
    } catch {
      showAlert("This browser couldn’t save the conversation on this device. You can still keep practicing for now.");
    }
  }

  function restoreState() {
    try {
      const state = ConversationStore.load(localStorage);
      conversations = state.conversations;
      activeConversationId = state.activeId;
      let conversation = getActiveConversation();

      if (!conversation) {
        conversation = ConversationStore.createConversation(
          getConversationSettings(),
          createConversationId()
        );
        conversations.unshift(conversation);
        activeConversationId = conversation.id;
      }
      voicePreferences.avatar = avatarChoices[conversation.partner]
        ? conversation.partner
        : "sunny";

      if (partnerSettings.SUPPORTED_LANGUAGES.includes(conversation.settings.language)) {
        languageSelect.value = conversation.settings.language;
      } else {
        languageSelect.value = "English";
        unsupportedActiveLanguage = conversation.settings.language;
      }
      if ([...levelSelect.options].some((option) => option.value === conversation.settings.level)) {
        levelSelect.value = conversation.settings.level;
      }
      if ([...scenarioSelect.options].some((option) => option.value === conversation.settings.scenario)) {
        scenarioSelect.value = conversation.settings.scenario;
      }
      messages = ConversationStore.cleanMessages(conversation.messages);
      conversation.messages = messages;
      saveVoicePreferences();
      renderHistory();
    } catch {
      const conversation = ConversationStore.createConversation(
        getConversationSettings(),
        createConversationId()
      );
      conversations = [conversation];
      activeConversationId = conversation.id;
      messages = [];
    }
  }

  function updateSettingsDisplay() {
    partnerContext.textContent = unsupportedActiveLanguage
      ? `${unsupportedActiveLanguage} · saved conversation`
      : `${getSettings().language} · ${levelSelect.options[levelSelect.selectedIndex].text}`;
    scenarioHint.textContent = scenarioHints[scenarioSelect.value] || "Choose a scene to get the conversation started.";
    const liveBusy = liveStarting || liveActive;
    languageSelect.disabled = Boolean(unsupportedActiveLanguage) || liveBusy;
    levelSelect.disabled = liveBusy;
    scenarioSelect.disabled = liveBusy;
    avatarSelect.disabled = liveBusy;
    input.disabled = Boolean(unsupportedActiveLanguage) || liveBusy;
    input.placeholder = liveBusy
      ? "Stop live conversation to return to text…"
      : unsupportedActiveLanguage
        ? "Start a new conversation to practice…"
        : `Write a message in ${getSettings().language}…`;
    historicLanguageWarning.hidden = !unsupportedActiveLanguage;
    historicLanguageWarning.textContent = unsupportedActiveLanguage
      ? `This saved conversation is in ${unsupportedActiveLanguage}, which is no longer supported. Its messages remain readable. Start a new conversation to practice Tagalog, English, Japanese, or Korean.`
      : "";
    saveState();
    refreshLiveControls();
  }

  function showAlert(message) {
    alertBox.replaceChildren();
    const text = document.createElement("span");
    text.textContent = message;
    alertBox.append(text);
    alertBox.hidden = false;
  }

  function hideAlert() {
    alertBox.hidden = true;
    alertBox.replaceChildren();
  }

  function setConnection(kind, label) {
    connection.classList.remove("ready", "error");
    if (kind) connection.classList.add(kind);
    connectionLabel.textContent = label;
  }

  function refreshAvailability() {
    sendButton.disabled =
      Boolean(unsupportedActiveLanguage) ||
      liveStarting ||
      liveActive ||
      busy ||
      !input.value.trim() ||
      !statusChecked ||
      !apiReady ||
      !navigator.onLine;
    $("#new-session").disabled = busy || liveStarting || liveActive;
    $("#new-conversation").disabled = busy || liveStarting || liveActive;
    starterButtons.forEach((button) => {
      button.disabled =
        Boolean(unsupportedActiveLanguage) || liveStarting || liveActive || busy || !apiReady || !navigator.onLine;
    });
    refreshSpeechControls();
    refreshLiveControls();
  }

  function loadVoicePreferences() {
    try {
      const saved = JSON.parse(localStorage.getItem(voicePreferenceKey) || "null");
      return partnerSettings.normalizeVoicePreferences(saved);
    } catch {
      return partnerSettings.normalizeVoicePreferences(null);
    }
  }

  function saveVoicePreferences() {
    try {
      const saved = {
        avatar: voicePreferences.avatar,
        voicesByLanguage: voicePreferences.voicesByLanguage,
      };
      if (voicePreferences.legacyVoiceURI) {
        saved.voiceURI = voicePreferences.legacyVoiceURI;
      }
      localStorage.setItem(voicePreferenceKey, JSON.stringify(saved));
    } catch {
      setSpeechStatus("Your choices will work for now, but this browser couldn’t save them on this device.", true);
    }
  }

  function setSpeechStatus(message, isError = false) {
    if (!speechStatus) return;
    speechStatus.textContent = message;
    speechStatus.classList.toggle("error", isError);
  }

  function setLiveStatus(message, isError = false) {
    if (!liveStatus) return;
    liveStatus.textContent = message;
    liveStatus.classList.toggle("error", isError);
  }

  function updateLiveTranscript({ role, text }) {
    if (!liveTranscript || !["user", "model"].includes(role)) return;
    liveTranscriptParts[role] = text || "";
    const partnerLabel = avatarChoices[voicePreferences.avatar]?.label || "Partner";
    liveTranscript.textContent = [
      liveTranscriptParts.user ? `You: ${liveTranscriptParts.user}` : "",
      liveTranscriptParts.model ? `${partnerLabel}: ${liveTranscriptParts.model}` : ""
    ].filter(Boolean).join("\n");
  }

  function saveLiveTurn({ userText, partnerText }) {
    if (userText) {
      messages.push({ role: "user", text: userText });
      addMessage("user", userText);
    }
    if (partnerText) {
      messages.push({ role: "model", text: partnerText });
      addMessage("model", partnerText);
    }
    if (userText || partnerText) saveState();
    liveTranscriptParts = { user: "", model: "" };
  }

  function refreshLiveControls() {
    const liveBusy = liveStarting || liveActive;
    const unavailable = Boolean(unsupportedActiveLanguage) || busy || !apiReady || !navigator.onLine;
    if (liveStartButton) liveStartButton.disabled = unavailable || liveBusy;
    if (liveStopButton) liveStopButton.disabled = !liveBusy;
    if (voiceSelect) voiceSelect.disabled = liveBusy || !speechSynthesisSupported || availableVoices.length === 0;
    if (previewPartnerButton) previewPartnerButton.disabled = liveBusy || !speechSynthesisSupported;
    if (avatarSelect) avatarSelect.disabled = liveBusy;
    if (languageSelect) languageSelect.disabled = Boolean(unsupportedActiveLanguage) || liveBusy;
    if (levelSelect) levelSelect.disabled = liveBusy;
    if (scenarioSelect) scenarioSelect.disabled = liveBusy;
  }

  function clearSpokenWordHighlight() {
    activeSpokenWord?.classList.remove("is-spoken-word-active");
    activeSpokenWord = null;
  }

  function highlightReplyWord(event, replyBubble) {
    if (event?.name && event.name !== "word") return;
    const characterIndex = event?.charIndex;
    if (!Number.isInteger(characterIndex) || characterIndex < 0) return;
    if (!replyBubble?.isConnected) return;
    const word = [...replyBubble.querySelectorAll(".spoken-word")].find((candidate) => {
      const start = Number(candidate.dataset.start);
      const end = Number(candidate.dataset.end);
      return characterIndex >= start && characterIndex < end;
    });
    if (!word) {
      clearSpokenWordHighlight();
      return;
    }

    clearSpokenWordHighlight();
    word.classList.add("is-spoken-word-active");
    activeSpokenWord = word;
  }

  function appendSpeechWords(bubble, text) {
    const segmenter = typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(speechLocale(), { granularity: "word" })
      : null;
    const words = segmenter
      ? [...segmenter.segment(text)].filter((segment) => segment.isWordLike)
      : [...text.matchAll(/\S+/gu)].map((match) => ({
        segment: match[0],
        index: match.index
      }));
    let cursor = 0;
    for (const word of words) {
      if (word.index > cursor) {
        bubble.append(document.createTextNode(text.slice(cursor, word.index)));
      }
      const wordElement = document.createElement("span");
      wordElement.className = "spoken-word";
      wordElement.dataset.start = String(word.index);
      wordElement.dataset.end = String(word.index + word.segment.length);
      wordElement.textContent = word.segment;
      bubble.append(wordElement);
      cursor = word.index + word.segment.length;
    }
    if (cursor < text.length) {
      bubble.append(document.createTextNode(text.slice(cursor)));
    }
  }

  function speechLocale() {
    return partnerSettings.SPEECH_LOCALES[getSettings().language] || "en-US";
  }

  function configurePartnerImage(image, partnerId) {
    const id = Object.hasOwn(avatarChoices, partnerId) ? partnerId : "sunny";
    const partner = avatarChoices[id];
    image.src = partner.src;
    image.alt = `${partner.label}, your practice partner`;
    image.dataset.idleSrc = partner.src;
    image.dataset.speakingSrc = partner.speakingSrc;
    image.dataset.partnerAvatar = id;
  }

  function renderPartnerAvatar() {
    if (partnerPortrait) {
      configurePartnerImage(partnerPortrait, voicePreferences.avatar);
    }
    if (avatarSelect) avatarSelect.value = voicePreferences.avatar;
  }

  function refreshSpeechControls() {
    const liveBusy = liveStarting || liveActive;
    if (speechStartButton) {
      speechStartButton.disabled = liveBusy || busy || !recognitionConstructor || listening;
    }
    if (speechStopButton) speechStopButton.disabled = liveBusy || !listening;
    if (voiceSelect) {
      voiceSelect.disabled = liveBusy || !speechSynthesisSupported || availableVoices.length === 0;
    }
    if (previewPartnerButton) previewPartnerButton.disabled = liveBusy || !speechSynthesisSupported;
    if (speakLatestButton) {
      speakLatestButton.disabled =
        liveBusy || !speechSynthesisSupported || !messages.some((item) => item.role === "model");
    }
    if (stopSpeakingButton) stopSpeakingButton.disabled = liveBusy || !speaking;
    messageList.querySelectorAll("[data-speak-text]").forEach((button) => {
      button.disabled = liveBusy || !speechSynthesisSupported;
    });
  }

  function makePartnerPortrait() {
    const image = document.createElement("img");
    const partner = avatarChoices[voicePreferences.avatar] || avatarChoices.sunny;
    image.src = partner.src;
    image.alt = "";
    return image;
  }

  function deviceVoiceKey(voice, index) {
    return voice.voiceURI || `device-voice-${index}`;
  }

  function findSelectedVoice() {
    const selectedVoiceURI = partnerSettings.voiceURIForLanguage(
      voicePreferences,
      languageSelect.value
    );
    return availableVoices.find(
      (voice, index) => deviceVoiceKey(voice, index) === selectedVoiceURI
    );
  }

  function populateVoiceSelect() {
    if (!voiceSelect) return;
    availableVoices = speechSynthesisSupported
      ? window.speechSynthesis.getVoices()
      : [];
    const previousChoice = partnerSettings.voiceURIForLanguage(
      voicePreferences,
      languageSelect.value
    );
    voiceSelect.replaceChildren();

    const defaultOption = document.createElement("option");
    defaultOption.value = "";
    defaultOption.textContent = !speechSynthesisSupported
      ? "Speech not available"
      : availableVoices.length
        ? "Device default"
        : "No device voices available";
    voiceSelect.append(defaultOption);

    for (const [index, voice] of availableVoices.entries()) {
      const option = document.createElement("option");
      option.value = deviceVoiceKey(voice, index);
      option.textContent = `${voice.name} · ${voice.lang}`;
      voiceSelect.append(option);
    }

    const hasSavedVoice = Boolean(findSelectedVoice());
    voiceSelect.value = hasSavedVoice ? previousChoice : "";
    if (!speechSynthesisSupported) {
      voiceSelect.title = "Spoken replies are not available in this browser. You can still read every reply.";
    } else if (!availableVoices.length) {
      voiceSelect.title = "This device has not provided any speech voices.";
    } else {
      voiceSelect.title = "Choose a voice available on this device.";
    }
    refreshSpeechControls();
  }

  function initializeVoiceControls() {
    partnerSettings.migrateLegacyVoicePreference(voicePreferences, languageSelect.value);
    saveVoicePreferences();
    renderPartnerAvatar();
    if (avatarSelect) avatarSelect.value = voicePreferences.avatar;
    populateVoiceSelect();
    if (speechSynthesisSupported) {
      speechPlayback = window.SpeechPlayback.createSpeechPlayback({
        synthesis: window.speechSynthesis,
        Utterance: window.SpeechSynthesisUtterance,
        getVoice: findSelectedVoice,
        getPartner: (partnerId) => avatarChoices[partnerId] || avatarChoices.sunny,
        getLocale: speechLocale,
        onStateChange: (isSpeaking) => {
          speaking = isSpeaking;
          if (!isSpeaking) {
            clearSpokenWordHighlight();
            speechAnimation.stop();
          }
          refreshSpeechControls();
        },
        onStart: (contentType) => {
          speechAnimation.setSpeaking(true);
          setSpeechStatus(`Speaking ${contentType}. Choose Stop speaking to end playback.`);
        },
        onWordBoundary: (contentType, event, boundaryTarget) => {
          if (contentType === "reply") highlightReplyWord(event, boundaryTarget);
        },
        onEnd: (contentType) => {
          setSpeechStatus(`${contentType[0].toUpperCase()}${contentType.slice(1)} finished.`);
        },
        onError: (contentType, event) => {
          if (event.error === "canceled" || event.error === "interrupted") {
            setSpeechStatus("Playback stopped.");
          } else {
            setSpeechStatus(`The ${contentType} could not be played. Try another device voice or read it instead.`, true);
          }
        },
        onStop: (showStatus, wasSpeaking) => {
          if (showStatus && wasSpeaking) setSpeechStatus("Playback stopped.");
        },
        onFailure: (contentType) => {
          setSpeechStatus(`The ${contentType} could not be played. Try another device voice or read it instead.`, true);
        }
      });
    }
    if (!recognitionConstructor) {
      if (speechStartButton) speechStartButton.hidden = true;
      if (speechStopButton) speechStopButton.hidden = true;
      setSpeechStatus("Speech input is not available in this browser. Type your message below instead.");
    } else {
      setSpeechStatus("Voice controls are ready. Choose Start listening whenever you want to speak.");
    }

    if (speechSynthesisSupported) {
      window.speechSynthesis.addEventListener?.("voiceschanged", populateVoiceSelect);
      window.speechSynthesis.onvoiceschanged = populateVoiceSelect;
    } else if (speakLatestButton) {
      speakLatestButton.disabled = true;
      speakLatestButton.title = "Spoken replies are not available in this browser.";
    }
    refreshSpeechControls();
  }

  function stopSpeechPlayback(showStatus = true) {
    if (speechPlayback) {
      speechPlayback.stop(showStatus);
      return;
    }
    speaking = false;
    speechAnimation.stop();
    refreshSpeechControls();
  }

  function speakText(text, contentType, partnerId = voicePreferences.avatar, boundaryTarget = null) {
    if (!speechSynthesisSupported) {
      setSpeechStatus("Spoken playback is not available in this browser. You can still read the text.", true);
      return;
    }

    const started = speechPlayback?.speak(text, { partnerId, contentType, boundaryTarget });
    if (started) setSpeechStatus(`Starting ${contentType} playback…`);
  }

  function previewPartnerVoice() {
    const partnerId = avatarSelect.value;
    const partner = avatarChoices[partnerId];
    if (!partner) return;
    const samples = {
      Tagalog: `Kumusta! Ako si ${partner.label}. Magpraktis tayo nang paisa-isang hakbang.`,
      English: `Hi! I'm ${partner.label}. Let's practice together, one small step at a time.`,
      Japanese: `こんにちは！${partner.label}です。一緒に少しずつ練習しましょう。`,
      Korean: `안녕하세요! 저는 ${partner.label}예요. 함께 조금씩 연습해 봐요.`
    };
    speakText(samples[languageSelect.value] || samples.English, `${partner.label}'s voice preview`, partnerId);
  }

  function speakLatestReply() {
    const latestReply = [...messages].reverse().find((item) => item.role === "model");
    if (!latestReply) {
      setSpeechStatus("Your partner has not replied yet.");
      return;
    }
    const replyBubble = [...messageList.querySelectorAll(".message.model .message-bubble")].at(-1);
    speakText(latestReply.text, "reply", voicePreferences.avatar, replyBubble);
  }

  function createLearningNoteSpeechButton(text, label, contentType) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "note-speak-button";
    button.dataset.speakText = text;
    button.dataset.speakLabel = contentType;
    button.textContent = label;
    button.setAttribute("aria-label", `Speak ${contentType} aloud`);
    button.disabled = !speechSynthesisSupported;
    if (!speechSynthesisSupported) {
      button.title = "Spoken playback is not available in this browser.";
    }
    return button;
  }

  function recognitionErrorMessage(error) {
    const messagesByError = {
      "not-allowed": "Microphone access was blocked. Allow microphone access in your browser settings, or type your message instead.",
      "service-not-allowed": "Your browser’s speech service is unavailable. Type your message instead.",
      "audio-capture": "No microphone was found. Connect a microphone or type your message instead.",
      "no-speech": "No speech was detected. Try speaking a little closer to the microphone or type your message.",
      network: "The browser’s speech service could not connect. Check your connection or type your message instead.",
      "language-not-supported": "Speech recognition is not available for this language in your browser. Type your message instead."
    };
    return messagesByError[error] || "Speech recognition stopped unexpectedly. Try again or type your message instead.";
  }

  function updateTranscriptDisplay(text) {
    if (speechTranscript) speechTranscript.textContent = text;
  }

  function startVoiceCapture() {
    if (!recognitionConstructor) {
      setSpeechStatus("Speech input is not available in this browser. Type your message below instead.", true);
      return;
    }
    if (busy || listening) return;
    if (speaking) stopSpeechPlayback(false);
    recognitionRun++;
    const run = recognitionRun;
    recognitionStopping = false;
    recognitionFailed = false;
    recognitionFinalText = "";
    recognitionBaseText = input.value.trim();
    updateTranscriptDisplay("Listening…");

    try {
      recognition = new recognitionConstructor();
      recognition.lang = speechLocale();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        if (run !== recognitionRun) return;
        listening = true;
        refreshSpeechControls();
        setSpeechStatus("Listening. Speak now, then choose Stop speaking when you are done.");
      };
      recognition.onresult = (event) => {
        if (run !== recognitionRun) return;
        let interimText = "";
        for (let index = event.resultIndex; index < event.results.length; index++) {
          const result = event.results[index];
          const text = result[0]?.transcript?.trim();
          if (!text) continue;
          if (result.isFinal) {
            recognitionFinalText = `${recognitionFinalText} ${text}`.trim();
          } else {
            interimText = `${interimText} ${text}`.trim();
          }
        }
        const recognizedText = `${recognitionFinalText} ${interimText}`.trim();
        const combinedText = [recognitionBaseText, recognizedText].filter(Boolean).join(" ");
        input.value = combinedText;
        resizeInput();
        updateTranscriptDisplay(recognizedText || "Listening…");
        if (recognitionFinalText) {
          setSpeechStatus("Words recognized. Review or edit the message below, then choose Send.");
        }
      };
      recognition.onerror = (event) => {
        if (run !== recognitionRun || recognitionStopping && event.error === "aborted") return;
        recognitionFailed = true;
        listening = false;
        updateTranscriptDisplay(recognitionFinalText);
        refreshSpeechControls();
        setSpeechStatus(recognitionErrorMessage(event.error), true);
      };
      recognition.onnomatch = () => {
        if (run !== recognitionRun) return;
        updateTranscriptDisplay(recognitionFinalText);
        setSpeechStatus("No speech was recognized. Try again or type your message instead.", true);
      };
      recognition.onend = () => {
        if (run !== recognitionRun) return;
        listening = false;
        refreshSpeechControls();
        if (recognitionStopping) {
          if (recognitionFinalText) {
            setSpeechStatus("Words recognized. Review or edit the message below, then choose Send.");
          } else {
            updateTranscriptDisplay("");
            setSpeechStatus("Microphone stopped. You can try again or type your message.");
          }
        } else if (!recognitionFailed && recognitionFinalText) {
          setSpeechStatus("Words recognized. Review or edit the message below, then choose Send.");
        } else if (!recognitionFailed) {
          updateTranscriptDisplay("");
          setSpeechStatus("No speech was detected. Try again or type your message instead.", true);
        }
      };
      recognition.start();
      listening = true;
      refreshSpeechControls();
    } catch (error) {
      listening = false;
      updateTranscriptDisplay(recognitionFinalText);
      refreshSpeechControls();
      if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
        setSpeechStatus(recognitionErrorMessage("not-allowed"), true);
      } else {
        setSpeechStatus("The microphone could not start. Check your browser permissions or type your message instead.", true);
      }
    }
  }

  function stopVoiceCapture() {
    if (!recognition || !listening) return;
    recognitionStopping = true;
    try {
      recognition.stop();
    } catch {
      listening = false;
      updateTranscriptDisplay(recognitionFinalText);
      refreshSpeechControls();
      setSpeechStatus("Microphone stopped. You can try again or type your message.");
    }
  }

  async function startLiveConversation() {
    if (liveStarting || liveActive || busy) return;
    if (unsupportedActiveLanguage) {
      setLiveStatus("This saved conversation uses an older language. Start a new conversation to use live voice.", true);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setLiveStatus("Live microphone access is not available here. Use text chat or push-to-talk instead.", true);
      return;
    }

    stopVoiceForConversationChange();
    const run = ++liveRun;
    liveStarting = true;
    liveTranscriptParts = { user: "", model: "" };
    liveTranscript.textContent = "";
    updateSettingsDisplay();
    refreshAvailability();
    setLiveStatus("Preparing a short-lived Gemini Live session…");

    try {
      const response = await fetch("/api/live-token", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          ...getSettings(),
          partner: voicePreferences.avatar
        })
      });
      const result = await response.json().catch(() => ({}));
      if (run !== liveRun) return;
      if (!response.ok) {
        throw new Error(result.error || "Could not prepare live voice. Check the API key and Live API access.");
      }

      await liveAudioSession.start({
        token: result.token,
        model: result.model,
        config: result.config,
        history: messages.slice(-12).map(({ role, text }) => ({ role, text }))
      });
      if (run !== liveRun) {
        await liveAudioSession.stop({ notify: false });
        return;
      }
      liveActive = liveAudioSession.isActive();
      if (!liveActive) {
        throw new Error("The microphone session did not start. Try again or use text chat.");
      }
      setLiveStatus("Connecting. Your microphone will stream to Google during this session.");
    } catch (error) {
      if (run === liveRun) setLiveStatus(error.message || "Live voice could not start. Try again or use text chat.", true);
    } finally {
      if (run === liveRun) {
        liveStarting = false;
        updateSettingsDisplay();
        refreshAvailability();
      }
    }
  }

  async function stopLiveConversation({ showStatus = true } = {}) {
    const wasBusy = liveStarting || liveActive;
    liveRun++;
    liveStarting = false;
    liveActive = false;
    speechAnimation.stop();
    updateSettingsDisplay();
    refreshAvailability();
    if (liveAudioSession?.isActive()) {
      await liveAudioSession.stop({ notify: showStatus });
    } else if (showStatus && wasBusy) {
      setLiveStatus("Live conversation stopped. You can continue by text or start another session.");
    }
  }

  function stopVoiceForConversationChange() {
    if (listening && recognition) {
      recognitionStopping = true;
      try {
        recognition.stop();
      } catch {
        // A browser may have already ended capture.
      }
    }
    recognitionRun++;
    recognition = null;
    listening = false;
    updateTranscriptDisplay("");
    stopSpeechPlayback(false);
    if (liveAudioSession?.isActive() || liveStarting || liveActive) {
      void stopLiveConversation({ showStatus: false });
    }
    refreshSpeechControls();
  }

  function stopVoiceForSend() {
    if (!recognition) return;
    recognitionRun++;
    recognitionStopping = true;
    try {
      recognition.stop();
    } catch {
      // Ignore a browser that already ended capture.
    }
    recognition = null;
    listening = false;
    refreshSpeechControls();
    setSpeechStatus("Microphone stopped. Your message is ready to send.");
  }

  function iconFor(role) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    if (role === "user") {
      path.setAttribute("d", "M10 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5 6.2c.5-2.2 2.4-3.5 5-3.5s4.5 1.3 5 3.5");
    } else {
      path.setAttribute("d", "M4.2 5.5A2.3 2.3 0 0 1 6.5 3.2h7a2.3 2.3 0 0 1 2.3 2.3v4.1a2.3 2.3 0 0 1-2.3 2.3h-3.6l-3.8 2.6v-2.6h-.1a2.3 2.3 0 0 1-2.3-2.3V5.5Z");
    }
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.5");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    return svg;
  }

  function addMessage(role, text, extra = {}) {
    if (welcomeCard?.isConnected) welcomeCard.remove();
    const wrapper = document.createElement("article");
    wrapper.className = `message ${role}`;
    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.append(role === "model" ? makePartnerPortrait() : iconFor(role));
    const content = document.createElement("div");
    content.className = "message-content";
    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    if (role === "model") {
      appendSpeechWords(bubble, text);
    } else {
      bubble.textContent = text;
    }
    content.append(bubble);
    if (role === "model") {
      if (extra.correction) {
        const correction = document.createElement("div");
        correction.className = "correction";
        const title = document.createElement("strong");
        title.textContent = "A more natural way";
        const value = document.createElement("span");
        value.className = "learning-note-text";
        value.textContent = extra.correction;
        const body = document.createElement("div");
        body.className = "learning-note-body";
        body.append(value, createLearningNoteSpeechButton(extra.correction, "Hear correction", "correction"));
        correction.append(title, body);
        content.append(correction);
      }
      if (extra.explanation) {
        const note = document.createElement("div");
        note.className = "learning-note";
        const title = document.createElement("strong");
        title.textContent = "A little language note";
        const value = document.createElement("span");
        value.className = "learning-note-text";
        value.textContent = extra.explanation;
        const body = document.createElement("div");
        body.className = "learning-note-body";
        body.append(value, createLearningNoteSpeechButton(extra.explanation, "Hear explanation", "language note"));
        note.append(title, body);
        content.append(note);
      }
    }
    const meta = document.createElement("p");
    meta.className = "message-meta";
    meta.textContent = role === "user" ? "You" : "Your practice partner";
    content.append(meta);
    wrapper.append(avatar, content);
    messageList.append(wrapper);
    messageList.scrollTop = messageList.scrollHeight;
    refreshSpeechControls();
    return wrapper;
  }

  function addTyping() {
    if (welcomeCard?.isConnected) welcomeCard.remove();
    const wrapper = document.createElement("div");
    wrapper.className = "message";
    wrapper.id = "typing-indicator";
    wrapper.setAttribute("aria-label", "Your practice partner is writing");
    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.append(makePartnerPortrait());
    const dots = document.createElement("span");
    dots.className = "typing";
    dots.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) dots.append(document.createElement("span"));
    wrapper.append(avatar, dots);
    messageList.append(wrapper);
    messageList.scrollTop = messageList.scrollHeight;
  }

  function renderMessages() {
    messageList.replaceChildren();
    if (messages.length === 0) {
      messageList.append(welcomeCard);
      refreshSpeechControls();
      return;
    }
    for (const item of messages) addMessage(item.role, item.text, item);
    refreshSpeechControls();
  }

  async function checkStatus() {
    statusChecked = false;
    apiReady = false;
    refreshAvailability();
    if (!navigator.onLine) {
      setConnection("error", "Offline");
      showAlert("You’re offline. The practice space still works, but sending messages needs an internet connection.");
      return;
    }
    setConnection("", "Checking partner…");
    try {
      const response = await fetch("/api/status", { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!response.ok) throw new Error(`status-${response.status}`);
      const result = await response.json();
      statusChecked = true;
      apiReady = result.aiConfigured === true;
      if (apiReady) {
        setConnection("ready", "Partner is ready");
        hideAlert();
      } else {
        setConnection("error", "Partner needs setup");
        showAlert("Gemini isn’t configured yet. Add the API key to the server’s private .env file, then restart the app.");
      }
    } catch {
      statusChecked = true;
      apiReady = false;
      if (!navigator.onLine) {
        setConnection("error", "Offline");
        showAlert("You’re offline. The app shell is available, but sending messages needs an internet connection.");
      } else {
        setConnection("error", "Partner unavailable");
        showAlert("We couldn’t reach the chat service. Check that the app server is running and try again.");
      }
    }
    refreshAvailability();
  }

  async function sendMessage(rawText) {
    const text = rawText.trim();
    if (!text || busy || liveStarting || liveActive) return;
    if (unsupportedActiveLanguage) {
      showAlert("This saved conversation uses a language that is no longer supported. Start a new conversation to keep practicing.");
      return;
    }
    stopVoiceForSend();
    if (!navigator.onLine) {
      showAlert("You’re offline. Reconnect to the internet to send your message.");
      setConnection("error", "Offline");
      refreshAvailability();
      return;
    }
    if (!statusChecked || !apiReady) {
      await checkStatus();
      if (!apiReady) return;
    }
    hideAlert();
    const history = messages.map(({ role, text: messageText }) => ({ role, text: messageText }));
    messages.push({ role: "user", text });
    addMessage("user", text);
    saveState();
    input.value = "";
    resizeInput();
    busy = true;
    refreshAvailability();
    addTyping();
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          message: text,
          ...getSettings(),
          partner: voicePreferences.avatar,
          history
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 503 || result.aiConfigured === false) {
          throw new Error(result.error || "Gemini isn’t configured yet. Add the API key to the server’s private .env file and restart the app.");
        }
        if (response.status === 429) throw new Error("The practice partner is taking a breather. Wait a moment and try again.");
        throw new Error(result.error || "The chat service couldn’t answer just now. Please try again.");
      }
      if (typeof result.reply !== "string" || !result.reply.trim()) throw new Error("The chat service returned an empty reply. Please try again.");
      const reply = {
        role: "model",
        text: result.reply.trim(),
        correction: typeof result.correction === "string" ? result.correction.trim() : "",
        explanation: typeof result.explanation === "string" ? result.explanation.trim() : ""
      };
      $("#typing-indicator")?.remove();
      messages.push(reply);
      addMessage("model", reply.text, reply);
      saveState();
    } catch (error) {
      $("#typing-indicator")?.remove();
      const detail = error instanceof TypeError
        ? "We couldn’t connect to the chat service. Check your internet connection and try again."
        : error.message;
      showAlert(detail);
      if (!navigator.onLine) setConnection("error", "Offline");
      // Keep the learner's message in the local transcript; they can continue after resolving the issue.
    } finally {
      busy = false;
      refreshAvailability();
      input.focus();
    }
  }

  function resizeInput() {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 150)}px`;
    refreshAvailability();
  }

  function startNewConversation() {
    if (busy) {
      showAlert("Wait for your partner to finish replying before starting a new conversation.");
      return;
    }
    stopVoiceForConversationChange();
    saveState();
    const conversation = ConversationStore.createConversation(
      getConversationSettings(),
      createConversationId()
    );
    conversations.unshift(conversation);
    activeConversationId = conversation.id;
    unsupportedActiveLanguage = "";
    messages = [];
    updateSettingsDisplay();
    renderMessages();
    renderHistory();
    saveState();
    hideAlert();
    input.value = "";
    resizeInput();
    input.focus();
  }

  function openConversation(conversationId) {
    if (busy) {
      showAlert("Wait for your partner to finish replying before switching conversations.");
      return;
    }
    const conversation = conversations.find((item) => item.id === conversationId);
    if (!conversation || conversation.id === activeConversationId) return;

    stopVoiceForConversationChange();
    saveState();
    activeConversationId = conversation.id;
    voicePreferences.avatar = avatarChoices[conversation.partner]
      ? conversation.partner
      : "sunny";
    saveVoicePreferences();
    renderPartnerAvatar();
    messages = [...conversation.messages];
    unsupportedActiveLanguage = partnerSettings.SUPPORTED_LANGUAGES.includes(conversation.settings.language)
      ? ""
      : conversation.settings.language;
    if (!unsupportedActiveLanguage) {
      languageSelect.value = conversation.settings.language;
    }
    populateVoiceSelect();
    if ([...levelSelect.options].some((option) => option.value === conversation.settings.level)) {
      levelSelect.value = conversation.settings.level;
    }
    if ([...scenarioSelect.options].some((option) => option.value === conversation.settings.scenario)) {
      scenarioSelect.value = conversation.settings.scenario;
    }

    renderMessages();
    updateSettingsDisplay();
    hideAlert();
    input.value = "";
    resizeInput();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    sendMessage(input.value);
  });
  input.addEventListener("input", resizeInput);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!sendButton.disabled) sendMessage(input.value);
    }
  });
  avatarSelect.addEventListener("change", () => {
    if (!avatarChoices[avatarSelect.value]) return;
    stopSpeechPlayback(false);
    voicePreferences.avatar = avatarSelect.value;
    saveVoicePreferences();
    const conversation = getActiveConversation();
    if (conversation) {
      conversation.partner = voicePreferences.avatar;
      saveState();
    }
    renderPartnerAvatar();
    renderMessages();
  });
  voiceSelect.addEventListener("change", () => {
    stopSpeechPlayback(false);
    partnerSettings.setVoiceURIForLanguage(
      voicePreferences,
      languageSelect.value,
      voiceSelect.value
    );
    saveVoicePreferences();
  });
  previewPartnerButton.addEventListener("click", previewPartnerVoice);
  liveStartButton.addEventListener("click", startLiveConversation);
  liveStopButton.addEventListener("click", () => void stopLiveConversation());
  speechStartButton.addEventListener("click", startVoiceCapture);
  speechStopButton.addEventListener("click", stopVoiceCapture);
  speakLatestButton.addEventListener("click", speakLatestReply);
  stopSpeakingButton.addEventListener("click", () => stopSpeechPlayback());
  [languageSelect, levelSelect, scenarioSelect].forEach((select) => {
    select.addEventListener("change", () => {
      if (select === languageSelect) populateVoiceSelect();
      updateSettingsDisplay();
      refreshAvailability();
    });
  });
  $("#new-session").addEventListener("click", startNewConversation);
  $("#new-conversation").addEventListener("click", startNewConversation);
  historyList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-conversation-id]");
    if (button) openConversation(button.dataset.conversationId);
  });
  messageList.addEventListener("click", (event) => {
    const speakButton = event.target.closest("[data-speak-text]");
    if (speakButton && !speakButton.disabled) {
      speakText(speakButton.dataset.speakText, speakButton.dataset.speakLabel);
      return;
    }
    const promptButton = event.target.closest("[data-prompt]");
    if (!promptButton || promptButton.disabled) return;
    const prompt = starterPrompts[getSettings().language]?.[promptButton.dataset.prompt];
    if (prompt) sendMessage(prompt);
  });
  window.addEventListener("online", () => {
    hideAlert();
    checkStatus();
  });
  window.addEventListener("offline", () => {
    if (liveStarting || liveActive) void stopLiveConversation({ showStatus: false });
    apiReady = false;
    statusChecked = true;
    setConnection("error", "Offline");
    showAlert("You’re offline. The practice space still works, but sending messages needs an internet connection.");
    refreshAvailability();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (listening) stopVoiceCapture();
      if (speaking) stopSpeechPlayback();
      if (liveStarting || liveActive) void stopLiveConversation();
    }
  });
  window.addEventListener("pagehide", stopVoiceForConversationChange);
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installButton.hidden = false;
  });
  installButton.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    installButton.hidden = true;
  });
  window.addEventListener("appinstalled", () => {
    installButton.hidden = true;
    deferredInstallPrompt = null;
  });

  restoreState();
  initializeVoiceControls();
  renderHistory();
  updateSettingsDisplay();
  renderMessages();
  resizeInput();
  checkStatus();
  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {
      // The app remains usable without an offline cache.
    }));
  }
})();
