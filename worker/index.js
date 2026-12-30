/**
 * WordUp progress-sync Worker.
 *
 * Acts as a secure relay between the WordUp front-end and the GitHub Contents
 * API, writing each user's progress JSON to a dedicated, Pages-inert branch
 * (GITHUB_DATA_BRANCH, e.g. "user-data") of this same repo, at
 * data/users/<userId>.json, where <userId> is a client-computed SHA-256 hex
 * digest of the user's email address.
 *
 * Required environment variables / secrets (set in the Cloudflare dashboard
 * under Worker Settings -> Variables, see worker/README.md for details):
 *   GITHUB_TOKEN        - fine-grained GitHub PAT, "Contents: Read and write"
 *                          scoped to this one repo. Secret, never logged.
 *   GITHUB_OWNER        - e.g. "sergeybaklanov"
 *   GITHUB_REPO         - e.g. "word-game"
 *   GITHUB_DATA_BRANCH  - e.g. "user-data". Must be explicitly set; this
 *                          Worker refuses to run against "main" or "master".
 *   ALLOWED_ORIGIN      - e.g. "https://sergeybaklanov.github.io"
 *
 * Required KV binding (set in the Cloudflare dashboard under Worker Settings
 * -> Bindings, see worker/README.md for details - this is a different kind
 * of binding than the plain env vars above):
 *   RATE_LIMIT_KV       - a Workers KV namespace, used to rate-limit /save.
 *                          This Worker refuses to run (fail closed) if it is
 *                          not bound.
 */

const USER_ID_RE = /^[a-f0-9]{64}$/;
const MAX_DATA_JSON_LENGTH = 200_000;
const MAX_DISPLAY_NAME_LENGTH = 60;

// --- Rate limiting (Workers KV, fixed window) -------------------------
const RATE_LIMIT_USER_MAX = 1;
const RATE_LIMIT_USER_WINDOW_SECONDS = 10;
const RATE_LIMIT_IP_MAX = 20;
const RATE_LIMIT_IP_WINDOW_SECONDS = 60;

function corsHeaders(allowedOrigin) {
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

function jsonResponse(body, status, extraHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
    },
  });
}

/** UTF-8 safe base64 encoding (displayName/data may contain Cyrillic text). */
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function hasControlChars(str) {
  // eslint-disable-next-line no-control-regex
  return /[\x00-\x1F\x7F]/.test(str);
}

/**
 * Fixed-window rate limiter backed by Workers KV. Returns
 * { allowed: true } or { allowed: false, retryAfterSeconds } without ever
 * throwing (a KV read/write failure is treated like any other transient
 * error and logged, but does not crash the request).
 *
 * Stored value shape: { count: number, windowStart: <ms timestamp> }.
 */
async function checkRateLimit(kv, key, max, windowSeconds) {
  const windowMs = windowSeconds * 1000;
  const now = Date.now();

  let current = null;
  try {
    const raw = await kv.get(key);
    if (raw) current = JSON.parse(raw);
  } catch (err) {
    console.error("rate limiter KV get failed:", err);
  }

  let count;
  let windowStart;
  if (!current || typeof current.windowStart !== "number" || now - current.windowStart > windowMs) {
    // Fresh window.
    count = 1;
    windowStart = now;
  } else {
    count = (current.count || 0) + 1;
    windowStart = current.windowStart;
  }

  if (count > max) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((windowStart + windowMs - now) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }

  try {
    // Workers KV enforces a minimum expirationTtl of 60s; the fixed-window
    // boundary itself is enforced via the stored windowStart above, so the
    // KV entry's TTL only needs to outlive the window for cleanup, not equal
    // it exactly.
    await kv.put(key, JSON.stringify({ count, windowStart }), {
      expirationTtl: Math.max(windowSeconds, 60),
    });
  } catch (err) {
    console.error("rate limiter KV put failed:", err);
  }

  return { allowed: true };
}

export default {
  async fetch(request, env) {
    const allowedOrigin = env.ALLOWED_ORIGIN;
    const origin = request.headers.get("Origin");

    // Strict CORS check: if an Origin header is present it must match
    // ALLOWED_ORIGIN exactly. Requests without an Origin header (curl, other
    // non-browser tools) are allowed through.
    if (origin && allowedOrigin && origin !== allowedOrigin) {
      return jsonResponse({ ok: false, error: "origin not allowed" }, 403);
    }

    const cors = corsHeaders(allowedOrigin || "");

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/save") {
      return handleSave(request, env, cors);
    }

    return jsonResponse({ ok: false, error: "not found" }, 404, cors);
  },
};

