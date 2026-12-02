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
  const activityHints = {
    "easy-greetings": "Learn a friendly first phrase with pronunciation and an English meaning.",
    "partner-practice": "Have a relaxed conversation at your level.",
    "language-quiz": "Answer one question at a time and get feedback in English.",
    "self-introductions": "Build a short introduction one detail at a time."
  };
  const activityStarters = {
    "easy-greetings": (language) =>
      `Help me practice easy greetings in ${language}. Start with one common, beginner-friendly greeting, show how to pronounce it, explain it in English, then wait for my reply.`,
    "partner-practice": (language, level) =>
      `Let's practice ${language} together at my ${level} level. Start with one simple question in ${language}, and add a brief English meaning if a beginner might need it.`,
    "language-quiz": (language, level) =>
      `Start a short ${language} quiz for my ${level} level. Ask one question and wait for my answer. After I answer, explain the result in English.`,
    "self-introductions": (language) =>
      `Help me make a simple self-introduction in ${language}. Ask me one easy question at a time, show a natural phrase with pronunciation and English meaning, and help me put the details together.`
  };
  const partnerSettings = window.PartnerSettings;
  const $ = (selector) => document.querySelector(selector);
  const languageSelect = $("#language");
  const replyLanguageSelect = $("#reply-language");
  const activitySelect = $("#activity");
  const levelSelect = $("#level");
  const scenarioSelect = $("#scenario");
  const form = $("#chat-form");
  const input = $("#message-input");
  const sendButton = $("#send-button");
  const messageList = $("#message-list");
  const conversationPanel = $(".conversation");
  const conversationResizeHandle = $("#conversation-resize-handle");
  const welcomeCard = $("#welcome-card");
  const alertBox = $("#app-alert");
  const connection = $("#connection-status");
  const connectionLabel = $("#connection-label");
  const installButton = $("#install-button");
  const appNav = $("#app-nav");
  const accountNavButton = $("#nav-account");
  const dashboardNavButton = $("#nav-dashboard");
  const practiceNavButton = $("#nav-practice");
  const authScreen = $("#auth-screen");
  const practiceWorkspace = $("#practice-workspace");
  const dashboardScreen = $("#dashboard-screen");
  const dashboardEmail = $("#dashboard-email");
  const dashboardSessions = $("#dashboard-sessions");
  const dashboardMessages = $("#dashboard-messages");
  const dashboardHistoryList = $("#dashboard-history-list");
  const dashboardHistoryEmpty = $("#dashboard-history-empty");
  const dashboardPracticeButton = $("#dashboard-start-practice");
  const dashboardNewConversationButton = $("#dashboard-new-conversation");
  const guestPracticeButton = $("#guest-practice");
  const authTabs = [...document.querySelectorAll("[data-auth-mode]")];
  const scenarioHint = $("#scenario-hint");
  const activityHint = $("#activity-hint");
  const partnerContext = $("#partner-context");
  const historyList = $("#history-list");
  const historyEmpty = $("#history-empty");
  const accountStatus = $("#account-status");
  const authStatus = $("#auth-status");
  const accountForm = $("#account-form");
  const accountHint = $("#account-hint");
  const accountSubmitButton = $("#account-submit");
  const accountSignOutButton = $("#account-sign-out");
  const importDeviceChatsButton = $("#import-device-chats");
  const progressSummary = $("#progress-summary");
  const storageNote = $("#storage-note");
  const avatarSelect = $("#avatar-select");
  const partnerPortrait = $("#partner-portrait");
  const tutorStage = $("[data-tutor-stage]");
  const tutorPartnerName = $("#tutor-partner-name");
  const tutorStateLabel = $("#tutor-state-label");
  const historicLanguageWarning = $("#historic-language-warning");
  const voiceSelect = $("#voice-select");
  const previewPartnerButton = $("#preview-partner");
  const speakLatestButton = $("#speak-latest");
  const stopSpeakingButton = $("#stop-speaking");
  const speechStartButton = $("#speech-start");
  const speechStopButton = $("#speech-stop");
  const speechTranscript = $("#speech-transcript");
  const speechStatus = $("#speech-status");
  const starterButtons = [...document.querySelectorAll(".activity-card")];
  const avatarChoices = partnerSettings.PARTNERS;
  const voicePreferenceKey = "say-something-voice-preferences-v1";
  const DEVICE_DEFAULT_VOICE = "__device_default__";
  const recognitionConstructor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const speechSynthesisSupported =
    "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
  let conversations = [];
  let activeConversationId = "";
  let messages = [];
  let busy = false;
  let activeChatRequestController = null;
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
  let tutorState = "idle";
  let unsupportedActiveLanguage = "";
  let availableVoices = [];
  let compatibleVoices = [];
  let speechPlayback = null;
  let activeSpokenWord = null;
  let voicePreferences = loadVoicePreferences();
  const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let activeStorage = localStorage;
  let cloudUser = null;
  let cloudAuthConfigured = false;
  let authMode = "login";
  let databaseReady = false;
  let deviceConversationsForImport = [];
  let sharedPracticeContent = new Map();
  let cloudSaveTimer = null;
  let cloudSyncInFlight = false;
  let pendingCloudConversation = null;
  const speechAnimation = window.SpeechAnimation.createSpeechAnimation({
    getImages: () => [...document.querySelectorAll("[data-partner-avatar]")],
    isReducedMotion: () => Boolean(reducedMotionQuery?.matches)
  });
  const getSettings = () => ({
    language: languageSelect.value,
    replyLanguage: replyLanguageSelect.value,
    activity: activitySelect.value,
    level: levelSelect.value,
    scenario: scenarioSelect.value
  });

  const getConversationSettings = () => ({
    ...getSettings(),
    partner: voicePreferences.avatar
  });

  function getActivityContent(language = getSettings().language, activity = getSettings().activity) {
    return sharedPracticeContent.get(`${language}:${activity}`) || null;
  }

  function getActivityStarter(activity, language, level) {
    const content = getActivityContent(language, activity);
    if (content?.starter_prompt) {
      return content.starter_prompt
        .replaceAll("{{language}}", language)
        .replaceAll("{{level}}", level);
    }
    return activityStarters[activity]?.(language, level) || "";
  }

  async function loadSharedPracticeContent() {
    if (!databaseReady) {
      sharedPracticeContent = new Map();
      return;
    }
    try {
      const result = await window.CloudStore.getContent();
      const items = Array.isArray(result.items) ? result.items : [];
      sharedPracticeContent = new Map(
        items.map((item) => [`${item.language}:${item.activity}`, item])
      );
      updateSettingsDisplay();
    } catch (error) {
      sharedPracticeContent = new Map();
      if (!cloudUser) {
        accountStatus.dataset.kind = "error";
        accountStatus.textContent = "Shared lesson content is not ready. Check that the database setup SQL has been run.";
      }
    }
  }

  function createConversationId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `session-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function namespaceStorage(storage, namespace) {
    const prefix = `${namespace}:`;
    return {
      getItem(key) {
        return storage.getItem(`${prefix}${key}`);
      },
      setItem(key, value) {
        storage.setItem(`${prefix}${key}`, value);
      },
      removeItem(key) {
        storage.removeItem(`${prefix}${key}`);
      },
    };
  }

  function setAccountStatus(message, kind = "") {
    [accountStatus, authStatus].forEach((status) => {
      if (!status) return;
      status.textContent = message;
      status.dataset.kind = kind;
    });
  }

  function updateAccountPanel(configured) {
    const signedIn = Boolean(cloudUser);
    accountForm.hidden = signedIn;
    importDeviceChatsButton.hidden = !signedIn || deviceConversationsForImport.length === 0;
    accountSubmitButton.disabled = !configured || signedIn;
    accountSignOutButton.disabled = !signedIn;
    progressSummary.hidden = !signedIn;
    accountNavButton.hidden = signedIn;
    dashboardNavButton.hidden = !signedIn;
    practiceNavButton.hidden = !signedIn;
    if (signedIn) {
      setAccountStatus(`Signed in as ${cloudUser.email}. Your conversations sync to your private account.`, "success");
      accountHint.textContent = "Your password is handled securely by the sign-in service and is never stored by this app.";
      storageNote.textContent = "Your saved conversations sync to your private account and stay available on this device.";
      dashboardEmail.textContent = cloudUser.email;
    } else if (configured) {
      setAccountStatus("Sign in or create an account to keep your chats and progress private across sessions.");
      accountHint.textContent = "Your password is handled securely by the sign-in service and is never stored by this app.";
      storageNote.textContent = "Chats stay on this device until you sign in to sync them privately.";
    } else {
      setAccountStatus("Cloud sign-in is not configured yet. Device-only chats still work.");
      accountHint.textContent = "Cloud accounts will be available when the hosted sign-in service is configured.";
      storageNote.textContent = "Chats are saved on this device. Cloud sync will be available after the database setup.";
    }
  }

  function showAppView(view, { updateHash = true } = {}) {
    const nextView = view === "dashboard" && !cloudUser ? "auth" : view;
    authScreen.hidden = nextView !== "auth";
    dashboardScreen.hidden = nextView !== "dashboard";
    practiceWorkspace.hidden = nextView !== "practice";
    appNav.hidden = nextView === "auth";
    if (updateHash) {
      const hash = nextView === "dashboard" ? "#dashboard" : nextView === "practice" ? "#practice" : "#login";
      if (window.location.hash !== hash) window.history.replaceState(null, "", hash);
    }
  }

  function setAuthMode(mode) {
    authMode = mode === "register" ? "register" : "login";
    authTabs.forEach((tab) => {
      const selected = tab.dataset.authMode === authMode;
      tab.classList.toggle("is-active", selected);
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    $("#auth-card-title").textContent = authMode === "register"
      ? "Create your account"
      : "Sign in to your space";
    accountSubmitButton.textContent = authMode === "register" ? "Create account" : "Log in";
    $("#account-password").autocomplete = authMode === "register" ? "new-password" : "current-password";
  }

  function mergeConversations(first, second) {
    const byId = new Map();
    for (const conversation of [...first, ...second]) {
      const existing = byId.get(conversation.id);
      if (!existing || Date.parse(conversation.updatedAt) >= Date.parse(existing.updatedAt)) {
        byId.set(conversation.id, conversation);
      }
    }
    return [...byId.values()].sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    );
  }

  function renderProgress(items = []) {
    if (!cloudUser) {
      progressSummary.hidden = true;
      dashboardSessions.textContent = "0";
      dashboardMessages.textContent = "0";
      return;
    }
    const sessions = items.reduce((total, item) => total + Number(item.sessions_started || 0), 0);
    const messagesSent = items.reduce((total, item) => total + Number(item.messages_sent || 0), 0);
    progressSummary.hidden = false;
    progressSummary.textContent = `${sessions} practice ${sessions === 1 ? "session" : "sessions"} · ${messagesSent} messages sent`;
    dashboardSessions.textContent = String(sessions);
    dashboardMessages.textContent = String(messagesSent);
  }

  async function refreshCloudProgress() {
    if (!cloudUser) return;
    const result = await window.CloudStore.getProgress();
    renderProgress(Array.isArray(result.items) ? result.items : []);
  }

  function scheduleCloudSave(conversation) {
    if (!cloudUser || !conversation) return;
    pendingCloudConversation = conversation;
    window.clearTimeout(cloudSaveTimer);
    cloudSaveTimer = window.setTimeout(async () => {
      if (cloudSyncInFlight || !pendingCloudConversation) return;
      const nextConversation = pendingCloudConversation;
      pendingCloudConversation = null;
      cloudSyncInFlight = true;
      try {
        await window.CloudStore.saveConversation(nextConversation);
        await refreshCloudProgress();
        setAccountStatus(`Signed in as ${cloudUser.email}. Your conversations are synced.`, "success");
      } catch (error) {
        setAccountStatus(error.message || "Cloud sync failed. Your device copy is still saved.", "error");
      } finally {
        cloudSyncInFlight = false;
        if (pendingCloudConversation) scheduleCloudSave(pendingCloudConversation);
      }
    }, 800);
  }

  function redrawConversationState({ scrollToLatest = false } = {}) {
    const active = getActiveConversation();
    messages = active ? [...active.messages] : [];
    if (active) {
      voicePreferences.avatar = avatarChoices[active.partner] ? active.partner : "sunny";
      if (partnerSettings.SUPPORTED_LANGUAGES.includes(active.settings.language)) {
        languageSelect.value = active.settings.language;
        unsupportedActiveLanguage = "";
      } else {
        unsupportedActiveLanguage = active.settings.language;
      }
      replyLanguageSelect.value = partnerSettings.REPLY_LANGUAGES.includes(active.settings.replyLanguage)
        ? active.settings.replyLanguage
        : "English";
      if ([...activitySelect.options].some((option) => option.value === active.settings.activity)) {
        activitySelect.value = active.settings.activity;
      }
      if ([...levelSelect.options].some((option) => option.value === active.settings.level)) {
        levelSelect.value = active.settings.level;
      }
      if ([...scenarioSelect.options].some((option) => option.value === active.settings.scenario)) {
        scenarioSelect.value = active.settings.scenario;
      }
      saveVoicePreferences();
      renderPartnerAvatar();
      populateVoiceSelect();
    }
    renderHistory();
    updateSettingsDisplay();
    renderMessages({ scrollToLatest });
    resizeInput();
  }

  async function activateCloudUser(user) {
    const deviceCopies = cloudUser ? [] : [...conversations];
    if (!cloudUser) deviceConversationsForImport = deviceCopies;
    cloudUser = { id: user.id, email: user.email || "your account" };
    activeStorage = namespaceStorage(localStorage, `say-something-user-${user.id}`);
    const savedAccountState = ConversationStore.load(activeStorage);
    if (savedAccountState.conversations.length) {
      restoreState();
    } else {
      conversations = [];
      activeConversationId = "";
      messages = [];
    }
    updateAccountPanel(true);

    const accountLocalCopies = [...conversations];
    const previousActiveId = activeConversationId;
    try {
      const result = await window.CloudStore.getConversations();
      const remoteCopies = Array.isArray(result.items) ? result.items : [];
      const remoteById = new Map(remoteCopies.map((item) => [item.id, item]));
      conversations = mergeConversations(accountLocalCopies, remoteCopies);
      activeConversationId = conversations.some((item) => item.id === previousActiveId)
        ? previousActiveId
        : conversations[0]?.id || "";
      if (!activeConversationId) {
        const conversation = ConversationStore.createConversation(
          getConversationSettings(),
          createConversationId()
        );
        conversations = [conversation];
        activeConversationId = conversation.id;
      }
      ConversationStore.save(activeStorage, {
        conversations,
        activeId: activeConversationId,
      });
      redrawConversationState({ scrollToLatest: true });
      const accountCopiesToSync = accountLocalCopies.filter((item) => {
        const remote = remoteById.get(item.id);
        return !remote || Date.parse(item.updatedAt) > Date.parse(remote.updatedAt);
      });
      if (accountCopiesToSync.length) {
        await window.CloudStore.importConversations(accountCopiesToSync);
      }
      await refreshCloudProgress();
      updateAccountPanel(true);
    } catch (error) {
      setAccountStatus(error.message || "Signed in, but saved conversations could not be loaded.", "error");
    }
    renderDashboardHistory();
    showAppView("dashboard");
  }

  async function initializeCloudSession() {
    try {
      const result = await window.CloudStore.getSession();
      updateAccountPanel(result.configured === true);
      if (result.authenticated && result.user) {
        await activateCloudUser(result.user);
      } else {
        showAppView(window.location.hash === "#practice" ? "practice" : "auth", { updateHash: false });
      }
    } catch {
      updateAccountPanel(false);
      setAccountStatus("The account service could not be reached. Device-only chats still work.", "error");
      showAppView(window.location.hash === "#practice" ? "practice" : "auth", { updateHash: false });
    }
  }

  async function importDeviceConversations() {
    if (!cloudUser || deviceConversationsForImport.length === 0) return;
    const currentById = new Map(conversations.map((item) => [item.id, item]));
    const importable = deviceConversationsForImport.filter((item) => {
      const existing = currentById.get(item.id);
      return !existing || Date.parse(item.updatedAt) > Date.parse(existing.updatedAt);
    });
    if (!importable.length) {
      setAccountStatus("There are no newer device conversations to import.", "success");
      return;
    }
    const confirmed = window.confirm(
      `Copy ${importable.length} device-only conversation${importable.length === 1 ? "" : "s"} into ${cloudUser.email}'s private account?`
    );
    if (!confirmed) return;
    importDeviceChatsButton.disabled = true;
    try {
      await window.CloudStore.importConversations(importable);
      conversations = mergeConversations(conversations, importable);
      deviceConversationsForImport = [];
      ConversationStore.save(activeStorage, { conversations, activeId: activeConversationId });
      redrawConversationState();
      await refreshCloudProgress();
      updateAccountPanel(true);
      setAccountStatus("Your device conversations were copied to your private account.", "success");
    } catch (error) {
      setAccountStatus(error.message || "The device conversations could not be imported.", "error");
    } finally {
      importDeviceChatsButton.disabled = false;
    }
  }

  async function signOutCloudAccount() {
    if (!cloudUser) return;
    accountSignOutButton.disabled = true;
    window.clearTimeout(cloudSaveTimer);
    try {
      if (pendingCloudConversation) {
        await window.CloudStore.saveConversation(pendingCloudConversation);
        pendingCloudConversation = null;
      }
      await window.CloudStore.signOut();
    } catch (error) {
      setAccountStatus(error.message || "Could not sign out. Try again.", "error");
      accountSignOutButton.disabled = false;
      return;
    }
    cloudUser = null;
    deviceConversationsForImport = [];
    activeStorage = localStorage;
    restoreState();
    redrawConversationState();
    updateAccountPanel(true);
    setAccountStatus("Signed out. Your private cloud conversations remain in your account.", "success");
    renderDashboardHistory();
    showAppView("auth");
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
    renderDashboardHistory();
  }

  function renderDashboardHistory() {
    dashboardHistoryList.replaceChildren();
    const ordered = cloudUser
      ? [...conversations].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      : [];
    dashboardHistoryEmpty.hidden = ordered.length > 0;
    for (const conversation of ordered) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "dashboard-conversation";
      button.dataset.conversationId = conversation.id;
      const title = document.createElement("span");
      title.className = "dashboard-conversation-title";
      title.textContent = conversationTitle(conversation);
      const meta = document.createElement("span");
      meta.className = "dashboard-conversation-meta";
      meta.textContent = `${conversation.settings.language} · ${formatConversationDate(conversation.updatedAt)}`;
      button.append(title, meta);
      dashboardHistoryList.append(button);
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
        ...(item.explanation ? { explanation: item.explanation } : {}),
        ...(item.speechText ? { speechText: item.speechText } : {}),
        ...(Array.isArray(item.vocabulary) ? { vocabulary: item.vocabulary } : {})
      }));
      conversation.updatedAt = new Date().toISOString();
      ConversationStore.save(activeStorage, {
        conversations,
        activeId: activeConversationId
      });
      activeStorage.removeItem(ConversationStore.LEGACY_KEY);
      conversations.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      renderHistory();
      scheduleCloudSave(conversation);
    } catch {
      showAlert("This browser couldn’t save the conversation on this device. You can still keep practicing for now.");
    }
  }

  function restoreState() {
    try {
      const state = ConversationStore.load(activeStorage);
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
      if (partnerSettings.REPLY_LANGUAGES.includes(conversation.settings.replyLanguage)) {
        replyLanguageSelect.value = conversation.settings.replyLanguage;
      } else {
        replyLanguageSelect.value = "English";
      }
      if ([...activitySelect.options].some((option) => option.value === conversation.settings.activity)) {
        activitySelect.value = conversation.settings.activity;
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
      : `${getSettings().language} · ${levelSelect.options[levelSelect.selectedIndex].text} · ${activitySelect.options[activitySelect.selectedIndex].text}`;
    scenarioHint.textContent = scenarioHints[scenarioSelect.value] || "Choose a scene to get the conversation started.";
    const sharedContent = getActivityContent();
    activityHint.textContent = sharedContent?.description
      || activityHints[activitySelect.value]
      || activityHints["partner-practice"];
    languageSelect.disabled = Boolean(unsupportedActiveLanguage);
    input.disabled = Boolean(unsupportedActiveLanguage) || busy;
    input.placeholder = unsupportedActiveLanguage
      ? "Start a new conversation to practice…"
      : `Write a message in ${getSettings().replyLanguage}…`;
    historicLanguageWarning.hidden = !unsupportedActiveLanguage;
    historicLanguageWarning.textContent = unsupportedActiveLanguage
      ? `This saved conversation is in ${unsupportedActiveLanguage}, which is no longer supported. Its messages remain readable. Start a new conversation to practice Tagalog, English, Japanese, or Korean.`
      : "";
    saveState();
  }

  function showAlert(message) {
    alertBox.replaceChildren();
    const text = document.createElement("span");
    text.textContent = message;
    alertBox.append(text);
    alertBox.hidden = false;
  }

  function showConnectionAlert(message) {
    showAlert(message);
    const retryButton = document.createElement("button");
    retryButton.className = "alert-retry-button";
    retryButton.type = "button";
    retryButton.textContent = "Check connection";
    retryButton.addEventListener("click", async () => {
      retryButton.disabled = true;
      hideAlert();
      await checkStatus();
    });
    alertBox.append(retryButton);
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
    input.disabled = Boolean(unsupportedActiveLanguage) || busy;
    sendButton.disabled =
      Boolean(unsupportedActiveLanguage) ||
      busy ||
      !input.value.trim() ||
      !statusChecked ||
      !apiReady ||
      !navigator.onLine;
    $("#new-session").disabled = busy;
    $("#new-conversation").disabled = busy;
    starterButtons.forEach((button) => {
      button.disabled =
        Boolean(unsupportedActiveLanguage) || busy || !apiReady || !navigator.onLine;
    });
    refreshSpeechControls();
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

  function setTutorState(state) {
    const labels = {
      idle: "Ready when you are",
      listening: "Listening to you",
      thinking: "Thinking of a reply",
      speaking: "Speaking",
    };
    tutorState = Object.hasOwn(labels, state) ? state : "idle";
    if (tutorStage) tutorStage.dataset.tutorState = tutorState;
    if (tutorStateLabel) tutorStateLabel.textContent = labels[tutorState];
    speechAnimation.setState(tutorState);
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

  function speechLocale(language = getSettings().replyLanguage) {
    return partnerSettings.SPEECH_LOCALES[language] || "en-US";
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
    const partner = avatarChoices[voicePreferences.avatar] || avatarChoices.sunny;
    if (partnerPortrait) {
      configurePartnerImage(partnerPortrait, voicePreferences.avatar);
    }
    if (tutorPartnerName) tutorPartnerName.textContent = partner.label;
    if (tutorStage) tutorStage.setAttribute("aria-label", `${partner.label}, your AI practice tutor`);
    if (avatarSelect) avatarSelect.value = voicePreferences.avatar;
  }

  function refreshSpeechControls() {
    if (speechStartButton) {
      speechStartButton.disabled = busy || !recognitionConstructor || listening;
    }
    if (speechStopButton) speechStopButton.disabled = !listening;
    if (voiceSelect) {
      voiceSelect.disabled = !speechSynthesisSupported || compatibleVoices.length === 0;
    }
    if (previewPartnerButton) previewPartnerButton.disabled = !speechSynthesisSupported;
    if (speakLatestButton) {
      speakLatestButton.disabled =
        !speechSynthesisSupported || !messages.some((item) => item.role === "model");
    }
    if (stopSpeakingButton) stopSpeakingButton.disabled = !speaking;
    messageList.querySelectorAll("[data-speak-text]").forEach((button) => {
      button.disabled = !speechSynthesisSupported;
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

  function findSelectedVoice(language = replyLanguageSelect.value) {
    const selectedVoiceURI = partnerSettings.voiceURIForLanguage(
      voicePreferences,
      language
    );
    const targetLocale = speechLocale(language);
    const languageVoices = language === replyLanguageSelect.value
      ? compatibleVoices
      : partnerSettings.matchingVoices(availableVoices, targetLocale);
    if (selectedVoiceURI === DEVICE_DEFAULT_VOICE && language === replyLanguageSelect.value) return undefined;
    const savedVoice = availableVoices.find(
      (voice, index) => deviceVoiceKey(voice, index) === selectedVoiceURI
    );
    if (savedVoice && partnerSettings.voiceMatchesLocale(savedVoice.lang, targetLocale)) {
      return savedVoice;
    }
    return languageVoices.find(
      (voice) => voice.lang.toLowerCase() === targetLocale.toLowerCase()
    ) || languageVoices[0];
  }

  function populateVoiceSelect() {
    if (!voiceSelect) return;
    availableVoices = speechSynthesisSupported
      ? window.speechSynthesis.getVoices()
      : [];
    compatibleVoices = partnerSettings.matchingVoices(availableVoices, speechLocale());
    let previousChoice = partnerSettings.voiceURIForLanguage(
      voicePreferences,
      replyLanguageSelect.value
    );
    const savedVoice = availableVoices.find(
      (voice, index) => deviceVoiceKey(voice, index) === previousChoice
    );
    const savedVoiceMatches = savedVoice
      && partnerSettings.voiceMatchesLocale(savedVoice.lang, speechLocale());
    let selectedVoice = savedVoiceMatches ? savedVoice : null;
    if (!selectedVoice && previousChoice !== DEVICE_DEFAULT_VOICE) {
      selectedVoice = compatibleVoices.find(
        (voice) => voice.lang.toLowerCase() === speechLocale().toLowerCase()
      ) || compatibleVoices[0] || null;
    }
    voiceSelect.replaceChildren();

    const defaultOption = document.createElement("option");
    defaultOption.value = DEVICE_DEFAULT_VOICE;
    defaultOption.textContent = !speechSynthesisSupported
      ? "Speech not available"
      : compatibleVoices.length
        ? "Device default"
        : `No ${getSettings().replyLanguage} voice installed`;
    voiceSelect.append(defaultOption);

    for (const voice of compatibleVoices) {
      const index = availableVoices.indexOf(voice);
      const option = document.createElement("option");
      option.value = deviceVoiceKey(voice, index);
      option.textContent = `${voice.name} · ${voice.lang}`;
      voiceSelect.append(option);
    }

    if (selectedVoice) {
      const selectedIndex = availableVoices.indexOf(selectedVoice);
      previousChoice = deviceVoiceKey(selectedVoice, selectedIndex);
      partnerSettings.setVoiceURIForLanguage(voicePreferences, replyLanguageSelect.value, previousChoice);
      voiceSelect.value = previousChoice;
    } else {
      const useExplicitDefault = previousChoice === DEVICE_DEFAULT_VOICE;
      previousChoice = useExplicitDefault ? DEVICE_DEFAULT_VOICE : "";
      partnerSettings.setVoiceURIForLanguage(voicePreferences, replyLanguageSelect.value, previousChoice);
      voiceSelect.value = DEVICE_DEFAULT_VOICE;
    }
    saveVoicePreferences();
    if (!speechSynthesisSupported) {
      voiceSelect.title = "Spoken replies are not available in this browser. You can still read every reply.";
    } else if (!compatibleVoices.length) {
      voiceSelect.title = `No voice for ${getSettings().replyLanguage} is installed. The browser default may sound different.`;
    } else {
      voiceSelect.title = `Only voices for ${getSettings().replyLanguage} are shown.`;
    }
    refreshSpeechControls();
  }

  function initializeVoiceControls() {
    partnerSettings.migrateLegacyVoicePreference(voicePreferences, replyLanguageSelect.value);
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
          setTutorState(isSpeaking ? "speaking" : listening ? "listening" : busy ? "thinking" : "idle");
          refreshSpeechControls();
        },
        onStart: (contentType) => {
          setTutorState("speaking");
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
    } else if (!compatibleVoices.length) {
      setSpeechStatus(`Voice controls are ready, but this device has no ${getSettings().replyLanguage} voice. The browser default may sound different.`);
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
    setTutorState(listening ? "listening" : busy ? "thinking" : "idle");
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

  function speakModelReply(reply, boundaryTarget = null) {
    const language = getSettings().language;
    if (
      ["Japanese", "Korean"].includes(language) &&
      typeof reply.speechText === "string" &&
      reply.speechText.trim()
    ) {
      const vocabularyText = Array.isArray(reply.vocabulary)
        ? reply.vocabulary
          .map((item) => [item.term, item.meaning, item.explanation].filter(Boolean).join(". "))
          .filter(Boolean)
          .join(". ")
        : "";
      const explanationText = [reply.explanation, vocabularyText].filter(Boolean).join(". ");
      const segments = [{ text: reply.speechText, language }];
      if (explanationText) {
        segments.push({ text: explanationText, language: getSettings().replyLanguage });
      }
      const started = speechPlayback?.speakSequence(segments, {
        partnerId: voicePreferences.avatar,
        contentType: "reply",
      });
      if (started) {
        setSpeechStatus(`Starting the ${language} phrase and word-by-word explanation…`);
        return;
      }
    }
    speakText(reply.text, "reply", voicePreferences.avatar, boundaryTarget);
  }

  function previewPartnerVoice() {
    const partnerId = avatarSelect.value;
    const partner = avatarChoices[partnerId];
    if (!partner) return;
    const samples = {
      English: `Hi! I'm ${partner.label}. Let's practice together, one small step at a time.`,
      Japanese: `こんにちは！${partner.label}です。一緒に少しずつ練習しましょう。`,
      Korean: `안녕하세요! 저는 ${partner.label}예요. 함께 조금씩 연습해 봐요.`
    };
    speakText(samples[replyLanguageSelect.value] || samples.English, `${partner.label}'s voice preview`, partnerId);
  }

  function speakLatestReply() {
    const latestReply = [...messages].reverse().find((item) => item.role === "model");
    if (!latestReply) {
      setSpeechStatus("Your partner has not replied yet.");
      return;
    }
    const replyBubble = [...messageList.querySelectorAll(".message.model .message-bubble")].at(-1);
    speakModelReply(latestReply, replyBubble);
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

  function finishVoiceCapture(run) {
    if (run !== recognitionRun) return;
    const transcript = recognitionFinalText.trim();
    const baseText = recognitionBaseText.trim();
    const failed = recognitionFailed;
    const wasStopping = recognitionStopping;
    recognition = null;
    listening = false;
    recognitionStopping = false;
    recognitionFailed = false;
    recognitionFinalText = "";
    recognitionBaseText = "";
    refreshSpeechControls();

    if (failed) {
      setTutorState(busy ? "thinking" : "idle");
      return;
    }
    if (!transcript) {
      setTutorState("idle");
      updateTranscriptDisplay("");
      setSpeechStatus(wasStopping
        ? "No speech was recognized. Try again or type your message."
        : "No speech was detected. Try again or type your message instead.", true);
      return;
    }

    const message = [baseText, transcript].filter(Boolean).join(" ");
    input.value = message;
    resizeInput();
    updateTranscriptDisplay(transcript);
    setSpeechStatus("Sending your voice message…");
    setTutorState("thinking");
    void sendMessage(message, { speakReply: true });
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
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        if (run !== recognitionRun) return;
        listening = true;
        setTutorState("listening");
        refreshSpeechControls();
        setSpeechStatus("Listening. Speak naturally, then choose Stop & send when you are done.");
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
          setSpeechStatus("Words recognized. Continue speaking or choose Stop & send.");
        }
      };
      recognition.onerror = (event) => {
        if (run !== recognitionRun || recognitionStopping && event.error === "aborted") return;
        recognitionFailed = true;
        listening = false;
        setTutorState(busy ? "thinking" : "idle");
        updateTranscriptDisplay(recognitionFinalText);
        refreshSpeechControls();
        setSpeechStatus(recognitionErrorMessage(event.error), true);
      };
      recognition.onnomatch = () => {
        if (run !== recognitionRun) return;
        updateTranscriptDisplay(recognitionFinalText);
        setSpeechStatus("No speech was recognized. Try again or type your message instead.", true);
        setTutorState("idle");
      };
      recognition.onend = () => {
        if (run !== recognitionRun) return;
        finishVoiceCapture(run);
      };
      recognition.start();
      listening = true;
      setTutorState("listening");
      refreshSpeechControls();
    } catch (error) {
      recognition = null;
      listening = false;
      setTutorState("idle");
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
      finishVoiceCapture(recognitionRun);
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
    setTutorState("idle");
    updateTranscriptDisplay("");
    stopSpeechPlayback(false);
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
    setTutorState("idle");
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

  function addMessage(role, text, extra = {}, shouldFollow = window.ChatScroll.shouldFollow(messageList)) {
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
      if (Array.isArray(extra.vocabulary) && extra.vocabulary.length) {
        const note = document.createElement("div");
        note.className = "learning-note vocabulary-note";
        const title = document.createElement("strong");
        title.textContent = "Word by word";
        const list = document.createElement("ol");
        list.className = "vocabulary-list";
        for (const item of extra.vocabulary) {
          if (!item || typeof item.term !== "string" || typeof item.meaning !== "string") continue;
          const entry = document.createElement("li");
          const term = document.createElement("span");
          term.className = "vocabulary-term";
          term.textContent = item.term;
          const meaning = document.createElement("span");
          meaning.className = "vocabulary-meaning";
          meaning.textContent = ` — ${item.meaning}`;
          entry.append(term, meaning);
          if (typeof item.explanation === "string" && item.explanation) {
            const explanation = document.createElement("span");
            explanation.className = "vocabulary-explanation";
            explanation.textContent = item.explanation;
            entry.append(explanation);
          }
          list.append(entry);
        }
        if (list.children.length) {
          note.append(title, list);
          content.append(note);
        }
      }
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
    if (shouldFollow) window.ChatScroll.scrollToLatest(messageList);
    refreshSpeechControls();
    return wrapper;
  }

  function addTyping() {
    const shouldFollow = window.ChatScroll.shouldFollow(messageList);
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
    if (shouldFollow) window.ChatScroll.scrollToLatest(messageList);
  }

  function renderMessages({ scrollToLatest = false } = {}) {
    const wasFollowing = window.ChatScroll.shouldFollow(messageList);
    const previousScrollTop = messageList.scrollTop;
    messageList.replaceChildren();
    if (messages.length === 0) {
      messageList.append(welcomeCard);
      refreshSpeechControls();
      return;
    }
    for (const item of messages) addMessage(item.role, item.text, item, false);
    if (scrollToLatest || wasFollowing) {
      window.ChatScroll.scrollToLatest(messageList);
    } else {
      messageList.scrollTop = Math.min(
        previousScrollTop,
        Math.max(0, messageList.scrollHeight - messageList.clientHeight)
      );
    }
    refreshSpeechControls();
  }

  async function checkStatus() {
    statusChecked = false;
    apiReady = false;
    refreshAvailability();
    if (!navigator.onLine) {
      setConnection("error", "Offline");
      showConnectionAlert("You’re offline. The practice space still works, but sending messages needs an internet connection.");
      return;
    }
    setConnection("", "Checking partner…");
    try {
      const response = await fetch("/api/status", {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`status-${response.status}`);
      const result = await response.json();
      statusChecked = true;
      apiReady = result.aiConfigured === true;
      databaseReady = result.databaseConfigured === true;
      cloudAuthConfigured = result.authConfigured === true;
      updateAccountPanel(cloudAuthConfigured);
      void loadSharedPracticeContent();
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
      databaseReady = false;
      cloudAuthConfigured = false;
      updateAccountPanel(false);
      if (!navigator.onLine) {
        setConnection("error", "Offline");
        showConnectionAlert("You’re offline. The app shell is available, but sending messages needs an internet connection.");
      } else {
        setConnection("error", "Partner unavailable");
        showConnectionAlert("We couldn’t reach the chat service. Check your internet connection and try again.");
      }
    }
    refreshAvailability();
  }

  async function signInToCloud(event) {
    event.preventDefault();
    if (!cloudAuthConfigured) {
      setAccountStatus("Cloud sign-in is not configured yet. Device-only chats still work.", "error");
      return;
    }
    const email = $("#account-email").value.trim();
    const password = $("#account-password").value;
    accountSubmitButton.disabled = true;
    setAccountStatus("Signing in…");
    try {
      const result = await window.CloudStore.signIn(email, password);
      $("#account-password").value = "";
      await activateCloudUser(result.user);
    } catch (error) {
      setAccountStatus(error.message || "Sign-in failed. Check your details and try again.", "error");
    } finally {
      accountSubmitButton.disabled = !cloudAuthConfigured || Boolean(cloudUser);
    }
  }

  async function createCloudAccount(event) {
    event.preventDefault();
    if (!cloudAuthConfigured) {
      setAccountStatus("Cloud sign-in is not configured yet. Device-only chats still work.", "error");
      return;
    }
    const email = $("#account-email").value.trim();
    const password = $("#account-password").value;
    accountSubmitButton.disabled = true;
    setAccountStatus("Creating your private account…");
    try {
      const result = await window.CloudStore.createAccount(email, password);
      $("#account-password").value = "";
      if (result.authenticated && result.user) {
        await activateCloudUser(result.user);
      } else {
        setAuthMode("login");
        setAccountStatus(
          result.message || "Check your email to confirm the account, then sign in.",
          "success"
        );
      }
    } catch (error) {
      setAccountStatus(error.message || "The account could not be created. Try again.", "error");
    } finally {
      accountSubmitButton.disabled = !cloudAuthConfigured || Boolean(cloudUser);
    }
  }

  async function sendMessage(rawText, { speakReply = false } = {}) {
    const text = rawText.trim();
    if (!text || busy) return;
    if (speaking) stopSpeechPlayback(false);
    if (unsupportedActiveLanguage) {
      setTutorState("idle");
      showAlert("This saved conversation uses a language that is no longer supported. Start a new conversation to keep practicing.");
      return;
    }
    stopVoiceForSend();
    setTutorState("thinking");
    if (!navigator.onLine) {
      showConnectionAlert("You’re offline. Reconnect to the internet to send your message.");
      setConnection("error", "Offline");
      setTutorState("idle");
      refreshAvailability();
      return;
    }
    if (!statusChecked || !apiReady) {
      await checkStatus();
      if (!apiReady) {
        setTutorState("idle");
        return;
      }
    }
    if (!navigator.onLine) {
      setConnection("error", "Offline");
      showConnectionAlert("You’re offline. Reconnect to the internet before sending your message.");
      refreshAvailability();
      return;
    }
    hideAlert();
    const history = messages.map(({ role, text: messageText }) => ({ role, text: messageText }));
    const userBubble = addMessage("user", text);
    input.value = "";
    resizeInput();
    busy = true;
    setTutorState("thinking");
    refreshAvailability();
    addTyping();
    const requestController = new AbortController();
    activeChatRequestController = requestController;
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          message: text,
          ...getSettings(),
          partner: voicePreferences.avatar,
          history
        }),
        signal: requestController.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 503 || result.aiConfigured === false) {
          throw new Error(result.error || "Gemini isn’t configured yet. Add the API key to the server’s private .env file and restart the app.");
        }
        if (response.status === 429) throw new Error("The practice partner is taking a breather. Wait a moment and try again.");
        if (response.status === 502 || response.status === 504) {
          const error = new Error(result.error || "The chat service couldn’t be reached. Check your connection and try again.");
          error.connectionLost = true;
          throw error;
        }
        throw new Error(result.error || "The chat service couldn’t answer just now. Please try again.");
      }
      if (requestController.signal.aborted || !navigator.onLine) {
        const error = new Error("The connection was lost before the reply arrived.");
        error.name = "AbortError";
        throw error;
      }
      if (typeof result.reply !== "string" || !result.reply.trim()) throw new Error("The chat service returned an empty reply. Please try again.");
      const reply = {
        role: "model",
        text: result.reply.trim(),
        correction: typeof result.correction === "string" ? result.correction.trim() : "",
        explanation: typeof result.explanation === "string" ? result.explanation.trim() : "",
        ...(typeof result.speechText === "string" ? { speechText: result.speechText.trim() } : {}),
        ...(Array.isArray(result.vocabulary) ? { vocabulary: result.vocabulary } : {})
      };
      $("#typing-indicator")?.remove();
      messages.push({ role: "user", text });
      messages.push(reply);
      addMessage("model", reply.text, reply);
      saveState();
      if (speakReply) {
        const replyBubble = [...messageList.querySelectorAll(".message.model .message-bubble")].at(-1);
        speakModelReply(reply, replyBubble);
      }
    } catch (error) {
      $("#typing-indicator")?.remove();
      userBubble.remove();
      input.value = text;
      resizeInput();
      const connectionLost =
        error.connectionLost === true ||
        !navigator.onLine ||
        error instanceof TypeError ||
        error.name === "AbortError";
      if (connectionLost) {
        apiReady = false;
        statusChecked = false;
        setConnection("error", navigator.onLine ? "Partner unavailable" : "Offline");
        showConnectionAlert(
          navigator.onLine
            ? "The chat service couldn’t be reached. Your message is back in the box; check your connection and try again."
            : "You’re offline. Your message is back in the box and was not sent for a reply.",
        );
      } else {
        showAlert(error.message);
      }
    } finally {
      if (activeChatRequestController === requestController) {
        activeChatRequestController = null;
      }
      busy = false;
      setTutorState(speaking ? "speaking" : "idle");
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
    replyLanguageSelect.value = partnerSettings.REPLY_LANGUAGES.includes(conversation.settings.replyLanguage)
      ? conversation.settings.replyLanguage
      : "English";
    populateVoiceSelect();
    if ([...levelSelect.options].some((option) => option.value === conversation.settings.level)) {
      levelSelect.value = conversation.settings.level;
    }
    if ([...scenarioSelect.options].some((option) => option.value === conversation.settings.scenario)) {
      scenarioSelect.value = conversation.settings.scenario;
    }
    if ([...activitySelect.options].some((option) => option.value === conversation.settings.activity)) {
      activitySelect.value = conversation.settings.activity;
    }

    renderMessages({ scrollToLatest: true });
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
      replyLanguageSelect.value,
      voiceSelect.value
    );
    saveVoicePreferences();
  });
  previewPartnerButton.addEventListener("click", previewPartnerVoice);
  speechStartButton.addEventListener("click", startVoiceCapture);
  speechStopButton.addEventListener("click", stopVoiceCapture);
  speakLatestButton.addEventListener("click", speakLatestReply);
  stopSpeakingButton.addEventListener("click", () => stopSpeechPlayback());
  [languageSelect, replyLanguageSelect, activitySelect, levelSelect, scenarioSelect].forEach((select) => {
    select.addEventListener("change", () => {
      if (select === replyLanguageSelect) {
        stopVoiceForConversationChange();
        populateVoiceSelect();
      }
      updateSettingsDisplay();
      refreshAvailability();
    });
  });
  $("#new-session").addEventListener("click", startNewConversation);
  $("#new-conversation").addEventListener("click", startNewConversation);
  authTabs.forEach((tab) => {
    tab.addEventListener("click", () => setAuthMode(tab.dataset.authMode));
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const nextIndex = (authTabs.indexOf(tab) + (event.key === "ArrowRight" ? 1 : authTabs.length - 1)) % authTabs.length;
      authTabs[nextIndex].focus();
      setAuthMode(authTabs[nextIndex].dataset.authMode);
    });
  });
  accountForm.addEventListener("submit", (event) => {
    if (authMode === "register") createCloudAccount(event);
    else signInToCloud(event);
  });
  accountSignOutButton.addEventListener("click", signOutCloudAccount);
  importDeviceChatsButton.addEventListener("click", importDeviceConversations);
  dashboardNavButton.addEventListener("click", () => showAppView("dashboard"));
  practiceNavButton.addEventListener("click", () => showAppView("practice"));
  accountNavButton.addEventListener("click", () => {
    setAuthMode("login");
    showAppView("auth");
  });
  dashboardPracticeButton.addEventListener("click", () => showAppView("practice"));
  guestPracticeButton.addEventListener("click", () => showAppView("practice"));
  dashboardNewConversationButton.addEventListener("click", () => {
    startNewConversation();
    showAppView("practice");
  });
  historyList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-conversation-id]");
    if (button) openConversation(button.dataset.conversationId);
  });
  dashboardHistoryList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-conversation-id]");
    if (!button) return;
    showAppView("practice");
    openConversation(button.dataset.conversationId);
  });
  messageList.addEventListener("click", (event) => {
    const speakButton = event.target.closest("[data-speak-text]");
    if (speakButton && !speakButton.disabled) {
      speakText(speakButton.dataset.speakText, speakButton.dataset.speakLabel);
      return;
    }
    const activityButton = event.target.closest("[data-activity]");
    if (!activityButton || activityButton.disabled) return;
    const activity = activityButton.dataset.activity;
    const starter = getActivityStarter(activity, getSettings().language, getSettings().level);
    if (!starter) return;
    activitySelect.value = activity;
    updateSettingsDisplay();
    sendMessage(starter);
  });
  window.addEventListener("online", () => {
    hideAlert();
    checkStatus();
  });
  window.addEventListener("offline", () => {
    apiReady = false;
    statusChecked = true;
    activeChatRequestController?.abort();
    if (listening) stopVoiceCapture();
    setConnection("error", "Offline");
    showConnectionAlert("You’re offline. The practice space still works, but sending messages needs an internet connection.");
    refreshAvailability();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (listening) stopVoiceCapture();
      if (speaking) stopSpeechPlayback();
    }
  });
  reducedMotionQuery?.addEventListener?.("change", () => speechAnimation.refreshMotionPreference());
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

  let conversationResizeStorage;
  try {
    conversationResizeStorage = window.localStorage;
  } catch {
    conversationResizeStorage = null;
  }
  window.ConversationResize?.createConversationResize({
    element: conversationPanel,
    handle: conversationResizeHandle,
    storage: conversationResizeStorage,
    windowObject: window,
  });

  restoreState();
  setAuthMode("login");
  showAppView(window.location.hash === "#practice" ? "practice" : "auth", { updateHash: false });
  updateAccountPanel(false);
  initializeVoiceControls();
  renderHistory();
  updateSettingsDisplay();
  renderMessages();
  resizeInput();
  checkStatus();
  void initializeCloudSession();
  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {
      // The app remains usable without an offline cache.
    }));
  }
})();
