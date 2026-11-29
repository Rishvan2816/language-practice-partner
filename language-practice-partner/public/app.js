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
    English: {
      greeting: "Hi! What should I call you?",
      hobby: "What do you like to do in your free time?",
      recommendation: "What would you recommend for today?"
    },
    Spanish: {
      greeting: "¡Hola! ¿Cómo te llamas?",
      hobby: "¿Qué te gusta hacer en tu tiempo libre?",
      recommendation: "¿Qué me recomiendas para hoy?"
    },
    French: {
      greeting: "Bonjour ! Comment tu t’appelles ?",
      hobby: "Qu’est-ce que tu aimes faire pendant ton temps libre ?",
      recommendation: "Qu’est-ce que tu me recommandes pour aujourd’hui ?"
    },
    Italian: {
      greeting: "Ciao! Come ti chiami?",
      hobby: "Che cosa ti piace fare nel tempo libero?",
      recommendation: "Che cosa mi consigli per oggi?"
    },
    German: {
      greeting: "Hallo! Wie heißt du?",
      hobby: "Was machst du gern in deiner Freizeit?",
      recommendation: "Was empfiehlst du mir für heute?"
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
    },
    Filipino: {
      greeting: "Kumusta! Ano ang pangalan mo?",
      hobby: "Ano ang gusto mong gawin sa libreng oras mo?",
      recommendation: "Ano ang mairerekomenda mo para sa araw na ito?"
    }
  };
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
  const starterButtons = [...document.querySelectorAll(".starter-prompt")];
  let conversations = [];
  let activeConversationId = "";
  let messages = [];
  let busy = false;
  let deferredInstallPrompt = null;
  let apiReady = false;
  let statusChecked = false;

  const getSettings = () => ({
    language: languageSelect.value,
    level: levelSelect.value,
    scenario: scenarioSelect.value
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
      conversation.settings = getSettings();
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
        conversation = ConversationStore.createConversation(getSettings(), createConversationId());
        conversations.unshift(conversation);
        activeConversationId = conversation.id;
      }

      if ([...languageSelect.options].some((option) => option.value === conversation.settings.language)) {
        languageSelect.value = conversation.settings.language;
      }
      if ([...levelSelect.options].some((option) => option.value === conversation.settings.level)) {
        levelSelect.value = conversation.settings.level;
      }
      if ([...scenarioSelect.options].some((option) => option.value === conversation.settings.scenario)) {
        scenarioSelect.value = conversation.settings.scenario;
      }
      messages = ConversationStore.cleanMessages(conversation.messages);
      conversation.messages = messages;
      renderHistory();
    } catch {
      const conversation = ConversationStore.createConversation(getSettings(), createConversationId());
      conversations = [conversation];
      activeConversationId = conversation.id;
      messages = [];
    }
  }

  function updateSettingsDisplay() {
    partnerContext.textContent = `${getSettings().language} · ${levelSelect.options[levelSelect.selectedIndex].text}`;
    scenarioHint.textContent = scenarioHints[scenarioSelect.value] || "Choose a scene to get the conversation started.";
    input.placeholder = `Write a message in ${getSettings().language}…`;
    saveState();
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
    sendButton.disabled = busy || !input.value.trim() || !statusChecked || !apiReady || !navigator.onLine;
    $("#new-session").disabled = busy;
    $("#new-conversation").disabled = busy;
    starterButtons.forEach((button) => {
      button.disabled = busy || !apiReady || !navigator.onLine;
    });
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
    avatar.append(iconFor(role));
    const content = document.createElement("div");
    content.className = "message-content";
    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    bubble.textContent = text;
    content.append(bubble);
    if (role === "model") {
      if (extra.correction) {
        const correction = document.createElement("div");
        correction.className = "correction";
        const title = document.createElement("strong");
        title.textContent = "A more natural way";
        const value = document.createElement("span");
        value.textContent = extra.correction;
        correction.append(title, value);
        content.append(correction);
      }
      if (extra.explanation) {
        const note = document.createElement("div");
        note.className = "learning-note";
        const title = document.createElement("strong");
        title.textContent = "A little language note";
        const value = document.createElement("span");
        value.textContent = extra.explanation;
        note.append(title, value);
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
    avatar.append(iconFor("model"));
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
      return;
    }
    for (const item of messages) addMessage(item.role, item.text, item);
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
    if (!text || busy) return;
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
        body: JSON.stringify({ message: text, ...getSettings(), history })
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
    saveState();
    const conversation = ConversationStore.createConversation(
      getSettings(),
      createConversationId()
    );
    conversations.unshift(conversation);
    activeConversationId = conversation.id;
    messages = [];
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

    saveState();
    activeConversationId = conversation.id;
    messages = [...conversation.messages];
    if ([...languageSelect.options].some((option) => option.value === conversation.settings.language)) {
      languageSelect.value = conversation.settings.language;
    }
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
  [languageSelect, levelSelect, scenarioSelect].forEach((select) => {
    select.addEventListener("change", () => {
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
    const button = event.target.closest("[data-prompt]");
    if (!button || button.disabled) return;
    const prompt = starterPrompts[getSettings().language]?.[button.dataset.prompt];
    if (prompt) sendMessage(prompt);
  });
  window.addEventListener("online", () => {
    hideAlert();
    checkStatus();
  });
  window.addEventListener("offline", () => {
    apiReady = false;
    statusChecked = true;
    setConnection("error", "Offline");
    showAlert("You’re offline. The practice space still works, but sending messages needs an internet connection.");
    refreshAvailability();
  });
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
