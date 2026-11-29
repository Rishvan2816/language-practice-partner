"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { PARTNERS, SUPPORTED_LANGUAGES } = require("./public/partner-settings");

const APP_DIR = __dirname;
const PUBLIC_DIR = path.join(APP_DIR, "public");
const MODEL = "gemini-3.5-flash-lite";
const LIVE_MODEL = "gemini-3.8-live";
const MAX_BODY_BYTES = 20 * 1024;
const MAX_MESSAGE_LENGTH = 1000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT = 12;

const LANGUAGES = new Set(SUPPORTED_LANGUAGES);

const LEVELS = new Set(["Beginner", "Elementary", "Intermediate", "Advanced"]);
const SCENARIOS = new Set([
  "Meeting someone new",
  "At a café",
  "On campus",
  "Making weekend plans",
  "Travel and directions",
  "Free conversation",
]);

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

function loadEnvFile(filePath = path.join(APP_DIR, ".env")) {
  if (!fs.existsSync(filePath)) return;

  const contents = fs.readFileSync(filePath, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1].startsWith("#")) continue;

    const [, name] = match;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }

    if (process.env[name] === undefined) process.env[name] = value;
  }
}

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(data));
}

function safeGoogleError(payload, apiKey) {
  const details = payload?.error;
  const rawMessage = typeof details?.message === "string" ? details.message : "";
  let message = rawMessage.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
  if (apiKey) message = message.split(apiKey).join("[redacted]");
  message = message.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[redacted]").slice(0, 240);
  const status = typeof details?.status === "string" ? details.status : "";
  const code = Number.isInteger(details?.code) ? String(details.code) : "";
  const label = [status, code].filter(Boolean).join(" / ");
  return [label, message].filter(Boolean).join(": ");
}

function normalizeHistory(history) {
  if (!Array.isArray(history)) return [];

  return history.slice(-12).flatMap((item) => {
    if (!item || !["user", "model"].includes(item.role) || typeof item.text !== "string") {
      return [];
    }
    const text = item.text.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!text) return [];
    return [{ role: item.role, parts: [{ text }] }];
  });
}

function validateChatInput(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { error: "Please send a valid practice message." };
  }

  const message = typeof data.message === "string" ? data.message.trim() : "";
  if (!message) return { error: "Type a message before sending it." };
  if (message.length > MAX_MESSAGE_LENGTH) {
    return { error: `Keep each message under ${MAX_MESSAGE_LENGTH} characters.` };
  }
  if (!LANGUAGES.has(data.language)) return { error: "Choose a supported language." };
  if (!LEVELS.has(data.level)) return { error: "Choose a supported skill level." };
  if (!SCENARIOS.has(data.scenario)) return { error: "Choose a conversation topic." };
  const partner = data.partner === undefined ? "sunny" : data.partner;
  if (!Object.hasOwn(PARTNERS, partner)) return { error: "Choose a supported practice partner." };

  return {
    value: {
      message,
      language: data.language,
      level: data.level,
      scenario: data.scenario,
      partner,
      history: normalizeHistory(data.history),
    },
  };
}

function validateLiveInput(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { error: "Choose a supported language and practice partner." };
  }
  if (!LANGUAGES.has(data.language)) return { error: "Choose a supported language." };
  if (!LEVELS.has(data.level)) return { error: "Choose a supported skill level." };
  if (!SCENARIOS.has(data.scenario)) return { error: "Choose a conversation topic." };
  const partner = data.partner === undefined ? "sunny" : data.partner;
  if (!Object.hasOwn(PARTNERS, partner)) return { error: "Choose a supported practice partner." };
  return { value: { language: data.language, level: data.level, scenario: data.scenario, partner } };
}

function createLiveSessionConfig({ language, level, scenario, partner = "sunny" }) {
  const selectedPartner = PARTNERS[partner] || PARTNERS.sunny;
  const instruction = [
    "You are a real-time language practice partner for a student. Listen to the learner's actual speech audio, not only a transcript.",
    `Practice language: ${language}. Learner level: ${level}. Conversation topic: ${scenario}.`,
    `Partner personality: ${selectedPartner.persona}`,
    `Speak primarily in ${language}; keep your spoken replies short, warm, and appropriate for the learner's level.`,
    "After each learner turn, continue the conversation and give at most one brief, kind correction about a clearly audible pronunciation or grammar issue.",
    "Only give pronunciation feedback when you can hear a specific sound clearly. Describe one useful adjustment simply; never claim a precise accent score or invent an error.",
    "If there is no clear issue, do not manufacture feedback. Ask one natural follow-up question and let the learner speak again.",
    "When a grammar explanation is useful, explain it briefly in English, then continue in the practice language.",
  ].join(" ");

  return {
    responseModalities: ["AUDIO"],
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    speechConfig: {
      voiceConfig: {
        prebuiltVoiceConfig: { voiceName: selectedPartner.liveVoice },
      },
    },
    systemInstruction: { parts: [{ text: instruction }] },
  };
}

