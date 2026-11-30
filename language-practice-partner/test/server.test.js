"use strict";

const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const {
  createGeminiPrompt,
  createServer,
  validateChatInput,
} = require("../server");

let server;
let baseUrl;

before(async () => {
  server = createServer({
    apiKey: "",
    supabaseUrl: "",
    supabaseApiKey: "",
    sessionSecret: "",
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test("status reports that Gemini is not configured without exposing a key", async () => {
  const response = await fetch(`${baseUrl}/api/status`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    aiConfigured: false,
    databaseConfigured: false,
    authConfigured: false,
    model: "gemini-3.5-flash-lite",
  });
});

test("chat explains that a private API key is needed", async () => {
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: "Hello!",
      language: "English",
      level: "Beginner",
      scenario: "Meeting someone new",
      history: [],
    }),
  });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /private \.env file/i);
});

test("removed Live API route is no longer exposed", async () => {
  const response = await fetch(`${baseUrl}/api/live-token`, { method: "POST" });
  assert.equal(response.status, 404);
  assert.match((await response.json()).error, /route not found/i);
});

test("chat input accepts practice languages, reply languages, and activities", () => {
  const base = {
    message: "Hello!",
    language: "English",
    level: "Beginner",
    scenario: "Meeting someone new",
    history: [],
  };
  for (const language of ["Tagalog", "English", "Japanese", "Korean"]) {
    assert.equal(validateChatInput({ ...base, language }).value.language, language);
  }
  assert.equal(validateChatInput(base).value.replyLanguage, "English");
  assert.equal(validateChatInput(base).value.activity, "partner-practice");
  for (const replyLanguage of ["English", "Japanese", "Korean"]) {
    assert.equal(validateChatInput({ ...base, replyLanguage }).value.replyLanguage, replyLanguage);
  }
  for (const replyLanguage of ["Taglish", "Tagalog"]) {
    assert.match(validateChatInput({ ...base, replyLanguage }).error, /supported reply language/i);
  }
  assert.match(validateChatInput({ ...base, replyLanguage: "Spanish" }).error, /supported reply language/i);
  for (const activity of ["easy-greetings", "partner-practice", "language-quiz", "self-introductions"]) {
    assert.equal(validateChatInput({ ...base, activity }).value.activity, activity);
  }
  assert.match(validateChatInput({ ...base, activity: "unknown" }).error, /supported practice activity/i);
  assert.match(validateChatInput({ ...base, language: "Spanish" }).error, /supported language/i);
  assert.match(validateChatInput({ ...base, language: "Klingon" }).error, /supported language/i);
  assert.match(validateChatInput({ ...base, message: "x".repeat(1001) }).error, /1000 characters/i);
  assert.match(validateChatInput({ ...base, partner: "unknown" }).error, /supported practice partner/i);
});

test("Japanese and Korean prompts preserve native script and explain in English", () => {
  for (const language of ["Japanese", "Korean"]) {
    const prompt = createGeminiPrompt({
      language,
      level: "Beginner",
      scenario: "Free conversation",
    });
    assert.match(prompt, new RegExp(`Practice language \\(the language being learned\\): ${language}`));
    assert.match(prompt, /Reply and explanation language: English/);
    assert.match(prompt, /original writing/);
    assert.match(prompt, /romaji for Japanese or romanization for Korean/);
    assert.match(prompt, /Avoid replying entirely in the practice language/);
  }
});

