"use strict";

const fs = require("node:fs");
const http = require("node:http");
const crypto = require("node:crypto");
const path = require("node:path");
const { PARTNERS, SUPPORTED_LANGUAGES } = require("./public/partner-settings");

const APP_DIR = __dirname;
const PUBLIC_DIR = path.join(APP_DIR, "public");
const MODEL = "gemini-3.5-flash-lite";
const MAX_BODY_BYTES = 20 * 1024;
const MAX_SYNC_BODY_BYTES = 600 * 1024;
const MAX_MESSAGE_LENGTH = 1000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT = 12;

const LANGUAGES = new Set(SUPPORTED_LANGUAGES);
const REPLY_LANGUAGES = new Set(["English", "Japanese", "Korean"]);
const PRACTICE_ACTIVITIES = new Set([
  "easy-greetings",
  "partner-practice",
  "language-quiz",
  "self-introductions",
]);

const LEVELS = new Set(["Beginner", "Elementary", "Intermediate", "Advanced"]);
const SCENARIOS = new Set([
  "Meeting someone new",
  "At a café",
  "On campus",
  "Making weekend plans",
  "Travel and directions",
  "Free conversation",
]);
const JAPANESE_SCRIPT = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/u;
const KOREAN_SCRIPT = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/u;
const EAST_ASIAN_NATIVE_SCRIPT = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/u;
const ACTIVITY_GUIDANCE = {
  "easy-greetings":
    "Teach one common greeting or polite first phrase at a time. Include a simple pronunciation guide and an English meaning when useful, then invite one short reply.",
  "partner-practice":
    "Have a natural, supportive conversation at the learner's level. Ask one clear question per turn and offer a brief English translation when a beginner may need it.",
  "language-quiz":
    "Run an interactive quiz in the practice language. Ask exactly one question, wait for the learner's answer, then give the correct answer and brief feedback in the reply language before asking the next question.",
  "self-introductions":
    "Help the learner build a short self-introduction one detail at a time. Ask one simple question per turn, provide a natural practice-language phrase with pronunciation and English meaning, and combine the details into a short introduction when ready.",
};

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};
const SESSION_COOKIE = "lpp_session";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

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
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(data));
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
  const replyLanguage = data.replyLanguage === undefined ? "English" : data.replyLanguage;
  if (!REPLY_LANGUAGES.has(replyLanguage)) return { error: "Choose a supported reply language." };
  const activity = data.activity === undefined ? "partner-practice" : data.activity;
  if (!PRACTICE_ACTIVITIES.has(activity)) return { error: "Choose a supported practice activity." };
  if (!LEVELS.has(data.level)) return { error: "Choose a supported skill level." };
  if (!SCENARIOS.has(data.scenario)) return { error: "Choose a conversation topic." };
  const partner = data.partner === undefined ? "sunny" : data.partner;
  if (!Object.hasOwn(PARTNERS, partner)) return { error: "Choose a supported practice partner." };

  return {
    value: {
      message,
      language: data.language,
      replyLanguage,
      activity,
      level: data.level,
      scenario: data.scenario,
      partner,
      history: normalizeHistory(data.history),
    },
  };
}