function createGeminiPrompt({ language, level, scenario, partner = "sunny" }) {
  const persona = PARTNERS[partner]?.persona || PARTNERS.sunny.persona;
  return [
    "You are a patient, encouraging language conversation partner for a student.",
    `Partner personality: ${persona}`,
    "Reflect this personality in your tone without overriding language accuracy, kindness, or the learner's level.",
    `Practice language: ${language}. Learner level: ${level}. Conversation topic: ${scenario}.`,
    "Reply primarily in the practice language, using vocabulary and sentence length suited to the learner's level.",
    "Keep the conversation natural and brief. Ask one simple follow-up question in your reply.",
    "Check the learner's latest message for meaningful grammar, word choice, or spelling errors.",
    "If there is an error, give a corrected version and explain the main grammar point briefly in English.",
    "If there is no meaningful error, set correction and explanation to empty strings; do not invent a mistake.",
    "Be kind and never shame the learner. Do not claim a phrase is wrong when it is a valid regional or informal form.",
    "Return only a JSON object with string fields: reply, correction, explanation.",
  ].join(" ");
}

function extractAiAnswer(payload) {
  const rawText = payload?.candidates?.[0]?.content?.parts
    ?.map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();

  if (!rawText) return null;
  try {
    const parsed = JSON.parse(rawText);
    if (typeof parsed.reply !== "string") return null;
    return {
      reply: parsed.reply.slice(0, 4000),
      correction: typeof parsed.correction === "string" ? parsed.correction.slice(0, 1500) : "",
      explanation:
        typeof parsed.explanation === "string" ? parsed.explanation.slice(0, 2000) : "",
    };
  } catch {
    return null;
  }
}

async function readJsonBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
      const error = new Error("The request is too large.");
      error.statusCode = 413;
      throw error;
    }
  }
  try {
    return JSON.parse(body);
  } catch {
    const error = new Error("Please send valid JSON.");
    error.statusCode = 400;
    throw error;
  }
}

