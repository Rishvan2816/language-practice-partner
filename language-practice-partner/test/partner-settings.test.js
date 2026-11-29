"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { PARTNERS, SPEECH_LOCALES, SUPPORTED_LANGUAGES } = require("../public/partner-settings");

test("practice languages and browser speech locales match the supported four", () => {
  assert.deepEqual(SUPPORTED_LANGUAGES, ["Tagalog", "English", "Japanese", "Korean"]);
  assert.deepEqual(SPEECH_LOCALES, {
    Tagalog: "fil-PH",
    English: "en-US",
    Japanese: "ja-JP",
    Korean: "ko-KR",
  });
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