function createGeminiPrompt({
  language,
  replyLanguage = "English",
  activity = "partner-practice",
  level,
  scenario,
  partner = "sunny",
  databaseGuidance = "",
}) {
  const persona = PARTNERS[partner]?.persona || PARTNERS.sunny.persona;
  const activityGuidance = typeof databaseGuidance === "string" && databaseGuidance.trim()
    ? databaseGuidance.trim()
    : ACTIVITY_GUIDANCE[activity] || ACTIVITY_GUIDANCE["partner-practice"];
  const romanizedPractice = language === "Japanese" || language === "Korean";
  const romanizationInstructions = romanizedPractice
    ? [
      `ROMANIZED DISPLAY MODE: Every visible field (reply, correction, explanation, and vocabulary) must use Latin letters only. Use romaji for Japanese or Revised Romanization for Korean, consistently.`,
      "Do not put kana, kanji, or Hangul in any visible field. Keep the reply itself to a short, natural practice-language phrase in romanized form.",
      "Return speechText as the same practice-language phrase in its original Japanese or Korean script for device speech synthesis only; it is never shown as text.",
      "Return vocabulary as 1 to 5 objects for meaningful terms from the reply, in reply order. Each object has term (romanized), meaning, and explanation; explain one term at a time in the selected reply language.",
      "Keep meanings and explanations in the selected reply language. If that language is Japanese or Korean, write it in romanization too.",
    ]
    : [
      "For Japanese or Korean words requested during other language practice, preserve the original writing and include a readable pronunciation guide.",
      "For languages other than Japanese or Korean, set speechText to an empty string and vocabulary to an empty array.",
    ];
  const interactionLanguageInstructions = romanizedPractice
    ? [
      "Keep reply to one natural romanized practice-language phrase. Put translations and teaching notes in the separate vocabulary or explanation fields.",
    ]
    : [
      "Do not assume a beginner understands Japanese, Korean, or the other practice language. Avoid replying entirely in the practice language unless the learner asks for immersion.",
    ];
  return [
    "You are a patient, encouraging language conversation partner for a student.",
    `Partner personality: ${persona}`,
    "Reflect this personality in your tone without overriding language accuracy, kindness, or the learner's level.",
    `Practice language (the language being learned): ${language}. Reply and explanation language: ${replyLanguage}. Practice activity: ${activity}. Learner level: ${level}. Conversation topic: ${scenario}.`,
    activityGuidance,
    "Keep the practice language separate from the reply language. Answer questions and explain vocabulary in the selected reply language, using vocabulary and sentence length suited to the learner's level.",
    ...romanizationInstructions,
    ...interactionLanguageInstructions,
    "When correcting an error, give a natural corrected form and a brief explanation in the selected reply language. Do not invent mistakes.",
    "Keep the conversation natural and brief. Ask one simple follow-up question when it fits; do not force one after a direct translation.",
    "Check the learner's latest message for meaningful grammar, word choice, or spelling errors.",
    "If there is an error, give a corrected version and explain the main grammar point briefly in the selected reply language.",
    "If there is no meaningful error, set correction and explanation to empty strings; do not invent a mistake.",
    "Be kind and never shame the learner. Do not claim a phrase is wrong when it is a valid regional or informal form.",
    "Return only a JSON object with string fields reply, correction, explanation, speechText, and a vocabulary array of objects with string fields term, meaning, explanation.",
  ].join(" ");
}

function hasPracticeNativeScript(text, language) {
  if (typeof text !== "string") return false;
  return language === "Japanese"
    ? JAPANESE_SCRIPT.test(text)
    : language === "Korean"
      ? KOREAN_SCRIPT.test(text)
      : false;
}

function hasVisibleNativeScript(text) {
  return typeof text === "string" && EAST_ASIAN_NATIVE_SCRIPT.test(text);
}

function extractAiAnswer(payload, language) {
  const rawText = payload?.candidates?.[0]?.content?.parts
    ?.map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();

  if (!rawText) return null;
  try {
    const parsed = JSON.parse(rawText);
    if (typeof parsed.reply !== "string") return null;
    const answer = {
      reply: parsed.reply.slice(0, 4000),
      correction: typeof parsed.correction === "string" ? parsed.correction.slice(0, 1500) : "",
      explanation:
        typeof parsed.explanation === "string" ? parsed.explanation.slice(0, 2000) : "",
    };
    if (language !== "Japanese" && language !== "Korean") return answer;

    const speechText = typeof parsed.speechText === "string" ? parsed.speechText.trim().slice(0, 2500) : "";
    const vocabulary = Array.isArray(parsed.vocabulary)
      ? parsed.vocabulary.slice(0, 5).flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const term = typeof item.term === "string" ? item.term.trim().slice(0, 100) : "";
        const meaning = typeof item.meaning === "string" ? item.meaning.trim().slice(0, 250) : "";
        const explanation = typeof item.explanation === "string"
          ? item.explanation.trim().slice(0, 400)
          : "";
        return term && meaning && explanation ? [{ term, meaning, explanation }] : [];
      })
      : [];
    const visibleText = [
      answer.reply,
      answer.correction,
      answer.explanation,
      ...vocabulary.flatMap((item) => [item.term, item.meaning, item.explanation]),
    ].join(" ");
    if (
      !hasPracticeNativeScript(speechText, language) ||
      hasVisibleNativeScript(visibleText) ||
      vocabulary.length === 0
    ) return null;
    return { ...answer, speechText, vocabulary };
  } catch {
    return null;
  }
}

