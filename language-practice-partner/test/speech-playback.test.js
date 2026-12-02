"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { PARTNERS, SPEECH_LOCALES } = require("../public/partner-settings");
const { createSpeechPlayback } = require("../public/speech-playback");

class FakeUtterance {
  constructor(text) {
    this.text = text;
  }
}

function createFakeSynthesis() {
  return {
    utterances: [],
    cancelCount: 0,
    speak(utterance) {
      this.utterances.push(utterance);
    },
    cancel() {
      this.cancelCount += 1;
    },
  };
}

test("partner previews use each partner preset and the selected device voice", () => {
  const synthesis = createFakeSynthesis();
  const deviceVoice = { name: "Device Japanese", lang: "ja-JP" };
  const playback = createSpeechPlayback({
    synthesis,
    Utterance: FakeUtterance,
    getVoice: () => deviceVoice,
    getPartner: (id) => PARTNERS[id],
    getLocale: () => SPEECH_LOCALES.English,
  });

  for (const [partnerId, partner] of Object.entries(PARTNERS)) {
    assert.equal(
      playback.speak(`Hello from ${partner.label}`, {
        partnerId,
        contentType: `${partner.label}'s voice preview`,
      }),
      true,
    );
    const utterance = synthesis.utterances.at(-1);
    assert.equal(utterance.lang, deviceVoice.lang);
    assert.equal(utterance.voice, deviceVoice);
    assert.equal(utterance.rate, partner.rate);
    assert.equal(utterance.pitch, partner.pitch);
  }
});

test("playback falls back to the selected reply language when a saved device voice is missing", () => {
  const synthesis = createFakeSynthesis();
  const savedVoiceURI = "voice-removed-from-device";
  const availableVoices = [{ voiceURI: "different-device-voice", lang: "en-US" }];
  const playback = createSpeechPlayback({
    synthesis,
    Utterance: FakeUtterance,
    getVoice: () => availableVoices.find((voice) => voice.voiceURI === savedVoiceURI),
    getPartner: () => PARTNERS.moss,
    getLocale: () => SPEECH_LOCALES.Japanese,
  });

  playback.speak("こんにちは", { partnerId: "moss", contentType: "voice preview" });
  assert.equal(synthesis.utterances[0].lang, "ja-JP");
  assert.equal(synthesis.utterances[0].rate, PARTNERS.moss.rate);
  assert.equal(synthesis.utterances[0].pitch, PARTNERS.moss.pitch);
  assert.equal("voice" in synthesis.utterances[0], false);
});

test("sequenced playback uses the practice-language voice before the explanation voice", () => {
  const synthesis = createFakeSynthesis();
  const voices = {
    Japanese: { name: "Device Japanese", lang: "ja-JP" },
    English: { name: "Device English", lang: "en-US" },
  };
  const playback = createSpeechPlayback({
    synthesis,
    Utterance: FakeUtterance,
    getVoice: (language) => voices[language],
    getPartner: () => PARTNERS.sunny,
    getLocale: (language) => SPEECH_LOCALES[language],
  });

  assert.equal(playback.speakSequence([
    { text: "おはようございます。", language: "Japanese" },
    { text: "Ohayou means good morning.", language: "English" },
  ], { partnerId: "sunny", contentType: "reply" }), true);
  assert.equal(synthesis.utterances.length, 1);
  assert.equal(synthesis.utterances[0].lang, "ja-JP");
  assert.equal(synthesis.utterances[0].voice, voices.Japanese);

  synthesis.utterances[0].onend();
  assert.equal(synthesis.utterances.length, 2);
  assert.equal(synthesis.utterances[1].lang, "en-US");
  assert.equal(synthesis.utterances[1].voice, voices.English);
  synthesis.utterances[1].onend();
});

test("replacing or stopping a preview cancels it and ignores stale callbacks", () => {
  const synthesis = createFakeSynthesis();
  const states = [];
  const completed = [];
  const playback = createSpeechPlayback({
    synthesis,
    Utterance: FakeUtterance,
    getVoice: () => undefined,
    getPartner: (id) => PARTNERS[id],
    getLocale: () => SPEECH_LOCALES.English,
    onStateChange: (state) => states.push(state),
    onEnd: (contentType) => completed.push(contentType),
  });

  playback.speak("Sunny sample", { partnerId: "sunny", contentType: "Sunny preview" });
  const firstPreview = synthesis.utterances[0];
  firstPreview.onstart();

  playback.speak("Moss sample", { partnerId: "moss", contentType: "Moss preview" });
  const replacement = synthesis.utterances[1];
  firstPreview.onend();
  assert.equal(synthesis.cancelCount, 2);
  assert.deepEqual(completed, []);
  assert.equal(states.at(-1), true);

  playback.stop();
  replacement.onend();
  assert.equal(synthesis.cancelCount, 3);
  assert.deepEqual(completed, []);
  assert.equal(states.at(-1), false);
});

test("playback errors and synchronous failures always clear the speaking state", () => {
  const synthesis = createFakeSynthesis();
  const states = [];
  const errors = [];
  const playback = createSpeechPlayback({
    synthesis,
    Utterance: FakeUtterance,
    getVoice: () => undefined,
    getPartner: () => PARTNERS.sunny,
    getLocale: () => SPEECH_LOCALES.English,
    onStateChange: (state) => states.push(state),
    onError: (contentType, event) => errors.push([contentType, event.error]),
  });

  playback.speak("Hello there", { contentType: "reply" });
  synthesis.utterances[0].onerror({ error: "interrupted" });
  assert.equal(states.at(-1), false);
  assert.deepEqual(errors, [["reply", "interrupted"]]);

  synthesis.speak = () => {
    throw new Error("playback unavailable");
  };
  assert.equal(playback.speak("Try again", { contentType: "reply" }), false);
  assert.equal(states.at(-1), false);
});

test("word boundaries are reported only for the active utterance while it is speaking", () => {
  const synthesis = createFakeSynthesis();
  const boundaries = [];
  const target = { id: "reply" };
  const playback = createSpeechPlayback({
    synthesis,
    Utterance: FakeUtterance,
    getVoice: () => undefined,
    getPartner: (id) => PARTNERS[id],
    getLocale: () => SPEECH_LOCALES.English,
    onWordBoundary: (contentType, event, boundaryTarget) => {
      boundaries.push({ contentType, charIndex: event.charIndex, target: boundaryTarget });
    },
  });

  playback.speak("Hello there", { partnerId: "sunny", contentType: "reply", boundaryTarget: target });
  const firstReply = synthesis.utterances[0];
  firstReply.onboundary({ name: "word", charIndex: 0 });

  playback.speak("A new reply", { partnerId: "moss", contentType: "reply", boundaryTarget: target });
  const replacement = synthesis.utterances[1];
  firstReply.onboundary({ name: "word", charIndex: 6 });
  replacement.onboundary({ name: "word", charIndex: 2 });
  replacement.onend();
  replacement.onboundary({ name: "word", charIndex: 4 });

  assert.deepEqual(boundaries, [
    { contentType: "reply", charIndex: 0, target },
    { contentType: "reply", charIndex: 2, target },
  ]);
});
