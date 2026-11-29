"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");

function loadCloudStore(fetchImpl) {
  const context = {
    window: {},
    fetch: fetchImpl,
    TextEncoder,
  };
  vm.createContext(context);
  vm.runInContext(
    fs.readFileSync(require.resolve("../public/cloud-store.js"), "utf8"),
    context,
  );
  return context.window.CloudStore;
}

test("cloud requests stay same-origin and never send tokens from browser code", async () => {
  const calls = [];
  const cloudStore = loadCloudStore(async (path, options) => {
    calls.push({ path, options });
    return { ok: true, json: async () => ({ authenticated: true }) };
  });
  await cloudStore.signIn("learner@example.test", "test-password");
  assert.equal(calls[0].path, "/api/auth/login");
  assert.equal(calls[0].options.credentials, "same-origin");
  assert.equal(calls[0].options.headers.Accept, "application/json");
  assert.equal("Authorization" in calls[0].options.headers, false);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    email: "learner@example.test",
    password: "test-password",
  });
});

test("device conversation imports are split into bounded same-origin batches", async () => {
  const batches = [];
  const cloudStore = loadCloudStore(async (path, options) => {
    batches.push({ path, body: JSON.parse(options.body) });
    return {
      ok: true,
      json: async () => ({ imported: JSON.parse(options.body).conversations.length }),
    };
  });
  const conversations = Array.from({ length: 55 }, (_, index) => ({
    id: `chat-${index}`,
    messages: [{ role: "user", text: "A".repeat(12000) }],
  }));
  const result = await cloudStore.importConversations(conversations);
  assert.equal(result.imported, 55);
  assert.ok(batches.length > 1);
  assert.ok(batches.every((batch) => batch.path === "/api/conversations/import"));
  assert.ok(batches.every((batch) => batch.body.conversations.length <= 50));
});
