const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function parseCookies(request) {
  const cookies = {};
  for (const part of (request.headers.get("Cookie") || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    cookies[part.slice(0, index).trim()] = decodeURIComponent(
      part.slice(index + 1).trim(),
    );
  }
  return cookies;
}

export function cookie(name, value, request, options = {}) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  const maxAge =
    options.maxAge === undefined ? "" : `; Max-Age=${options.maxAge}`;
  return `${name}=${encodeURIComponent(value)}; Path=${options.path || "/oauth"}; HttpOnly; SameSite=Lax${maxAge}${secure}`;
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function base64UrlToBytes(value) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function encryptionKey(secret) {
  if (!secret) throw new Error("OAUTH_SESSION_SECRET is not configured.");
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptJson(value, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey(secret);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(value)),
  );
  return `${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(encrypted))}`;
}

export async function decryptJson(value, secret) {
  const [ivPart, cipherPart] = String(value || "").split(".");
  if (!ivPart || !cipherPart) throw new Error("Invalid encrypted session.");
  const key = await encryptionKey(secret);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64UrlToBytes(ivPart) },
    key,
    base64UrlToBytes(cipherPart),
  );
  return JSON.parse(decoder.decode(decrypted));
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function htmlPage({ title, heading, body, status = 200 }) {
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light; --ink:#0b2028; --teal:#0b675f; --gold:#f3c34f; --line:#d8e3df; --paper:#f7faf9; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color:var(--ink); background:var(--paper); }
    main { width:min(980px, calc(100% - 32px)); margin:48px auto 80px; }
    header { padding:28px; border-bottom:4px solid var(--gold); background:white; }
    h1 { margin:0 0 10px; font-family: Georgia, serif; font-size:clamp(32px, 5vw, 52px); }
    h2 { margin-top:32px; }
    p, li, td, th { line-height:1.7; }
    .muted { color:#56656c; }
    .card { margin-top:24px; padding:24px; background:white; border:1px solid var(--line); }
    .error { border-left:4px solid #b42318; background:#fff4f2; }
    .success { border-left:4px solid var(--teal); background:#f1fbf8; }
    .actions { display:flex; flex-wrap:wrap; gap:12px; margin-top:24px; }
    a.button { display:inline-block; padding:12px 18px; border-radius:6px; background:var(--ink); color:white; font-weight:700; text-decoration:none; }
    a.secondary { background:white; color:var(--ink); border:1px solid var(--line); }
    table { width:100%; border-collapse:collapse; margin-top:16px; background:white; }
    th, td { padding:10px 12px; border-bottom:1px solid var(--line); text-align:left; vertical-align:top; }
    code { overflow-wrap:anywhere; }
  </style>
</head>
<body>
  <main>
    <header>
      <p class="muted">Trusted Buyer Lab · Google Ads</p>
      <h1>${escapeHtml(heading)}</h1>
    </header>
    ${body}
  </main>
</body>
</html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}

export function requireOAuthConfig(env, request) {
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  const sessionSecret = env.OAUTH_SESSION_SECRET;
  if (!clientId || !clientSecret || !sessionSecret) {
    throw new Error(
      "Missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or OAUTH_SESSION_SECRET.",
    );
  }
  const origin = new URL(request.url).origin;
  return {
    clientId,
    clientSecret,
    sessionSecret,
    redirectUri: env.GOOGLE_REDIRECT_URI || `${origin}/oauth/callback`,
    apiVersion: env.GOOGLE_ADS_API_VERSION || "v23",
    developerToken: env.GOOGLE_ADS_DEVELOPER_TOKEN || "",
    loginCustomerId: String(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || "").replaceAll(
      /[^0-9]/g,
      "",
    ),
  };
}
