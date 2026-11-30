"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");

const html = fs.readFileSync(require.resolve("../public/index.html"), "utf8");
const app = fs.readFileSync(require.resolve("../public/app.js"), "utf8");

test("account screen exposes accessible login and registration tabs", () => {
  assert.match(html, /<div class="auth-tabs" role="tablist"/);
  assert.match(html, /data-auth-mode="login"/);
  assert.match(html, /data-auth-mode="register"/);
  assert.match(html, /id="account-email"[^>]*type="email"[^>]*required/);
  assert.match(html, /id="account-password"[^>]*type="password"[^>]*minlength="8"/);
  assert.match(app, /if \(authMode === "register"\) createCloudAccount\(event\)/);
});

test("signed-in dashboard provides private history and a route to practice", () => {
  assert.match(html, /id="dashboard-screen"[^>]*hidden/);
  assert.match(html, /id="dashboard-history-list"[^>]*Your private saved conversations/);
  assert.match(html, /Your saved chats and progress belong to your account/);
  assert.match(app, /showAppView\("dashboard"\)/);
  assert.match(app, /const ordered = cloudUser[\s\S]*dashboardHistoryList\.append\(button\)/);
});
