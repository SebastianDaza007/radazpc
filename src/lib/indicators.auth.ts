import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const AUTH_COOKIE = "radaz_admin";
export const SESSION_SECONDS = 8 * 60 * 60;
const CLOCK_SKEW_SECONDS = 60;
const PBKDF2_ITERATIONS = 100_000;
const MIN_PBKDF2_ITERATIONS = 10_000;
const MAX_PBKDF2_ITERATIONS = 100_000;
const HASH_PATTERN = /^pbkdf2:(\d{5,6}):([a-f0-9]{32}):([a-f0-9]{64})$/;
const ADMIN_PATH_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const encoder = new TextEncoder();

function parseHash(raw: string | undefined): { iterations: number; salt: string; hash: string } | null {
  const match = HASH_PATTERN.exec(raw ?? "");
  if (!match) return null;
  const iterations = Number(match[1]);
  if (!Number.isInteger(iterations) || iterations < MIN_PBKDF2_ITERATIONS || iterations > MAX_PBKDF2_ITERATIONS) {
    return null;
  }
  return { iterations, salt: match[2], hash: match[3] };
}

async function derive(password: string, saltHex: string, iterations: number): Promise<Buffer> {
  const key = await globalThis.crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: Buffer.from(saltHex, "hex"), iterations },
    key,
    256,
  );
  return Buffer.from(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  // Colons avoid dotenv's variable expansion of "$" in local and hosting configuration.
  return `pbkdf2:${PBKDF2_ITERATIONS}:${salt}:${(await derive(password, salt, PBKDF2_ITERATIONS)).toString("hex")}`;
}

export function adminPathConfigured(): boolean {
  return ADMIN_PATH_PATTERN.test(process.env.ADMIN_PATH?.trim() ?? "");
}

export function adminPathMatches(candidate: string): boolean {
  if (!adminPathConfigured() || !candidate || candidate.length > 128) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(candidate), digest(process.env.ADMIN_PATH!.trim()));
}

function configuredUsername(): string {
  return process.env.ADMIN_USERNAME?.trim() ?? "";
}

export function authConfigured(): boolean {
  return Boolean(
    configuredUsername() &&
      parseHash(process.env.ADMIN_PASSWORD_HASH) &&
      (process.env.ADMIN_SESSION_SECRET?.length ?? 0) >= 64,
  );
}

export async function passwordMatches(candidate: string): Promise<boolean> {
  if (!authConfigured() || !candidate || Buffer.byteLength(candidate) > 1024) return false;
  const parsed = parseHash(process.env.ADMIN_PASSWORD_HASH);
  if (!parsed) return false;
  return timingSafeEqual(await derive(candidate, parsed.salt, parsed.iterations), Buffer.from(parsed.hash, "hex"));
}

export function usernameMatches(candidate: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return authConfigured() && timingSafeEqual(digest(candidate.trim()), digest(configuredUsername()));
}

function credentialsVersion(): string {
  return createHmac("sha256", process.env.ADMIN_SESSION_SECRET!)
    .update(`${configuredUsername()}:${process.env.ADMIN_PASSWORD_HASH}`)
    .digest("hex");
}

function sign(payload: string): string {
  return createHmac("sha256", process.env.ADMIN_SESSION_SECRET!).update(payload).digest("base64url");
}

export function sessionToken(now = Date.now()): string {
  if (!authConfigured()) throw new Error("Acceso de administradores sin configurar");
  const payload = Buffer.from(JSON.stringify({
    user: configuredUsername(), exp: Math.floor(now / 1000) + SESSION_SECONDS,
    nonce: randomBytes(16).toString("hex"), version: credentialsVersion(),
  })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function tokenMatches(token: string | undefined, now = Date.now()): boolean {
  if (!authConfigured() || !token || token.length > 2048) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const [payload, signature] = parts;
    const actual = Buffer.from(signature, "base64url");
    const expected = Buffer.from(sign(payload), "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
    const session = JSON.parse(Buffer.from(payload, "base64url").toString());
    const seconds = Math.floor(now / 1000);
    return session.user === configuredUsername() && session.version === credentialsVersion() &&
      Number.isInteger(session.exp) && session.exp > seconds && session.exp <= seconds + SESSION_SECONDS + CLOCK_SKEW_SECONDS;
  } catch { return false; }
}
