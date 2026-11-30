---
name: Netlify proxy compression
description: Avoid broken bodies when a Netlify function forwards an upstream response fetched by Node.
---

When a Netlify function proxies a response after calling `fetch`, the response body may already be decompressed while its `content-encoding` header still describes the original compressed body. Remove stale `content-encoding` and `content-length` headers before returning the forwarded body.

**Why:** The hosted app's status endpoint looked healthy, but the browser could not parse the proxy response until the obsolete compression metadata was removed.

**How to apply:** For any Netlify function that reads an upstream response and constructs a new `Response`, strip headers that no longer describe the body, especially `content-encoding` and `content-length`.