async function readJsonBody(request, maxBytes = MAX_BODY_BYTES) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body, "utf8") > maxBytes) {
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

function parseCookies(header = "") {
  return Object.fromEntries(
    header.split(";").flatMap((part) => {
      const separator = part.indexOf("=");
      if (separator < 1) return [];
      return [[part.slice(0, separator).trim(), part.slice(separator + 1).trim()]];
    }),
  );
}

function encryptSession(session, secret) {
  const iv = crypto.randomBytes(12);
  const key = crypto.createHash("sha256").update(secret).digest();
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(session), "utf8"),
    cipher.final(),
  ]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

function decryptSession(value, secret) {
  if (!value || !secret) return null;
  try {
    const [ivPart, tagPart, dataPart] = value.split(".");
    if (!ivPart || !tagPart || !dataPart) return null;
    const key = crypto.createHash("sha256").update(secret).digest();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivPart, "base64url"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataPart, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    const session = JSON.parse(decrypted);
    if (
      typeof session.accessToken !== "string" ||
      typeof session.refreshToken !== "string" ||
      !Number.isFinite(session.expiresAt)
    ) return null;
    return session;
  } catch {
    return null;
  }
}

function validIsoDate(value, fallback) {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? new Date(value).toISOString()
    : fallback;
}

function sanitizeConversation(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const settings = value.settings && typeof value.settings === "object" ? value.settings : {};
  const id = typeof value.id === "string" ? value.id : "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return null;
  const language = typeof settings.language === "string" && settings.language.length <= 40
    ? settings.language
    : "English";
  const replyLanguage = REPLY_LANGUAGES.has(settings.replyLanguage)
    ? settings.replyLanguage
    : "English";
  const activity = PRACTICE_ACTIVITIES.has(settings.activity)
    ? settings.activity
    : "partner-practice";
  const level = LEVELS.has(settings.level) ? settings.level : "Beginner";
  const scenario = SCENARIOS.has(settings.scenario) ? settings.scenario : "Free conversation";
  const partner = Object.hasOwn(PARTNERS, value.partner) ? value.partner : "sunny";
  const now = new Date().toISOString();
  const createdAt = validIsoDate(value.createdAt, now);
  const updatedAt = validIsoDate(value.updatedAt, createdAt);
  const messages = Array.isArray(value.messages)
    ? value.messages
      .slice(-80)
      .flatMap((message) => {
        if (
          !message ||
          !["user", "model"].includes(message.role) ||
          typeof message.text !== "string" ||
          !message.text.trim()
        ) return [];
        return [{
          role: message.role,
          text: message.text.trim().slice(0, MAX_MESSAGE_LENGTH * 4),
          ...(typeof message.correction === "string"
            ? { correction: message.correction.slice(0, 1500) }
            : {}),
          ...(typeof message.explanation === "string"
            ? { explanation: message.explanation.slice(0, 2000) }
            : {}),
          ...(message.role === "model" && typeof message.speechText === "string"
            ? { speechText: message.speechText.slice(0, 2500) }
            : {}),
          ...(message.role === "model" && Array.isArray(message.vocabulary)
            ? {
              vocabulary: message.vocabulary.slice(0, 5).flatMap((item) => {
                if (!item || typeof item !== "object") return [];
                const term = typeof item.term === "string" ? item.term.trim().slice(0, 100) : "";
                const meaning = typeof item.meaning === "string" ? item.meaning.trim().slice(0, 250) : "";
                const explanation = typeof item.explanation === "string"
                  ? item.explanation.trim().slice(0, 400)
                  : "";
                return term && meaning && explanation ? [{ term, meaning, explanation }] : [];
              }),
            }
            : {}),
        }];
      })
    : [];

  return {
    id,
    createdAt,
    updatedAt,
    settings: { language, replyLanguage, activity, level, scenario },
    partner,
    messages,
  };
}

