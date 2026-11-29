"use strict";

const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const {
  createLiveSessionConfig,
  createServer,
  validateChatInput,
  validateLiveInput,
} = require("../server");

let server;
let baseUrl;

before(async () => {
  server = createServer({ apiKey: "" });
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

  const liveResponse = await fetch(`${baseUrl}/api/live-token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      language: "English",
      level: "Beginner",
      scenario: "Meeting someone new",
      partner: "sunny",
    }),
  });
  assert.equal(liveResponse.status, 503);
  assert.match((await liveResponse.json()).error, /live voice is not set up/i);
});

test("live voice validation only accepts supported languages and partners", () => {
  const base = {
    language: "Tagalog",
    level: "Beginner",
    scenario: "Meeting someone new",
    partner: "moss",
  };
  assert.equal(validateLiveInput(base).value.language, "Tagalog");
  assert.match(validateLiveInput({ ...base, language: "Spanish" }).error, /supported language/i);
  assert.match(validateLiveInput({ ...base, partner: "unknown" }).error, /supported practice partner/i);

  const config = createLiveSessionConfig(base);
  assert.deepEqual(config.responseModalities, ["AUDIO"]);
  assert.deepEqual(config.inputAudioTranscription, {});
  assert.deepEqual(config.outputAudioTranscription, {});
  assert.equal(config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, "Sulafat");
  assert.match(config.systemInstruction.parts[0].text, /actual speech audio/i);
  assert.match(config.systemInstruction.parts[0].text, /pronunciation or grammar issue/i);
});

test("live token endpoint keeps the API key server-side and restricts its model and voice", async () => {
  let observedUrl = "";
  let observedKey = "";
  let observedRequest = null;
  const liveServer = createServer({
    apiKey: "live-test-secret",
    fetchImpl: async (url, options) => {
      observedUrl = url;
      observedKey = options.headers["x-goog-api-key"];
      observedRequest = JSON.parse(options.body);
      return new Response(JSON.stringify({ name: "auth_tokens/short-lived-test-token" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });
  await new Promise((resolve) => liveServer.listen(0, "127.0.0.1", resolve));
  const liveUrl = `http://127.0.0.1:${liveServer.address().port}`;

  try {
    const response = await fetch(`${liveUrl}/api/live-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        language: "Korean",
        level: "Intermediate",
        scenario: "At a café",
        partner: "coco",
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.token, "auth_tokens/short-lived-test-token");
    assert.equal(result.model, "models/gemini-3.8-live");
    assert.equal(observedUrl, "https://generativelanguage.googleapis.com/v1beta/auth_tokens");
    assert.equal(observedKey, "live-test-secret");
    assert.equal(observedRequest.uses, 1);
    assert.equal(observedRequest.bidiGenerateContentSetup.model, "models/gemini-3.8-live");
    assert.equal(observedRequest.liveConnectConstraints, undefined);
    assert.equal(
      observedRequest.bidiGenerateContentSetup.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,
      "Fenrir",
    );
    assert.equal(observedRequest.bidiGenerateContentSetup.responseModalities[0], "AUDIO");
    assert.equal(result.model, "models/gemini-3.8-live");
    assert.doesNotMatch(JSON.stringify(result), /live-test-secret/);
    assert.equal(result.config.systemInstruction.parts[0].text, observedRequest.bidiGenerateContentSetup.systemInstruction.parts[0].text);
  } finally {
    await new Promise((resolve, reject) => {
      liveServer.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test("live token errors include a safe upstream reason without exposing the API key", async () => {
  const liveServer = createServer({
    apiKey: "live-test-secret",
    fetchImpl: async () => new Response(
      JSON.stringify({
        error: {
          code: 403,
          status: "PERMISSION_DENIED",
          message: "Project live-test-secret does not have permission to use this model.",
        },
      }),
      { status: 403, headers: { "Content-Type": "application/json" } },
    ),
  });
  await new Promise((resolve) => liveServer.listen(0, "127.0.0.1", resolve));
  const liveUrl = `http://127.0.0.1:${liveServer.address().port}`;

  try {
    const response = await fetch(`${liveUrl}/api/live-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        language: "English",
        level: "Beginner",
        scenario: "Meeting someone new",
        partner: "sunny",
      }),
    });
    assert.equal(response.status, 502);
    const result = await response.json();
    assert.match(result.error, /PERMISSION_DENIED/);
    assert.match(result.error, /\[redacted\]/);
    assert.doesNotMatch(result.error, /live-test-secret/);
  } finally {
    await new Promise((resolve, reject) => {
      liveServer.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test("chat input accepts only supported languages and rejects invalid settings", () => {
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
  assert.match(validateChatInput({ ...base, language: "Spanish" }).error, /supported language/i);
  assert.match(validateChatInput({ ...base, language: "Klingon" }).error, /supported language/i);
  assert.match(validateChatInput({ ...base, message: "x".repeat(1001) }).error, /1000 characters/i);
  assert.match(validateChatInput({ ...base, partner: "unknown" }).error, /supported practice partner/i);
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
                  reply: "Kumusta! Taga saan ka?",
                  correction: "Ako si Ana.",
                  explanation: "Use ako si when introducing yourself.",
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
        message: "Ako si Ana",
        language: "Tagalog",
        level: "Beginner",
        scenario: "Meeting someone new",
        partner: "moss",
        history: [],
      }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      reply: "Kumusta! Taga saan ka?",
      correction: "Ako si Ana.",
      explanation: "Use ako si when introducing yourself.",
    });
    assert.match(observedUrl, /models\/gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(observedKey, "server-test-key");
    assert.match(observedPrompt, /Practice language: Tagalog/);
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

test("voice controls and illustrated avatars are served from the local app shell", async () => {
  const page = await fetch(baseUrl).then((response) => response.text());
  for (const id of [
    "avatar-select",
    "partner-portrait",
    "preview-partner",
    "voice-select",
    "speak-latest",
    "stop-speaking",
    "speech-start",
    "speech-stop",
    "speech-transcript",
    "speech-status",
    "live-start",
    "live-stop",
    "live-status",
    "live-transcript",
    "historic-language-warning",
  ]) {
    assert.match(page, new RegExp(`id="${id}"`));
  }
  assert.match(page, /does not save raw microphone audio/i);
  assert.match(page, /src="\/app\.js\?v=11"/);
  assert.match(page, /href="\/styles\.css\?v=11"/);
  assert.match(page, /value="Tagalog">Tagalog/);
  assert.doesNotMatch(page, /value="(?:Spanish|French|Italian|German|Filipino)"/);

  const serviceWorker = await fetch(`${baseUrl}/sw.js`).then((response) => response.text());
  assert.match(serviceWorker, /\/app\.js\?v=11/);
  assert.match(serviceWorker, /\/live-audio\.js/);
  assert.match(page, /streams microphone audio to Google while active/i);
  assert.match(serviceWorker, /\/speech-playback\.js/);
  const appScript = await fetch(`${baseUrl}/app.js`).then((response) => response.text());
  assert.match(appScript, /createLearningNoteSpeechButton/);
  assert.match(appScript, /speakLatestReply/);
  assert.match(appScript, /stopSpeechPlayback/);
  assert.match(appScript, /Kumusta! Ano ang pangalan mo\?/);
  assert.match(appScript, /SPEECH_LOCALES/);
  const speechPlaybackScript = await fetch(`${baseUrl}/speech-playback.js`).then((response) => response.text());
  assert.match(speechPlaybackScript, /createSpeechPlayback/);
  for (const asset of ["/app.js", "/styles.css", "/sw.js"]) {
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