test("practice activities each give Gemini a distinct interaction structure", () => {
  const expectations = [
    ["easy-greetings", /one common greeting/],
    ["partner-practice", /natural, supportive conversation/],
    ["language-quiz", /Ask exactly one question, wait for the learner's answer/],
    ["self-introductions", /build a short self-introduction one detail at a time/],
  ];
  for (const language of ["Tagalog", "English", "Japanese", "Korean"]) {
    for (const [activity, expected] of expectations) {
      const prompt = createGeminiPrompt({
        language,
        activity,
        level: "Beginner",
        scenario: "Meeting someone new",
      });
      assert.match(prompt, new RegExp(`Practice language \\(the language being learned\\): ${language}`));
      assert.match(prompt, expected);
    }
  }
});

test("chat proxy sends the key only to Gemini and returns learning feedback", async () => {
  let observedUrl = "";
  let observedKey = "";
  let observedPrompt = "";
  const aiServer = createServer({
    apiKey: "server-test-key",
    fetchImpl: async (url, options) => {
      observedUrl = url;
      observedKey = options.headers["x-goog-api-key"];
      observedPrompt = JSON.parse(options.body).systemInstruction.parts[0].text;
      return new Response(
        JSON.stringify({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  reply: "Hello! How are you?",
                  correction: "I am Ana.",
                  explanation: "Use a complete sentence when introducing yourself.",
                }),
              }],
            },
          }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });
  await new Promise((resolve) => aiServer.listen(0, "127.0.0.1", resolve));
  const aiUrl = `http://127.0.0.1:${aiServer.address().port}`;

  try {
    const response = await fetch(`${aiUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "I am Ana",
        language: "Tagalog",
        replyLanguage: "English",
        activity: "self-introductions",
        level: "Beginner",
        scenario: "Meeting someone new",
        partner: "moss",
        history: [],
      }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      reply: "Hello! How are you?",
      correction: "I am Ana.",
      explanation: "Use a complete sentence when introducing yourself.",
    });
    assert.match(observedUrl, /models\/gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(observedKey, "server-test-key");
    assert.match(observedPrompt, /Practice language \(the language being learned\): Tagalog/);
    assert.match(observedPrompt, /Reply and explanation language: English/);
    assert.match(observedPrompt, /Practice activity: self-introductions/);
    assert.match(observedPrompt, /Moss is thoughtful and unhurried/);
  } finally {
    await new Promise((resolve, reject) => {
      aiServer.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test("static app shell is served with security headers", async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/html/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(await response.text(), /Language Practice Partner/);
});

test("account dashboard, voice controls, and illustrated avatars are served from the app shell", async () => {
  const page = await fetch(baseUrl).then((response) => response.text());
  for (const id of [
    "avatar-select",
    "partner-portrait",
    "preview-partner",
    "voice-select",
    "reply-language",
    "activity",
    "speak-latest",
    "stop-speaking",
    "speech-start",
    "speech-stop",
    "speech-transcript",
    "speech-status",
    "historic-language-warning",
    "account-status",
    "auth-status",
    "account-form",
    "account-email",
    "account-password",
    "account-submit",
    "tab-login",
    "tab-register",
    "dashboard-screen",
    "dashboard-history-list",
    "dashboard-start-practice",
    "nav-dashboard",
    "nav-practice",
    "account-sign-out",
    "import-device-chats",
    "progress-summary",
  ]) {
    assert.match(page, new RegExp(`id="${id}"`));
  }
  assert.match(page, /saves the recognized text, not microphone audio/i);
  assert.match(page, /Stop &amp; send/);
  assert.match(page, /value="English" selected>English \(default\)/);
  assert.match(page, /data-activity="easy-greetings"/);
  assert.match(page, /data-activity="partner-practice"/);
  assert.match(page, /data-activity="language-quiz"/);
  assert.match(page, /data-activity="self-introductions"/);
  assert.match(page, /src="\/app\.js\?v=16"/);
  assert.match(page, /href="\/styles\.css\?v=16"/);
  assert.doesNotMatch(page.match(/<select id="reply-language"[\s\S]*?<\/select>/)?.[0] || "", /Tagalog|Taglish/);
  assert.doesNotMatch(page, /live conversation|live-voice|live-audio/i);
  assert.match(page, /value="Tagalog">Tagalog/);
  assert.doesNotMatch(page, /value="(?:Spanish|French|Italian|German|Filipino)"/);

  const serviceWorker = await fetch(`${baseUrl}/sw.js`).then((response) => response.text());
  assert.match(serviceWorker, /\/app\.js\?v=16/);
  assert.match(serviceWorker, /\/cloud-store\.js/);
  assert.match(serviceWorker, /\/chat-scroll\.js/);
  assert.doesNotMatch(serviceWorker, /live-audio|v=11/);
  assert.match(serviceWorker, /\/speech-playback\.js/);
  const appScript = await fetch(`${baseUrl}/app.js`).then((response) => response.text());
  assert.match(appScript, /createLearningNoteSpeechButton/);
  assert.match(appScript, /speakLatestReply/);
  assert.match(appScript, /finishVoiceCapture/);
  assert.match(appScript, /recognition\.continuous = true/);
  assert.match(appScript, /recognition\.onend = \(\) => \{\s*if \(run !== recognitionRun\) return;\s*finishVoiceCapture\(run\)/s);
  assert.match(appScript, /void sendMessage\(message, \{ speakReply: true \}\)/);
  assert.match(appScript, /if \(speakReply\) \{\s*const replyBubble/s);
  assert.match(appScript, /speakReply = false/);
  assert.doesNotMatch(appScript, /api\/live-token|startLiveConversation|LiveAudio/);
  assert.match(appScript, /stopSpeechPlayback/);
  assert.match(appScript, /activityStarters/);
  assert.match(appScript, /SPEECH_LOCALES/);
  assert.match(appScript, /replyLanguage: replyLanguageSelect\.value/);
  assert.match(appScript, /SPEECH_LOCALES\[getSettings\(\)\.replyLanguage\]/);
  assert.match(appScript, /ChatScroll\.shouldFollow/);
  const scrollScript = await fetch(`${baseUrl}/chat-scroll.js`).then((response) => response.text());
  assert.match(scrollScript, /FOLLOW_THRESHOLD = 72/);
  const speechPlaybackScript = await fetch(`${baseUrl}/speech-playback.js`).then((response) => response.text());
  assert.match(speechPlaybackScript, /createSpeechPlayback/);
  const styles = await fetch(`${baseUrl}/styles.css`).then((response) => response.text());
  assert.match(styles, /\.message-list\s*\{[^}]*min-height:\s*0/s);
  assert.match(styles, /\.conversation\s*\{[^}]*height:\s*min\(/s);
  for (const asset of ["/app.js", "/styles.css", "/sw.js", "/cloud-store.js"]) {
    const response = await fetch(`${baseUrl}${asset}`);
    assert.equal(response.headers.get("cache-control"), "no-cache");
  }
  for (const avatar of ["sunny", "moss", "coco", "sky"]) {
    for (const suffix of ["", "-speaking"]) {
      assert.match(serviceWorker, new RegExp(`/avatars/${avatar}${suffix}\\.svg`));
      const response = await fetch(`${baseUrl}/avatars/${avatar}${suffix}.svg`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type"), /image\/svg\+xml/);
      assert.match(await response.text(), /<svg\b/);
    }
  }
});
