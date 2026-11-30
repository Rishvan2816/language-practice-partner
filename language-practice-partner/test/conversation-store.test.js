"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const Store = require("../public/conversation-store");

function createMemoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
  };
}

test("migrates the existing single conversation without losing its messages or settings", () => {
  const storage = createMemoryStorage({
    [Store.LEGACY_KEY]: JSON.stringify({
      language: "Spanish",
      replyLanguage: "Taglish",
      activity: "old-mode",
      level: "Intermediate",
      scenario: "At a café",
      messages: [
        { role: "user", text: "Hola" },
        { role: "model", text: "¡Hola!", correction: "", explanation: "" },
      ],
    }),
  });

  const state = Store.load(storage, () => "2026-11-30T10:30:00.000Z");
  assert.equal(state.conversations.length, 1);
  assert.equal(state.activeId, "legacy-1796034600000");
  assert.equal(state.conversations[0].settings.language, "Spanish");
  assert.equal(state.conversations[0].settings.replyLanguage, "English");
  assert.equal(state.conversations[0].settings.activity, "partner-practice");
  assert.equal(state.conversations[0].partner, "sunny");
  assert.deepEqual(
    state.conversations[0].messages.map((item) => item.text),
    ["Hola", "¡Hola!"],
  );

  Store.save(storage, state);
  const restored = Store.load(storage, () => "2026-12-01T10:30:00.000Z");
  assert.equal(restored.conversations.length, 1);
  assert.equal(restored.conversations[0].createdAt, "2026-11-30T10:30:00.000Z");
  assert.equal(restored.conversations[0].settings.language, "Spanish");
});

test("stores separate conversations and restores the selected conversation", () => {
  const storage = createMemoryStorage();
  const first = Store.createConversation(
    { language: "English", level: "Beginner", scenario: "Meeting someone new", partner: "moss" },
    "chat-1",
    "2026-11-29T10:00:00.000Z",
  );
  first.messages.push({ role: "user", text: "Hello" });
  const second = Store.createConversation(
    { language: "Japanese", level: "Intermediate", scenario: "Travel and directions", partner: "coco" },
    "chat-2",
    "2026-11-30T10:00:00.000Z",
  );

  Store.save(storage, { conversations: [first, second], activeId: "chat-2" });
  const restored = Store.load(storage);

  assert.equal(restored.activeId, "chat-2");
  assert.deepEqual(restored.conversations.map((item) => item.id), ["chat-2", "chat-1"]);
  assert.equal(restored.conversations[1].messages[0].text, "Hello");
  assert.equal(restored.conversations[0].settings.language, "Japanese");
  assert.equal(restored.conversations[0].settings.replyLanguage, "English");
  assert.equal(restored.conversations[1].partner, "moss");
  assert.equal(restored.conversations[0].partner, "coco");
});

test("saves a partner selection change without changing the conversation content", () => {
  const storage = createMemoryStorage();
  const conversation = Store.createConversation(
    { language: "Korean", level: "Advanced", scenario: "At a café", partner: "sunny" },
    "chat-partner-switch",
    "2026-11-30T10:00:00.000Z",
  );
  conversation.messages.push({ role: "user", text: "커피 한 잔 주세요." });
  Store.save(storage, { conversations: [conversation], activeId: conversation.id });

  conversation.partner = "sky";
  Store.save(storage, { conversations: [conversation], activeId: conversation.id });
  const restored = Store.load(storage).conversations[0];

  assert.equal(restored.partner, "sky");
  assert.deepEqual(restored.settings, {
    language: "Korean",
    replyLanguage: "English",
    activity: "partner-practice",
    level: "Advanced",
    scenario: "At a café",
  });
  assert.deepEqual(restored.messages, [
    { role: "user", text: "커피 한 잔 주세요." },
  ]);
});

test("saves the activity and reply language separately from the practice language", () => {
  const storage = createMemoryStorage();
  const conversation = Store.createConversation(
    {
      language: "Japanese",
      replyLanguage: "Korean",
      activity: "language-quiz",
      level: "Beginner",
      scenario: "Free conversation",
    },
    "chat-reply-language",
  );
  Store.save(storage, { conversations: [conversation], activeId: conversation.id });
  const restored = Store.load(storage).conversations[0];

  assert.equal(restored.settings.language, "Japanese");
  assert.equal(restored.settings.replyLanguage, "Korean");
  assert.equal(restored.settings.activity, "language-quiz");
});

test("keeps romanized Japanese replies, hidden speech text, and vocabulary across reloads", () => {
  const storage = createMemoryStorage();
  const conversation = Store.createConversation(
    {
      language: "Japanese",
      replyLanguage: "English",
      level: "Beginner",
      scenario: "Meeting someone new",
    },
    "chat-romanized",
  );
  conversation.messages.push({
    role: "model",
    text: "Ohayou gozaimasu.",
    speechText: "おはようございます。",
    vocabulary: [{
      term: "ohayou",
      meaning: "good morning",
      explanation: "A friendly morning greeting.",
    }],
  });

  Store.save(storage, { conversations: [conversation], activeId: conversation.id });
  const restored = Store.load(storage).conversations[0].messages[0];
  assert.equal(restored.text, "Ohayou gozaimasu.");
  assert.equal(restored.speechText, "おはようございます。");
  assert.deepEqual(restored.vocabulary, conversation.messages[0].vocabulary);
});

test("uses the default partner when saved partner data is missing or invalid", () => {
  const storage = createMemoryStorage({
    [Store.HISTORY_KEY]: JSON.stringify({
      version: 1,
      activeId: "older-chat",
      conversations: [
        { id: "older-chat", settings: { language: "English" }, messages: [] },
        { id: "newer-chat", partner: 42, settings: { language: "Japanese" }, messages: [] },
      ],
    }),
  });

  const state = Store.load(storage);
  assert.equal(state.conversations.find((item) => item.id === "older-chat").partner, "sunny");
  assert.equal(state.conversations.find((item) => item.id === "newer-chat").partner, "sunny");
});

test("uses the most recent conversation when a saved active ID is no longer present", () => {
  const storage = createMemoryStorage({
    [Store.HISTORY_KEY]: JSON.stringify({
      version: 1,
      activeId: "missing",
      conversations: [
        {
          id: "older",
          createdAt: "2026-11-28T10:00:00.000Z",
          updatedAt: "2026-11-28T10:00:00.000Z",
          settings: { language: "English", level: "Beginner", scenario: "On campus" },
          messages: [],
        },
        {
          id: "newer",
          createdAt: "2026-11-29T10:00:00.000Z",
          updatedAt: "2026-11-30T10:00:00.000Z",
          settings: { language: "French", level: "Advanced", scenario: "At a café" },
          messages: [],
        },
      ],
    }),
  });

  const state = Store.load(storage);
  assert.equal(state.conversations[0].id, "newer");
  assert.equal(state.activeId, "newer");
});
