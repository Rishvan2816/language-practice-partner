"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const ChatScroll = require("../public/chat-scroll");

test("follows new messages only when the learner was already near the bottom", () => {
  assert.equal(ChatScroll.shouldFollow({ scrollHeight: 900, scrollTop: 730, clientHeight: 120 }), true);
  assert.equal(ChatScroll.shouldFollow({ scrollHeight: 900, scrollTop: 700, clientHeight: 120 }), false);
});

test("scrolls to the latest message when explicitly asked", () => {
  const list = { scrollHeight: 840, scrollTop: 0 };
  ChatScroll.scrollToLatest(list);
  assert.equal(list.scrollTop, 840);
});
