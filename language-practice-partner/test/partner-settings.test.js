"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  PARTNERS,
  REPLY_LANGUAGES,
  SPEECH_LOCALES,
  SUPPORTED_LANGUAGES,
  matchingVoices,
  migrateLegacyVoicePreference,
  normalizeVoicePreferences,
  setVoiceURIForLanguage,
  voiceMatchesLocale,
  voiceURIForLanguage,
} = require("../public/partner-settings");

test("practice and spoken reply languages stay separate", () => {
  assert.deepEqual(SUPPORTED_LANGUAGES, ["Tagalog", "English", "Japanese", "Korean"]);
  assert.deepEqual(REPLY_LANGUAGES, ["English", "Japanese", "Korean"]);
  assert.deepEqual(SPEECH_LOCALES, {
    English: "en-US",
    Japanese: "ja-JP",
    Korean: "ko-KR",
  });
  assert.equal(REPLY_LANGUAGES.includes("Tagalog"), false);
  assert.equal(REPLY_LANGUAGES.includes("Taglish"), false);
});

test("spoken reply voice matching excludes Filipino voices", () => {
  const voices = [
    { name: "English", lang: "en-US" },
    { name: "Japanese", lang: "ja-JP" },
    { name: "Korean", lang: "ko-KR" },
    { name: "Filipino", lang: "fil-PH" },
    { name: "Tagalog", lang: "tl-PH" },
  ];
  assert.equal(voiceMatchesLocale("en-US", "en-US"), true);
  assert.equal(voiceMatchesLocale("fil-PH", "en-US"), false);
  assert.equal(voiceMatchesLocale("tl-PH", "en-US"), false);
  assert.deepEqual(matchingVoices(voices, "en-US"), voices.slice(0, 1));
});

test("every partner has a distinct personality and voice delivery preset", () => {
  assert.deepEqual(Object.keys(PARTNERS), ["sunny", "moss", "coco", "sky"]);
  const partners = Object.values(PARTNERS);
  assert.equal(new Set(partners.map((partner) => partner.persona)).size, partners.length);
  assert.equal(new Set(partners.map((partner) => partner.rate)).size, partners.length);
  assert.equal(new Set(partners.map((partner) => partner.pitch)).size, partners.length);
  for (const partner of partners) {
    assert.ok(partner.persona.length > 20);
    assert.ok(partner.rate > 0 && partner.rate <= 2);
    assert.ok(partner.pitch > 0 && partner.pitch <= 2);
    assert.match(partner.src, /^\/avatars\/.+\.svg$/);
    assert.match(partner.speakingSrc, /^\/avatars\/.+-speaking\.svg$/);
  }
});

test("device voices are saved and restored independently for each language", () => {
  const preferences = normalizeVoicePreferences({
    avatar: "moss",
    voicesByLanguage: { Taglish: "voice-tl", Tagalog: "voice-tl2", English: "voice-en", Japanese: "voice-ja" },
  });

  assert.equal(preferences.avatar, "moss");
  assert.equal(voiceURIForLanguage(preferences, "Taglish"), "");
  assert.equal(voiceURIForLanguage(preferences, "Tagalog"), "");
  assert.equal(voiceURIForLanguage(preferences, "English"), "voice-en");
  assert.equal(voiceURIForLanguage(preferences, "Japanese"), "voice-ja");
  assert.equal(voiceURIForLanguage(preferences, "Korean"), "");

  setVoiceURIForLanguage(preferences, "Korean", "voice-ko");
  assert.equal(voiceURIForLanguage(preferences, "Korean"), "voice-ko");
  setVoiceURIForLanguage(preferences, "Korean", "");
  assert.equal(voiceURIForLanguage(preferences, "Korean"), "");
  assert.equal(voiceURIForLanguage(preferences, "English"), "voice-en");
});

test("unsupported Filipino voice settings are discarded", () => {
  const preferences = normalizeVoicePreferences(null);
  setVoiceURIForLanguage(preferences, "Taglish", "filipino-device-voice");
  setVoiceURIForLanguage(preferences, "Tagalog", "tagalog-device-voice");
  assert.equal(voiceURIForLanguage(preferences, "Taglish"), "");
  assert.equal(voiceURIForLanguage(preferences, "Tagalog"), "");
});

test("legacy device voice preference migrates to the active language", () => {
  const preferences = normalizeVoicePreferences({ voiceURI: "old-voice" });

  migrateLegacyVoicePreference(preferences, "Japanese");

  assert.equal(voiceURIForLanguage(preferences, "Japanese"), "old-voice");
  assert.equal(preferences.legacyVoiceURI, "");
});

test("unavailable language voices remain saved for when the device restores them", () => {
  const preferences = normalizeVoicePreferences({
    voicesByLanguage: { Korean: "temporarily-missing-voice" },
  });

  assert.equal(voiceURIForLanguage(preferences, "Korean"), "temporarily-missing-voice");
});