function createServer({
  apiKey = process.env.GEMINI_API_KEY || "",
  fetchImpl = globalThis.fetch,
} = {}) {
  const requestCounts = new Map();

  function allowRequest(clientAddress) {
    const now = Date.now();
    const current = requestCounts.get(clientAddress);
    if (!current || now - current.startedAt >= RATE_WINDOW_MS) {
      requestCounts.set(clientAddress, { startedAt: now, count: 1 });
      return true;
    }
    if (current.count >= RATE_LIMIT) return false;
    current.count += 1;
    return true;
  }

  return http.createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    response.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' wss://generativelanguage.googleapis.com; manifest-src 'self'; worker-src 'self'",
    );

    let requestUrl;
    try {
      requestUrl = new URL(request.url, "http://localhost");
    } catch {
      return sendJson(response, 400, { error: "Invalid request URL." });
    }

    if (requestUrl.pathname === "/api/status" && request.method === "GET") {
      return sendJson(response, 200, {
        aiConfigured: Boolean(apiKey && apiKey !== "replace_with_your_key"),
        model: MODEL,
      });
    }

    if (requestUrl.pathname === "/api/live-token" && request.method === "POST") {
      const clientAddress = request.socket.remoteAddress || "unknown";
      if (!allowRequest(clientAddress)) {
        return sendJson(response, 429, {
          error: "Please wait a minute before starting another live session.",
        });
      }
      if (!apiKey || apiKey === "replace_with_your_key") {
        return sendJson(response, 503, {
          error: "Live voice is not set up. Add the API key to the server's private .env file, then restart the app.",
        });
      }
      if (typeof fetchImpl !== "function") {
        return sendJson(response, 500, { error: "This Node.js version does not support fetch. Install Node.js 20 or newer." });
      }

      let rawBody;
      try {
        rawBody = await readJsonBody(request);
      } catch (error) {
        return sendJson(response, error.statusCode || 400, { error: error.message });
      }
      const validated = validateLiveInput(rawBody);
      if (validated.error) return sendJson(response, 400, { error: validated.error });

      const config = createLiveSessionConfig(validated.value);
      const requestBody = {
        uses: 1,
        expireTime: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        bidiGenerateContentSetup: {
          model: `models/${LIVE_MODEL}`,
          ...config,
        },
      };

      try {
        const tokenResponse = await fetchImpl(
          "https://generativelanguage.googleapis.com/v1beta/auth_tokens",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify(requestBody),
            signal: AbortSignal.timeout(15_000),
          },
        );
        if (!tokenResponse.ok) {
          const upstreamError = await tokenResponse.json().catch(() => null);
          const detail = safeGoogleError(upstreamError, apiKey);
          return sendJson(response, tokenResponse.status === 429 ? 429 : 502, {
            error: detail
              ? `Google rejected the Live session request (${detail}). Check the key's project access and usage limits.`
              : tokenResponse.status === 429
                ? "Gemini Live is busy or the usage limit was reached. Try again later."
                : "Gemini Live could not create a session. Check the key's project access and usage limits.",
          });
        }
        const tokenResult = await tokenResponse.json().catch(() => ({}));
        if (typeof tokenResult.name !== "string" || !tokenResult.name) {
          return sendJson(response, 502, { error: "Gemini Live returned an invalid session token." });
        }
        return sendJson(response, 200, {
          token: tokenResult.name,
          model: `models/${LIVE_MODEL}`,
          config,
        });
      } catch (error) {
        const isTimeout = error.name === "TimeoutError" || error.name === "AbortError";
        return sendJson(response, 502, {
          error: isTimeout
            ? "Gemini Live took too long to prepare a session. Try again."
            : "Could not reach Gemini Live. Check your internet connection and try again.",
        });
      }
    }

    if (requestUrl.pathname === "/api/chat" && request.method === "POST") {
      const clientAddress = request.socket.remoteAddress || "unknown";
      if (!allowRequest(clientAddress)) {
        return sendJson(response, 429, {
          error: "Please wait a minute before sending more messages.",
        });
      }
      if (!apiKey || apiKey === "replace_with_your_key") {
        return sendJson(response, 503, {
          error: "Gemini is not set up yet. Add your API key to the private .env file, then restart the app.",
        });
      }
      if (typeof fetchImpl !== "function") {
        return sendJson(response, 500, { error: "This Node.js version does not support fetch. Install Node.js 20 or newer." });
      }

      let rawBody;
      try {
        rawBody = await readJsonBody(request);
      } catch (error) {
        return sendJson(response, error.statusCode || 400, { error: error.message });
      }

      const validated = validateChatInput(rawBody);
      if (validated.error) return sendJson(response, 400, { error: validated.error });
      const input = validated.value;
      const contents = [
        ...input.history,
        { role: "user", parts: [{ text: input.message }] },
      ];
      const body = {
        systemInstruction: { parts: [{ text: createGeminiPrompt(input) }] },
        contents,
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              reply: { type: "STRING" },
              correction: { type: "STRING" },
              explanation: { type: "STRING" },
            },
            required: ["reply", "correction", "explanation"],
          },
          maxOutputTokens: 600,
        },
      };

      try {
        const aiResponse = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1/models/${MODEL}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(45_000),
          },
        );

        if (!aiResponse.ok) {
          const statusCode = aiResponse.status === 429 ? 429 : 502;
          return sendJson(response, statusCode, {
            error:
              aiResponse.status === 429
                ? "Gemini is busy or the API quota has been reached. Please wait and try again."
                : "Gemini could not answer. Check that your API key is valid and enabled, then try again.",
          });
        }

        const result = extractAiAnswer(await aiResponse.json());
        if (!result) {
          return sendJson(response, 502, {
            error: "Gemini returned an unexpected response. Please try again.",
          });
        }
        return sendJson(response, 200, result);
      } catch (error) {
        const isTimeout = error.name === "TimeoutError" || error.name === "AbortError";
        return sendJson(response, 502, {
          error: isTimeout
            ? "Gemini took too long to respond. Please try again."
            : "Could not reach Gemini. Check your internet connection and try again.",
        });
      }
    }

    if (requestUrl.pathname.startsWith("/api/")) {
      return sendJson(response, 404, { error: "API route not found." });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return sendJson(response, 405, { error: "Method not allowed." });
    }

    let pathname;
    try {
      pathname = decodeURIComponent(requestUrl.pathname);
    } catch {
      return sendJson(response, 400, { error: "Invalid file path." });
    }
    if (pathname === "/") pathname = "/index.html";

    const filePath = path.resolve(PUBLIC_DIR, `.${pathname}`);
    if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
      return sendJson(response, 403, { error: "Forbidden." });
    }

    fs.stat(filePath, (statError, stats) => {
      if (statError || !stats.isFile()) {
        response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return response.end("Page not found.");
      }

      const extension = path.extname(filePath).toLowerCase();
      response.writeHead(200, {
        "Cache-Control":
          [".html", ".js", ".css"].includes(extension)
            ? "no-cache"
            : "public, max-age=3600",
        "Content-Length": stats.size,
        "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
      });
      if (request.method === "HEAD") return response.end();
      fs.createReadStream(filePath).pipe(response);
    });
  });
}

if (require.main === module) {
  loadEnvFile();
  const server = createServer();
  const port = Number(process.env.PORT) || 5000;
  server.listen(port, "0.0.0.0", () => {
    console.log(`Language Practice Partner is running on http://localhost:${port}`);
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === "replace_with_your_key") {
      console.log("Gemini is not configured yet. Add GEMINI_API_KEY to .env to enable AI replies.");
    }
  });
}

module.exports = {
  createLiveSessionConfig,
  createGeminiPrompt,
  createServer,
  extractAiAnswer,
  loadEnvFile,
  normalizeHistory,
  validateLiveInput,
  validateChatInput,
};