async function handleSave(request, env, cors) {
  // Fail closed if the data branch isn't explicitly configured, or is
  // accidentally pointed at a Pages-publishing / dev branch.
  const dataBranch = env.GITHUB_DATA_BRANCH;
  if (!dataBranch || dataBranch === "main" || dataBranch === "master") {
    console.error(
      "GITHUB_DATA_BRANCH is missing or unsafe:",
      JSON.stringify(dataBranch)
    );
    return jsonResponse(
      { ok: false, error: "server misconfigured: data branch not set" },
      500,
      cors
    );
  }

  // Fail closed if the KV namespace used for rate limiting isn't bound -
  // never silently allow unlimited requests just because the binding is
  // missing.
  if (!env.RATE_LIMIT_KV) {
    console.error("RATE_LIMIT_KV is not bound");
    return jsonResponse(
      { ok: false, error: "server misconfigured: rate limiter not bound" },
      500,
      cors
    );
  }

  // --- Per-IP rate limit (cheap, checked before body parsing) -------------
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipLimit = await checkRateLimit(
    env.RATE_LIMIT_KV,
    `rl:ip:${ip}`,
    RATE_LIMIT_IP_MAX,
    RATE_LIMIT_IP_WINDOW_SECONDS
  );
  if (!ipLimit.allowed) {
    return jsonResponse(
      { ok: false, error: "too many requests" },
      429,
      { ...cors, "Retry-After": String(ipLimit.retryAfterSeconds) }
    );
  }

  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return jsonResponse(
      { ok: false, error: "Content-Type must be application/json" },
      400,
      cors
    );
  }

  let body;
  try {
    body = await request.json();
  } catch (err) {
    return jsonResponse({ ok: false, error: "invalid JSON body" }, 400, cors);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ ok: false, error: "invalid request body" }, 400, cors);
  }

  const { userId, displayName, data } = body;

  // --- Validate userId ---------------------------------------------------
  if (typeof userId !== "string" || !USER_ID_RE.test(userId)) {
    return jsonResponse(
      { ok: false, error: "userId must be a sha256 hex digest" },
      400,
      cors
    );
  }

  // --- Per-userId rate limit (only after userId shape is validated) -------
  const userLimit = await checkRateLimit(
    env.RATE_LIMIT_KV,
    `rl:user:${userId}`,
    RATE_LIMIT_USER_MAX,
    RATE_LIMIT_USER_WINDOW_SECONDS
  );
  if (!userLimit.allowed) {
    return jsonResponse(
      { ok: false, error: "too many requests" },
      429,
      { ...cors, "Retry-After": String(userLimit.retryAfterSeconds) }
    );
  }

  // --- Validate displayName ------------------------------------------------
  if (typeof displayName !== "string") {
    return jsonResponse(
      { ok: false, error: "displayName must be a string" },
      400,
      cors
    );
  }
  const trimmedDisplayName = displayName.trim();
  if (
    trimmedDisplayName.length < 1 ||
    trimmedDisplayName.length > MAX_DISPLAY_NAME_LENGTH
  ) {
    return jsonResponse(
      { ok: false, error: "displayName must be 1-60 characters" },
      400,
      cors
    );
  }
  if (
    trimmedDisplayName.includes("/") ||
    trimmedDisplayName.includes("\\") ||
    hasControlChars(trimmedDisplayName)
  ) {
    return jsonResponse(
      { ok: false, error: "displayName contains invalid characters" },
      400,
      cors
    );
  }

  // --- Validate data ---------------------------------------------------
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    return jsonResponse(
      { ok: false, error: "data must be a plain JSON object" },
      400,
      cors
    );
  }

  let dataJsonString;
  try {
    dataJsonString = JSON.stringify(data);
  } catch (err) {
    return jsonResponse({ ok: false, error: "data is not serializable" }, 400, cors);
  }

  if (dataJsonString.length > MAX_DATA_JSON_LENGTH) {
    return jsonResponse(
      { ok: false, error: "data exceeds maximum allowed size" },
      400,
      cors
    );
  }

  if (!env.GITHUB_TOKEN || !env.GITHUB_OWNER || !env.GITHUB_REPO) {
    console.error("GitHub Worker env vars are not fully configured");
    return jsonResponse(
      { ok: false, error: "server misconfigured" },
      500,
      cors
    );
  }

  const path = `data/users/${userId}.json`;
  const apiBase = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${path}`;
  const githubHeaders = {
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    "User-Agent": "wordup-sync-worker",
    Accept: "application/vnd.github+json",
  };

  // --- Step 1: look up existing file sha (if any) -------------------------
  let existingSha;
  try {
    const getResp = await fetch(
      `${apiBase}?ref=${encodeURIComponent(dataBranch)}`,
      { method: "GET", headers: githubHeaders }
    );

    if (getResp.status === 404) {
      existingSha = undefined; // file doesn't exist yet, not an error
    } else if (getResp.ok) {
      const existingJson = await getResp.json();
      existingSha = existingJson && existingJson.sha;
    } else {
      const errText = await getResp.text();
      console.error(
        "GitHub GET contents failed:",
        getResp.status,
        errText
      );
      return jsonResponse({ ok: false, error: "sync failed" }, 502, cors);
    }
  } catch (err) {
    console.error("GitHub GET contents threw:", err);
    return jsonResponse({ ok: false, error: "sync failed" }, 502, cors);
  }

  // --- Step 2: build new file content --------------------------------------
  const fileRecord = {
    displayName: trimmedDisplayName,
    data,
    updatedAt: new Date().toISOString(),
  };
  const fileJsonString = JSON.stringify(fileRecord);
  const base64Content = utf8ToBase64(fileJsonString);

  // --- Step 3: PUT (create or update) --------------------------------------
  const putBody = {
    message: `sync: update progress for user ${userId.slice(0, 8)}...`,
    content: base64Content,
    branch: dataBranch,
  };
  if (existingSha) {
    putBody.sha = existingSha;
  }

  try {
    const putResp = await fetch(apiBase, {
      method: "PUT",
      headers: {
        ...githubHeaders,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(putBody),
    });

    if (putResp.ok) {
      return jsonResponse({ ok: true }, 200, cors);
    }

    const errText = await putResp.text();
    console.error("GitHub PUT contents failed:", putResp.status, errText);
    return jsonResponse({ ok: false, error: "sync failed" }, 502, cors);
  } catch (err) {
    console.error("GitHub PUT contents threw:", err);
    return jsonResponse({ ok: false, error: "sync failed" }, 502, cors);
  }
}
