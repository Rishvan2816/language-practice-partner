(() => {
  "use strict";

  async function request(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
      cache: "no-store",
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || "The account service is unavailable. Please try again.");
    }
    return result;
  }

  window.CloudStore = Object.freeze({
    createAccount(email, password) {
      return request("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
    },
    signIn(email, password) {
      return request("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
    },
    signOut() {
      return request("/api/auth/logout", { method: "POST", body: "{}" });
    },
    getSession() {
      return request("/api/auth/session");
    },
    getContent() {
      return request("/api/content");
    },
    getConversations() {
      return request("/api/conversations");
    },
    saveConversation(conversation) {
      return request("/api/conversations", {
        method: "PUT",
        body: JSON.stringify({ conversation }),
      });
    },
    async importConversations(conversations) {
      let batch = [];
      let batchBytes = 2;
      let imported = 0;
      for (const conversation of conversations) {
        const encoded = JSON.stringify(conversation);
        const size = new TextEncoder().encode(encoded).length + 1;
        if (batch.length && (batch.length >= 50 || batchBytes + size > 450_000)) {
          const result = await request("/api/conversations/import", {
            method: "POST",
            body: JSON.stringify({ conversations: batch }),
          });
          imported += Number(result.imported || 0);
          batch = [];
          batchBytes = 2;
        }
        if (size > 450_000) {
          throw new Error("One conversation is too large to import safely.");
        }
        batch.push(conversation);
        batchBytes += size;
      }
      if (batch.length) {
        const result = await request("/api/conversations/import", {
          method: "POST",
          body: JSON.stringify({ conversations: batch }),
        });
        imported += Number(result.imported || 0);
      }
      return { imported };
    },
    getProgress() {
      return request("/api/progress");
    },
  });
})();