function createServer({
  apiKey = process.env.GEMINI_API_KEY || "",
  fetchImpl = globalThis.fetch,
  supabaseUrl = process.env.SUPABASE_URL || "",
  supabaseApiKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "",
  sessionSecret = process.env.SESSION_SECRET || "",
  supabaseFetchImpl = globalThis.fetch,
  production = process.env.NODE_ENV === "production",
} = {}) {
  const requestCounts = new Map();
  let normalizedSupabaseUrl = "";
  try {
    const parsedSupabaseUrl = new URL(supabaseUrl);
    if (
      parsedSupabaseUrl.protocol === "https:" ||
      (parsedSupabaseUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsedSupabaseUrl.hostname))
    ) {
      normalizedSupabaseUrl = parsedSupabaseUrl.origin;
    }
  } catch {
    // Missing or invalid provider configuration is reported through /api/status.
  }
  const supabaseConfigured = Boolean(
    normalizedSupabaseUrl &&
    !normalizedSupabaseUrl.includes("your-project") &&
    supabaseApiKey &&
    supabaseApiKey !== "replace_with_publishable_key" &&
    typeof supabaseFetchImpl === "function",
  );
  const authConfigured = Boolean(
    supabaseConfigured &&
    sessionSecret.length >= 32 &&
    sessionSecret !== "replace_with_a_long_random_secret",
  );

  function isSecureRequest(request) {
    return production || request.headers["x-forwarded-proto"] === "https" || Boolean(request.socket.encrypted);
  }

  async function callSupabase(pathname, {
    method = "GET",
    body,
    accessToken = "",
    prefer = "",
  } = {}) {
    const headers = {
      apikey: supabaseApiKey,
      Accept: "application/json",
    };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (prefer) headers.Prefer = prefer;
    const response = await supabaseFetchImpl(`${normalizedSupabaseUrl}${pathname}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await response.text().catch(() => "");
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    return { ok: response.ok, status: response.status, data };
  }

  function setSessionCookie(response, request, session) {
    response.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE}=${encryptSession(session, sessionSecret)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE_SECONDS}${isSecureRequest(request) ? "; Secure" : ""}`,
    );
  }

  function expireSessionCookie(response, request) {
    response.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isSecureRequest(request) ? "; Secure" : ""}`,
    );
  }

  async function issueSupabaseSession(response, request, data) {
    if (
      !data ||
      typeof data.access_token !== "string" ||
      typeof data.refresh_token !== "string"
    ) return null;
    const session = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + Math.max(60, Number(data.expires_in) || 3600) * 1000,
    };
    const userResult = await callSupabase("/auth/v1/user", { accessToken: session.accessToken });
    if (!userResult.ok || !userResult.data || typeof userResult.data.id !== "string") return null;
    setSessionCookie(response, request, session);
    return userResult.data;
  }

  async function authenticatedUser(request, response) {
    if (!authConfigured) return { error: "Private account sync is not configured yet.", status: 503 };
    const encrypted = parseCookies(request.headers.cookie)[SESSION_COOKIE];
    let session = decryptSession(encrypted, sessionSecret);
    if (!session) return { error: "Please sign in to continue.", status: 401 };

    if (session.expiresAt <= Date.now() + 60_000) {
      let refreshed;
      try {
        refreshed = await callSupabase("/auth/v1/token?grant_type=refresh_token", {
          method: "POST",
          body: { refresh_token: session.refreshToken },
        });
      } catch {
        refreshed = { ok: false };
      }
      if (!refreshed.ok || !refreshed.data?.access_token || !refreshed.data?.refresh_token) {
        expireSessionCookie(response, request);
        return { error: "Your sign-in expired. Please sign in again.", status: 401 };
      }
      session = {
        accessToken: refreshed.data.access_token,
        refreshToken: refreshed.data.refresh_token,
        expiresAt: Date.now() + Math.max(60, Number(refreshed.data.expires_in) || 3600) * 1000,
      };
      setSessionCookie(response, request, session);
    }

    let userResult;
    try {
      userResult = await callSupabase("/auth/v1/user", { accessToken: session.accessToken });
    } catch {
      return { error: "Could not check your sign-in. Please try again.", status: 502 };
    }
    if (!userResult.ok || !userResult.data || typeof userResult.data.id !== "string") {
      expireSessionCookie(response, request);
      return { error: "Your sign-in is no longer valid. Please sign in again.", status: 401 };
    }
    return { user: userResult.data, accessToken: session.accessToken };
  }

  async function refreshProgress(userId, accessToken) {
    const conversationsResult = await callSupabase(
      `/rest/v1/conversations?select=payload&owner_id=eq.${encodeURIComponent(userId)}`,
      { accessToken },
    );
    if (!conversationsResult.ok || !Array.isArray(conversationsResult.data)) return false;
    const progress = new Map();
    for (const row of conversationsResult.data) {
      const settings = row.payload?.settings || {};
      const language = typeof settings.language === "string" ? settings.language : "English";
      if (!LANGUAGES.has(language)) continue;
      const activity = PRACTICE_ACTIVITIES.has(settings.activity)
        ? settings.activity
        : "partner-practice";
      const key = `${language}:${activity}`;
      const entry = progress.get(key) || {
        user_id: userId,
        language,
        activity,
        sessions_started: 0,
        messages_sent: 0,
        updated_at: new Date().toISOString(),
      };
      entry.sessions_started += 1;
      entry.messages_sent += Array.isArray(row.payload?.messages)
        ? row.payload.messages.filter((message) => message?.role === "user").length
        : 0;
      progress.set(key, entry);
    }
    const rows = [...progress.values()];
    if (!rows.length) return true;
    try {
      const upsert = await callSupabase(
        "/rest/v1/learner_progress?on_conflict=user_id,language,activity",
        {
          method: "POST",
          accessToken,
          prefer: "resolution=merge-duplicates,return=minimal",
          body: rows,
        },
      );
      return upsert.ok;
    } catch {
      return false;
    }
  }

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
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'",
    );
    if (isSecureRequest(request)) {
      response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }

    let requestUrl;
    try {
      requestUrl = new URL(request.url, "http://localhost");
    } catch {
      return sendJson(response, 400, { error: "Invalid request URL." });
    }

    if (requestUrl.pathname === "/api/status" && request.method === "GET") {
      return sendJson(response, 200, {
        aiConfigured: Boolean(apiKey && apiKey !== "replace_with_your_key"),
        databaseConfigured: supabaseConfigured,
        authConfigured,
        model: MODEL,
      });
    }

    if (requestUrl.pathname === "/api/auth/session" && request.method === "GET") {
      if (!authConfigured) {
        return sendJson(response, 200, { configured: false, authenticated: false });
      }
      const session = await authenticatedUser(request, response);
      if (!session.user) {
        return sendJson(response, 200, { configured: true, authenticated: false });
      }
      return sendJson(response, 200, {
        configured: true,
        authenticated: true,
        user: {
          id: session.user.id,
          email: session.user.email || "",
        },
      });
    }

    if (
      requestUrl.pathname === "/api/auth/register" &&
      request.method === "POST"
    ) {
      if (!authConfigured) {
        return sendJson(response, 503, {
          error: "Private accounts need Supabase settings and a long session secret before they can be used.",
        });
      }
      let body;
      try {
        body = await readJsonBody(request);
      } catch (error) {
        return sendJson(response, error.statusCode || 400, { error: error.message });
      }
      const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body?.password === "string" ? body.password : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128) {
        return sendJson(response, 400, {
          error: "Enter a valid email address and a password between 8 and 128 characters.",
        });
      }
      try {
        const result = await callSupabase("/auth/v1/signup", {
          method: "POST",
          body: { email, password },
        });
        if (!result.ok) {
          return sendJson(response, 400, {
            error: "The account could not be created. Check the email and password, then try again.",
          });
        }
        const user = await issueSupabaseSession(response, request, result.data);
        if (user) {
          return sendJson(response, 201, {
            authenticated: true,
            user: { id: user.id, email: user.email || email },
          });
        }
        return sendJson(response, 202, {
          authenticated: false,
          requiresEmailConfirmation: true,
          message: "Check your email to confirm the account, then sign in.",
        });
      } catch {
        return sendJson(response, 502, { error: "Supabase could not be reached. Try again shortly." });
      }
    }

    if (requestUrl.pathname === "/api/auth/login" && request.method === "POST") {
      if (!authConfigured) {
        return sendJson(response, 503, {
          error: "Private accounts need Supabase settings and a long session secret before they can be used.",
        });
      }
      let body;
      try {
        body = await readJsonBody(request);
      } catch (error) {
        return sendJson(response, error.statusCode || 400, { error: error.message });
      }
      const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body?.password === "string" ? body.password : "";
      if (!email || !password || password.length > 128) {
        return sendJson(response, 400, { error: "Enter your email address and password." });
      }
      try {
        const result = await callSupabase("/auth/v1/token?grant_type=password", {
          method: "POST",
          body: { email, password },
        });
        if (!result.ok) {
          return sendJson(response, 401, {
            error: "Sign-in failed. Check your email and password, and confirm your email if required.",
          });
        }
        const user = await issueSupabaseSession(response, request, result.data);
        if (!user) return sendJson(response, 502, { error: "Supabase returned an invalid sign-in session." });
        return sendJson(response, 200, {
          authenticated: true,
          user: { id: user.id, email: user.email || email },
        });
      } catch {
        return sendJson(response, 502, { error: "Supabase could not be reached. Try again shortly." });
      }
    }

    if (requestUrl.pathname === "/api/auth/logout" && request.method === "POST") {
      const encrypted = parseCookies(request.headers.cookie)[SESSION_COOKIE];
      const session = decryptSession(encrypted, sessionSecret);
      if (session && supabaseConfigured) {
        try {
          await callSupabase("/auth/v1/logout", {
            method: "POST",
            accessToken: session.accessToken,
          });
        } catch {
          // The local encrypted session is still cleared even if revocation is offline.
        }
      }
      expireSessionCookie(response, request);
      return sendJson(response, 200, { signedOut: true });
    }

    if (requestUrl.pathname === "/api/content" && request.method === "GET") {
      if (!supabaseConfigured) {
        return sendJson(response, 503, { error: "Shared practice content needs database settings." });
      }
      try {
        const content = await callSupabase(
          "/rest/v1/practice_content?select=id,language,activity,title,description,starter_prompt,guidance&order=language.asc,activity.asc",
        );
        if (!content.ok || !Array.isArray(content.data)) {
          return sendJson(response, 503, {
            error: "Shared practice content is not ready. Run the supplied database setup SQL first.",
          });
        }
        return sendJson(response, 200, { items: content.data });
      } catch {
        return sendJson(response, 502, { error: "Could not load shared practice content. Try again shortly." });
      }
    }

    if (requestUrl.pathname === "/api/conversations" && request.method === "GET") {
      const auth = await authenticatedUser(request, response);
      if (!auth.user) return sendJson(response, auth.status, { error: auth.error });
      try {
        const result = await callSupabase(
          `/rest/v1/conversations?select=id,payload,created_at,updated_at&owner_id=eq.${encodeURIComponent(auth.user.id)}&order=updated_at.desc`,
          { accessToken: auth.accessToken },
        );
        if (!result.ok || !Array.isArray(result.data)) {
          return sendJson(response, 503, { error: "Could not load your saved conversations." });
        }
        return sendJson(response, 200, {
          items: result.data.map((row) => sanitizeConversation(row.payload)).filter(Boolean),
        });
      } catch {
        return sendJson(response, 502, { error: "Could not reach the saved conversation database." });
      }
    }

    if (requestUrl.pathname === "/api/conversations" && request.method === "PUT") {
      const auth = await authenticatedUser(request, response);
      if (!auth.user) return sendJson(response, auth.status, { error: auth.error });
      let body;
      try {
        body = await readJsonBody(request, MAX_SYNC_BODY_BYTES);
      } catch (error) {
        return sendJson(response, error.statusCode || 400, { error: error.message });
      }
      const conversation = sanitizeConversation(body?.conversation);
      if (!conversation) {
        return sendJson(response, 400, { error: "Send one valid conversation to save." });
      }
      try {
        const saved = await callSupabase("/rest/v1/conversations?on_conflict=id", {
          method: "POST",
          accessToken: auth.accessToken,
          prefer: "resolution=merge-duplicates,return=minimal",
          body: [{
            id: conversation.id,
            owner_id: auth.user.id,
            created_at: conversation.createdAt,
            updated_at: conversation.updatedAt,
            payload: conversation,
          }],
        });
        if (!saved.ok) {
          return sendJson(response, 503, { error: "Your conversation could not be saved to the database." });
        }
        if (!await refreshProgress(auth.user.id, auth.accessToken)) {
          return sendJson(response, 503, {
            error: "Your conversation was saved, but the progress summary could not be updated.",
          });
        }
        return sendJson(response, 200, { saved: true });
      } catch {
        return sendJson(response, 502, { error: "Could not reach the saved conversation database." });
      }
    }

    if (requestUrl.pathname === "/api/conversations/import" && request.method === "POST") {
      const auth = await authenticatedUser(request, response);
      if (!auth.user) return sendJson(response, auth.status, { error: auth.error });
      let body;
      try {
        body = await readJsonBody(request, MAX_SYNC_BODY_BYTES);
      } catch (error) {
        return sendJson(response, error.statusCode || 400, { error: error.message });
      }
      if (!Array.isArray(body?.conversations) || body.conversations.length > 50) {
        return sendJson(response, 400, { error: "Choose up to 50 conversations to import at once." });
      }
      const conversations = body.conversations.map(sanitizeConversation);
      if (conversations.some((conversation) => !conversation)) {
        return sendJson(response, 400, { error: "One or more conversations could not be imported." });
      }
      if (!conversations.length) return sendJson(response, 200, { imported: 0 });
      try {
        const saved = await callSupabase("/rest/v1/conversations?on_conflict=id", {
          method: "POST",
          accessToken: auth.accessToken,
          prefer: "resolution=merge-duplicates,return=minimal",
          body: conversations.map((conversation) => ({
            id: conversation.id,
            owner_id: auth.user.id,
            created_at: conversation.createdAt,
            updated_at: conversation.updatedAt,
            payload: conversation,
          })),
        });
        if (!saved.ok) {
          return sendJson(response, 503, { error: "The device conversations could not be imported." });
        }
        if (!await refreshProgress(auth.user.id, auth.accessToken)) {
          return sendJson(response, 503, { error: "The chats were imported, but progress could not be refreshed." });
        }
        return sendJson(response, 200, { imported: conversations.length });
      } catch {
        return sendJson(response, 502, { error: "Could not reach the saved conversation database." });
      }
    }

    if (requestUrl.pathname === "/api/progress" && request.method === "GET") {
      const auth = await authenticatedUser(request, response);
      if (!auth.user) return sendJson(response, auth.status, { error: auth.error });
      try {
        const result = await callSupabase(
          `/rest/v1/learner_progress?select=language,activity,sessions_started,messages_sent,updated_at&user_id=eq.${encodeURIComponent(auth.user.id)}&order=updated_at.desc`,
          { accessToken: auth.accessToken },
        );
        if (!result.ok || !Array.isArray(result.data)) {
          return sendJson(response, 503, { error: "Could not load your practice progress." });
        }
        return sendJson(response, 200, { items: result.data });
      } catch {
        return sendJson(response, 502, { error: "Could not reach the practice progress database." });
      }
    }

    if (requestUrl.pathname === "/api/chat" && request.method === "POST") {
      const clientAbortController = new AbortController();
      const abortIfClientDisconnected = () => {
        if (!response.writableEnded && !clientAbortController.signal.aborted) {
          clientAbortController.abort(new DOMException("The client disconnected.", "AbortError"));
        }
      };
      request.once("aborted", abortIfClientDisconnected);
      response.once("close", abortIfClientDisconnected);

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
      let databaseGuidance = "";
      if (supabaseConfigured) {
        const contentQuery = new URLSearchParams({
          select: "guidance",
          language: `eq.${input.language}`,
          activity: `eq.${input.activity}`,
          limit: "1",
        });
        try {
          const contentResult = await callSupabase(
            `/rest/v1/practice_content?${contentQuery.toString()}`,
          );
          if (!contentResult.ok || !Array.isArray(contentResult.data) || !contentResult.data[0]) {
            return sendJson(response, 503, {
              error: "The selected practice activity is missing from the database. Run the supplied setup SQL, then try again.",
            });
          }
          databaseGuidance = contentResult.data[0].guidance || "";
        } catch {
          return sendJson(response, 502, { error: "Could not load the practice activity from the database." });
        }
      }
      const contents = [
        ...input.history,
        { role: "user", parts: [{ text: input.message }] },
      ];
      const body = {
        systemInstruction: { parts: [{ text: createGeminiPrompt({ ...input, databaseGuidance }) }] },
        contents,
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              reply: { type: "STRING" },
              correction: { type: "STRING" },
              explanation: { type: "STRING" },
              speechText: { type: "STRING" },
              vocabulary: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    term: { type: "STRING" },
                    meaning: { type: "STRING" },
                    explanation: { type: "STRING" },
                  },
                  required: ["term", "meaning", "explanation"],
                },
              },
            },
            required: ["reply", "correction", "explanation", "speechText", "vocabulary"],
          },
          maxOutputTokens: 900,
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
            signal: AbortSignal.any([
              clientAbortController.signal,
              AbortSignal.timeout(45_000),
            ]),
          },
        );

        if (clientAbortController.signal.aborted || response.destroyed || response.writableEnded) return;
        if (!aiResponse.ok) {
          const statusCode = aiResponse.status === 429 ? 429 : 502;
          return sendJson(response, statusCode, {
            error:
              aiResponse.status === 429
                ? "Gemini is busy or the API quota has been reached. Please wait and try again."
                : "Gemini could not answer. Check that your API key is valid and enabled, then try again.",
          });
        }

        const result = extractAiAnswer(await aiResponse.json(), input.language);
        if (!result) {
          return sendJson(response, 502, {
            error: "Gemini returned an unexpected response. Please try again.",
          });
        }
        return sendJson(response, 200, result);
      } catch (error) {
        if (clientAbortController.signal.aborted || response.destroyed || response.writableEnded) return;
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
  createGeminiPrompt,
  createServer,
  extractAiAnswer,
  loadEnvFile,
  normalizeHistory,
  sanitizeConversation,
  validateChatInput,
};
