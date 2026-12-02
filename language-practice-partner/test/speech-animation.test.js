"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createSpeechAnimation } = require("../public/speech-animation");

function createImage() {
  const classes = new Set();
  const stage = {
    dataset: {},
    classList: {
      toggle(name, enabled) {
        if (enabled) classes.add(name);
        else classes.delete(name);
      },
      contains(name) {
        return classes.has(name);
      },
    },
  };
  return {
    dataset: {
      idleSrc: "/avatars/sunny.svg",
      speakingSrc: "/avatars/sunny-speaking.svg",
    },
    src: "/avatars/sunny.svg",
    parentElement: stage,
    stage,
  };
}

test("speaking animation alternates the mouth and returns to idle when stopped", () => {
  const image = createImage();
  let tick;
  let cleared = false;
  const animation = createSpeechAnimation({
    getImages: () => [image],
    setIntervalImpl(callback) {
      tick = callback;
      return 7;
    },
    clearIntervalImpl(id) {
      assert.equal(id, 7);
      cleared = true;
    },
  });

  animation.setSpeaking(true);
  assert.equal(image.stage.classList.contains("is-speaking"), true);
  assert.equal(image.src, "/avatars/sunny.svg");
  tick();
  assert.equal(image.src, "/avatars/sunny-speaking.svg");
  tick();
  assert.equal(image.src, "/avatars/sunny.svg");

  animation.stop();
  assert.equal(cleared, true);
  assert.equal(image.stage.classList.contains("is-speaking"), false);
  assert.equal(image.src, "/avatars/sunny.svg");
});

test("reduced motion keeps the character still while speech continues", () => {
  const image = createImage();
  let intervalStarted = false;
  const animation = createSpeechAnimation({
    getImages: () => [image],
    isReducedMotion: () => true,
    setIntervalImpl() {
      intervalStarted = true;
      return 1;
    },
  });

  animation.setSpeaking(true);
  assert.equal(intervalStarted, false);
  assert.equal(image.stage.classList.contains("is-speaking"), false);
  assert.equal(image.src, "/avatars/sunny.svg");
});

test("tutor state transitions mark listening and thinking, then clear to idle", () => {
  const image = createImage();
  const animation = createSpeechAnimation({ getImages: () => [image] });

  animation.setState("listening");
  assert.equal(image.stage.dataset.tutorState, "listening");
  assert.equal(image.stage.classList.contains("is-listening"), true);

  animation.setState("thinking");
  assert.equal(image.stage.dataset.tutorState, "thinking");
  assert.equal(image.stage.classList.contains("is-listening"), false);
  assert.equal(image.stage.classList.contains("is-thinking"), true);

  animation.setState("idle");
  assert.equal(image.stage.dataset.tutorState, "idle");
  assert.equal(image.stage.classList.contains("is-thinking"), false);
});
