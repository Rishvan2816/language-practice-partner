"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  createLiveAudioSession,
  floatToPcm16Base64,
  pcm16Base64ToFloat32,
  updateTranscript,
} = require("../public/live-audio");

test("live audio converts microphone samples to little-endian PCM16", () => {
  const encoded = floatToPcm16Base64(new Float32Array([-1, -0.5, 0, 0.5, 1]), 16000);
  const bytes = Buffer.from(encoded, "base64");
  assert.deepEqual([...bytes], [
    0, 128,
    0, 192,
    0, 0,
    255, 63,
    255, 127,
  ]);
  const decoded = pcm16Base64ToFloat32(encoded);
  assert.equal(decoded.length, 5);
  assert.equal(decoded[0], -1);
  assert.equal(decoded[1], -0.5);
  assert.ok(Math.abs(decoded[3] - 0.5) < 0.0001);
  assert.ok(decoded[4] > 0.99);
});

test("live transcript updates replace cumulative text and append new segments once", () => {
  assert.equal(updateTranscript("", "Kumusta"), "Kumusta");
  assert.equal(updateTranscript("Kumusta", "Kumusta ka"), "Kumusta ka");
  assert.equal(updateTranscript("Kumusta", "ka"), "Kumusta ka");
  assert.equal(updateTranscript("Kumusta ka", "ka"), "Kumusta ka");
});

test("live audio starts microphone streaming only after setup and releases it on stop", async () => {
  const state = {
    socket: null,
    processor: null,
    trackStopped: false,
    contextClosed: false,
    sent: [],
    speaking: [],
    turns: [],
  };

  class FakeWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;

    constructor(url) {
      this.url = url;
      this.readyState = FakeWebSocket.CONNECTING;
      this.sent = state.sent;
      state.socket = this;
    }

    send(message) {
      this.sent.push(JSON.parse(message));
    }

    open() {
      this.readyState = FakeWebSocket.OPEN;
      this.onopen?.();
    }

    receive(message) {
      this.onmessage?.({ data: JSON.stringify(message) });
    }

    close() {
      this.readyState = FakeWebSocket.CLOSED;
      this.onclose?.({ code: 1000 });
    }
  }

  class FakeAudioContext {
    constructor() {
      this.sampleRate = 48000;
      this.currentTime = 0;
      this.destination = {};
    }

    async resume() {}

    async close() {
      state.contextClosed = true;
    }

    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    }

    createScriptProcessor() {
      const node = { connect() {}, disconnect() {}, onaudioprocess: null };
      state.processor = node;
      return node;
    }

    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} };
    }

    createBuffer(_channels, length, sampleRate) {
      const samples = new Float32Array(length);
      return {
        duration: length / sampleRate,
        copyToChannel(source) { samples.set(source); },
      };
    }

    createBufferSource() {
      return { connect() {}, start() {}, stop() {} };
    }
  }

  const session = createLiveAudioSession({
    WebSocketImpl: FakeWebSocket,
    AudioContextImpl: FakeAudioContext,
    getUserMedia: async () => ({
      getTracks: () => [{ stop() { state.trackStopped = true; } }],
    }),
    onSpeaking: (value) => state.speaking.push(value),
    onTurnComplete: (turn) => state.turns.push(turn),
  });

  await session.start({
    token: "short-token",
    model: "models/gemini-3.8-live",
    config: { responseModalities: ["AUDIO"] },
    history: [{ role: "user", text: "Hello" }],
  });
  assert.match(state.socket.url, /access_token=short-token/);
  state.socket.open();
  assert.equal(state.sent[0].setup.model, "models/gemini-3.8-live");
  assert.equal(state.processor, null);

  state.socket.receive({ setupComplete: {} });
  assert.ok(state.sent.some((message) => message.clientContent?.turns?.length === 1));
  assert.ok(state.processor);
  state.processor.onaudioprocess({
    inputBuffer: { getChannelData: () => new Float32Array(4096).fill(0.1) },
  });
  assert.ok(state.sent.some((message) => message.realtimeInput?.audio?.mimeType === "audio/pcm;rate=16000"));

  const replyAudio = floatToPcm16Base64(new Float32Array([0, 0.3, -0.3, 0]), 24000);
  state.socket.receive({
    serverContent: {
      inputTranscription: { text: "hello" },
      outputTranscription: { text: "Hi there" },
      modelTurn: { parts: [{ inlineData: { data: replyAudio, mimeType: "audio/pcm;rate=24000" } }] },
      turnComplete: true,
    },
  });
  assert.deepEqual(state.turns, [{ userText: "hello", partnerText: "Hi there" }]);
  assert.ok(state.speaking.includes(true));

  await session.stop();
  assert.equal(session.isActive(), false);
  assert.equal(state.trackStopped, true);
  assert.equal(state.contextClosed, true);
  assert.ok(state.speaking.includes(false));
});
