"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");

test("Netlify proxy forwards same-origin API requests to the configured HTTPS backend", async () => {
  const { default: handler } = await import("../netlify/functions/api-proxy.mjs");
  const originalFetch = global.fetch;
  const originalBackend = process.env.RENDER_API_URL;
  let observedUrl = "";
  let observedCookie = "";
  let observedSignal = null;
  process.env.RENDER_API_URL = "https://practice-api.example";
  global.fetch = async (url, options) => {
    observedUrl = String(url);
    observedCookie = options.headers.get("cookie");
    observedSignal = options.signal;
    return new Response(JSON.stringify({ aiConfigured: true }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Encoding": "br",
        "Content-Length": "999",
      },
    });
  };

  try {
    const controller = new AbortController();
    const request = new Request(
      "https://practice-site.netlify.app/api/status?detail=1",
      {
        headers: { Cookie: "lpp_session=opaque", Accept: "application/json" },
        signal: controller.signal,
      },
    );
    const response = await handler(request);
    assert.equal(response.status, 200);
    assert.equal(observedUrl, "https://practice-api.example/api/status?detail=1");
    assert.equal(observedCookie, "lpp_session=opaque");
    assert.equal(observedSignal, request.signal);
    assert.equal(response.headers.get("content-encoding"), null);
    assert.equal(response.headers.get("content-length"), null);
    assert.deepEqual(await response.json(), { aiConfigured: true });
  } finally {
    global.fetch = originalFetch;
    if (originalBackend === undefined) delete process.env.RENDER_API_URL;
    else process.env.RENDER_API_URL = originalBackend;
  }
});

test("Netlify API rewrite passes the requested path to the proxy function", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../netlify/functions/api-proxy.mjs"), "utf8");
  assert.match(source, /export const config = \{\s*path:\s*"\/api\/\*"\s*\}/);
});

test("Netlify proxy rejects path traversal and non-HTTPS public backend URLs", async () => {
  const { default: handler } = await import("../netlify/functions/api-proxy.mjs");
  const originalBackend = process.env.RENDER_API_URL;
  process.env.RENDER_API_URL = "http://not-secure.example";
  try {
    const insecure = await handler(new Request(
      "https://practice-site.netlify.app/.netlify/functions/api-proxy/status",
    ));
    assert.equal(insecure.status, 503);

    process.env.RENDER_API_URL = "https://practice-api.example";
    const traversal = await handler(new Request(
      "https://practice-site.netlify.app/.netlify/functions/api-proxy?path=..%2Fprivate",
    ));
    assert.equal(traversal.status, 400);
  } finally {
    if (originalBackend === undefined) delete process.env.RENDER_API_URL;
    else process.env.RENDER_API_URL = originalBackend;
  }
});
