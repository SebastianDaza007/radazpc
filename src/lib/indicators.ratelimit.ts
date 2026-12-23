import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Login throttling with growing waits. In-memory only: on serverless/multi-instance hosting each
 * instance keeps its own counters and they reset on cold start, so this slows down guessing but is
 * not a hard guarantee. A signed backup cookie (`indicators_fails`) carries per-browser counters.
 */
export type Attempts = { fails: number; until: number; lastFail?: number };

const FREE_ATTEMPTS = 3;
const BASE_WAIT_MS = 5_000;
const MAX_WAIT_MS = 15 * 60_000;
const DECAY_MS = 60 * 60_000;
const MAX_STORE_ENTRIES = 500;
const MAX_KEY_LENGTH = 128;
const EMPTY_ATTEMPTS: Attempts = { fails: 0, until: 0 };

const store = new Map<string, Attempts>();

/** Wait after the Nth consecutive failure: free for the first few, then 5s, 10s, 20s… up to 15 min. */
export function waitAfter(fails: number): number {
  if (fails <= FREE_ATTEMPTS) return 0;
  return Math.min(MAX_WAIT_MS, BASE_WAIT_MS * 2 ** (fails - FREE_ATTEMPTS - 1));
}

function isExpired(entry: Attempts, now: number): boolean {
  const ref = Math.max(entry.until, entry.lastFail ?? 0);
  return now - ref > DECAY_MS;
}

export function getAttempts(key: string, now = Date.now()): Attempts {
  const entry = store.get(key);
  if (!entry) return EMPTY_ATTEMPTS;
  if (isExpired(entry, now)) {
    store.delete(key);
    return EMPTY_ATTEMPTS;
  }
  return entry;
}

/** Merges counters from several sources (memory by IP, cookie): the strictest wins. */
export function strictest(...all: Attempts[]): Attempts {
  return all.reduce(
    (a, b) => ({
      fails: Math.max(a.fails, b.fails),
      until: Math.max(a.until, b.until),
      lastFail: Math.max(a.lastFail ?? 0, b.lastFail ?? 0) || undefined,
    }),
    EMPTY_ATTEMPTS,
  );
}

export function secondsLeft(a: Attempts, now: number): number {
  return Math.max(0, Math.ceil((a.until - now) / 1000));
}

export function nextAttempts(base: Attempts, now: number): Attempts {
  const fails = base.fails + 1;
  return { fails, until: now + waitAfter(fails), lastFail: now };
}

export function recordFailure(key: string, base: Attempts, now: number): Attempts {
  if (store.size >= MAX_STORE_ENTRIES && !store.has(key)) {
    for (const [entryKey, entry] of store) {
      if (isExpired(entry, now)) store.delete(entryKey);
    }
    if (store.size >= MAX_STORE_ENTRIES) {
      const oldest = store.keys().next().value;
      if (oldest !== undefined) store.delete(oldest);
    }
  }
  const next = nextAttempts(base, now);
  // Delete-then-set refreshes insertion order so active offenders stay at the LRU tail.
  store.delete(key);
  store.set(key, next);
  return next;
}

export function recordSuccess(key: string): void {
  store.delete(key);
}

function signFails(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(`fails:${payload}`).digest("base64url");
}

export function encodeCookie(a: Attempts, secret: string): string {
  const payload = `${a.fails}:${a.until}:${a.lastFail ?? 0}`;
  return `${payload}.${signFails(payload, secret)}`;
}

export function decodeCookie(value: string | undefined, secret: string | undefined, now = Date.now()): Attempts {
  if (!value || !secret) return EMPTY_ATTEMPTS;
  const dot = value.indexOf(".");
  if (dot <= 0) return EMPTY_ATTEMPTS;
  const payload = value.slice(0, dot);
  const sig = value.slice(dot + 1);
  const m = /^(\d{1,4}):(\d{1,15}):(\d{1,15})$/.exec(payload);
  if (!m) return EMPTY_ATTEMPTS;
  const actual = Buffer.from(sig, "base64url");
  const expected = Buffer.from(signFails(payload, secret), "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return EMPTY_ATTEMPTS;
  const parsed: Attempts = { fails: Number(m[1]), until: Number(m[2]), lastFail: Number(m[3]) || undefined };
  return isExpired(parsed, now) ? EMPTY_ATTEMPTS : parsed;
}

export function clientKey(headers: { get(name: string): string | null }): string {
  // En Cloudflare Workers el cliente no puede falsificar CF-Connecting-IP.
  // X-Forwarded-For se usa solo como respaldo en desarrollo; el último valor es el agregado por el proxy.
  const cloudflareIp = headers.get("cf-connecting-ip")?.trim();
  if (cloudflareIp) return cloudflareIp.slice(0, MAX_KEY_LENGTH);
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, MAX_KEY_LENGTH);
  const forwarded = headers.get("x-forwarded-for")?.split(",").pop()?.trim();
  return (forwarded || "unknown").slice(0, MAX_KEY_LENGTH);
}
