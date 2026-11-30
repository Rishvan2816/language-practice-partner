(function (root, factory) {
  const store = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = store;
  } else {
    root.ConversationStore = store;
  }
})(globalThis, function () {
  "use strict";

  const HISTORY_KEY = "say-something-conversations-v1";
  const LEGACY_KEY = "say-something-session-v1";
  const REPLY_LANGUAGES = ["English", "Japanese", "Korean"];
  const PRACTICE_ACTIVITIES = [
    "easy-greetings",
    "partner-practice",
    "language-quiz",
    "self-introductions",
  ];

  function normalizeMessages(value) {
    if (!Array.isArray(value)) return [];
    return value
      .filter((item) =>
        item &&
        ["user", "model"].includes(item.role) &&
        typeof item.text === "string"
      )
      .slice(-80)
      .map((item) => ({
        role: item.role,
        text: item.text,
        ...(typeof item.correction === "string" ? { correction: item.correction } : {}),
        ...(typeof item.explanation === "string" ? { explanation: item.explanation } : {}),
        ...(typeof item.speechText === "string" ? { speechText: item.speechText.slice(0, 2500) } : {}),
        ...(Array.isArray(item.vocabulary)
          ? {
            vocabulary: item.vocabulary.slice(0, 5).flatMap((entry) => {
              if (!entry || typeof entry !== "object") return [];
              const term = typeof entry.term === "string" ? entry.term.trim().slice(0, 100) : "";
              const meaning = typeof entry.meaning === "string" ? entry.meaning.trim().slice(0, 250) : "";
              const explanation = typeof entry.explanation === "string"
                ? entry.explanation.trim().slice(0, 400)
                : "";
              return term && meaning && explanation ? [{ term, meaning, explanation }] : [];
            }),
          }
          : {}),
      }));
  }

  function normalizeConversation(value, fallbackTimestamp) {
    if (!value || typeof value !== "object") return null;
    const settings = value.settings && typeof value.settings === "object" ? value.settings : value;
    const createdAt =
      typeof value.createdAt === "string" && !Number.isNaN(Date.parse(value.createdAt))
        ? value.createdAt
        : fallbackTimestamp;
    const updatedAt =
      typeof value.updatedAt === "string" && !Number.isNaN(Date.parse(value.updatedAt))
        ? value.updatedAt
        : createdAt;
    return {
      id: typeof value.id === "string" && value.id ? value.id : `session-${createdAt}`,
      createdAt,
      updatedAt,
      settings: {
        language: typeof settings.language === "string" ? settings.language : "English",
        replyLanguage: REPLY_LANGUAGES.includes(settings.replyLanguage)
          ? settings.replyLanguage
          : "English",
        activity: PRACTICE_ACTIVITIES.includes(settings.activity)
          ? settings.activity
          : "partner-practice",
        level: typeof settings.level === "string" ? settings.level : "Beginner",
        scenario:
          typeof settings.scenario === "string" ? settings.scenario : "Meeting someone new",
      },
      partner: typeof value.partner === "string" && value.partner ? value.partner : "sunny",
      messages: normalizeMessages(value.messages),
    };
  }

  function sortConversations(conversations) {
    return [...conversations].sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    );
  }

  function load(storage, now = () => new Date().toISOString()) {
    const timestamp = now();
    try {
      const saved = JSON.parse(storage.getItem(HISTORY_KEY) || "null");
      if (saved && saved.version === 1 && Array.isArray(saved.conversations)) {
        const conversations = sortConversations(saved.conversations
          .map((item) => normalizeConversation(item, timestamp))
          .filter(Boolean));
        const requestedActiveId =
          typeof saved.activeId === "string" ? saved.activeId : "";
        const activeId = conversations.some((item) => item.id === requestedActiveId)
          ? requestedActiveId
          : conversations[0]?.id || "";
        return { conversations: sortConversations(conversations), activeId };
      }
    } catch {
      // A damaged history file should not prevent recovery from the older single-session key.
    }

    try {
      const legacy = JSON.parse(storage.getItem(LEGACY_KEY) || "null");
      if (legacy && typeof legacy === "object") {
        const conversation = normalizeConversation(
          { ...legacy, id: `legacy-${Date.parse(timestamp)}`, createdAt: timestamp },
          timestamp,
        );
        return {
          conversations: conversation ? [conversation] : [],
          activeId: conversation?.id || "",
        };
      }
    } catch {
      // Start with an empty history when neither stored format can be read.
    }

    return { conversations: [], activeId: "" };
  }

  function createConversation(settings, id, timestamp = new Date().toISOString()) {
    return {
      id,
      createdAt: timestamp,
      updatedAt: timestamp,
      settings: {
        language: settings.language,
        replyLanguage: REPLY_LANGUAGES.includes(settings.replyLanguage)
          ? settings.replyLanguage
          : "English",
        activity: PRACTICE_ACTIVITIES.includes(settings.activity)
          ? settings.activity
          : "partner-practice",
        level: settings.level,
        scenario: settings.scenario,
      },
      partner: typeof settings.partner === "string" && settings.partner ? settings.partner : "sunny",
      messages: [],
    };
  }

  function save(storage, state) {
    const conversations = sortConversations(
      state.conversations.map((item) => normalizeConversation(item, new Date().toISOString())),
    );
    storage.setItem(
      HISTORY_KEY,
      JSON.stringify({
        version: 1,
        activeId: state.activeId,
        conversations,
      }),
    );
  }

  return { HISTORY_KEY, LEGACY_KEY, cleanMessages: normalizeMessages, createConversation, load, save };
});
