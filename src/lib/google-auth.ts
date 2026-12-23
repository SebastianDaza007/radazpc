/**
 * Google Service Account OAuth2 (JWT RS256) using native WebCrypto only.
 * Zero external dependencies and fully compatible with Cloudflare Workers.
 */
export const SHEETS_READONLY_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const TOKEN_MARGIN_MS = 60_000;
const encoder = new TextEncoder();

type CachedToken = { token: string; expiresAt: number };
const tokenCache = new Map<string, CachedToken>();

/** Handles escaped "\\n", CRLF, and optional wrapping quotes from .env / hosting secrets. */
export function normalizePrivateKeyPem(raw: string): string {
  let value = raw.trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  return value.replace(/\\n/g, "\n").replace(/\r\n?/g, "\n").trim();
}

export function googleServiceAccountConfigured(): boolean {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() ?? "";
  const pem = normalizePrivateKeyPem(process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY ?? "");
  return email.includes("@") && pem.includes("-----BEGIN PRIVATE KEY-----") && pem.includes("-----END PRIVATE KEY-----");
}

function base64Url(input: string | Uint8Array): string {
  return Buffer.from(input).toString("base64url");
}

function pemToPkcs8Bytes(pem: string): Uint8Array {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  return new Uint8Array(Buffer.from(body, "base64"));
}

export async function buildServiceAccountJwt(params: {
  email: string;
  privateKeyPem: string;
  scope: string;
  nowSeconds?: number;
}): Promise<string> {
  const iat = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const exp = iat + 3600;
  const header = { alg: "RS256", typ: "JWT" };
  const payload = {
    iss: params.email,
    scope: params.scope,
    aud: TOKEN_URL,
    iat,
    exp,
  };
  const signingInput = `${base64Url(JSON.stringify(header))}.${base64Url(JSON.stringify(payload))}`;
  const pkcs8 = pemToPkcs8Bytes(normalizePrivateKeyPem(params.privateKeyPem));
  const key = await globalThis.crypto.subtle.importKey(
    "pkcs8",
    pkcs8 as BufferSource,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await globalThis.crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    encoder.encode(signingInput),
  );
  return `${signingInput}.${base64Url(new Uint8Array(signature))}`;
}

export async function getGoogleAccessToken(scope = SHEETS_READONLY_SCOPE): Promise<string> {
  if (!googleServiceAccountConfigured()) {
    throw new Error("Falta configurar GOOGLE_SERVICE_ACCOUNT_EMAIL o GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.");
  }
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!.trim();
  const privateKeyPem = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY!;
  const cacheKey = `${email}|${scope}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt - Date.now() > TOKEN_MARGIN_MS) {
    return cached.token;
  }

  const assertion = await buildServiceAccountJwt({ email, privateKeyPem, scope });
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(`No se pudo obtener token de Google (${data.error ?? `HTTP ${res.status}`}).`);
  }
  const expiresInMs = (Number.isFinite(data.expires_in) && data.expires_in! > 0 ? data.expires_in! : 3600) * 1000;
  tokenCache.set(cacheKey, { token: data.access_token, expiresAt: Date.now() + expiresInMs });
  return data.access_token;
}
