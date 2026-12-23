import assert from "node:assert/strict";
import {
  buildServiceAccountJwt,
  googleServiceAccountConfigured,
  normalizePrivateKeyPem,
  SHEETS_READONLY_SCOPE,
} from "../src/lib/google-auth.ts";
import { quoteSheetRange } from "../src/lib/sheets.ts";
import {
  adminPathConfigured,
  adminPathMatches,
  authConfigured,
  hashPassword,
  passwordMatches,
  sessionToken,
  tokenMatches,
  usernameMatches,
  SESSION_SECONDS,
} from "../src/lib/indicators.auth.ts";
import {
  decodeCookie,
  encodeCookie,
  getAttempts,
  nextAttempts,
  recordFailure,
  recordSuccess,
} from "../src/lib/indicators.ratelimit.ts";

// Invented credentials, used in this process only.
const saved = { ...process.env };
try {
  delete process.env.ADMIN_PATH;
  assert.equal(adminPathConfigured(), false);
  assert.equal(adminPathMatches("anything"), false);
  process.env.ADMIN_PATH = "short";
  assert.equal(adminPathConfigured(), false);
  process.env.ADMIN_PATH = "bad/path!";
  assert.equal(adminPathConfigured(), false);
  process.env.ADMIN_PATH = "taller-acceso-9x4k";
  assert.equal(adminPathConfigured(), true);
  assert.equal(adminPathMatches("taller-acceso-9x4k"), true);
  assert.equal(adminPathMatches("otro-slug-9x4k"), false);
  assert.equal(adminPathMatches("x".repeat(129)), false);

  delete process.env.ADMIN_PASSWORD_HASH;
  assert.equal(authConfigured(), false);
  assert.equal(tokenMatches("fake"), false);
  const password = "invented-test-password-123";
  const generated = await hashPassword(password);
  assert.match(generated, /^pbkdf2:100000:[a-f0-9]{32}:[a-f0-9]{64}$/);
  process.env.ADMIN_USERNAME = "admin-test";
  process.env.ADMIN_SESSION_SECRET = "test-only-secret".repeat(6);
  // Invalid iteration bounds or legacy/malformed hashes fail closed.
  const fakeSalt = "0".repeat(32);
  const fakeHex = "a".repeat(64);
  for (const bad of [
    `pbkdf2:5000:${fakeSalt}:${fakeHex}`,
    `pbkdf2:200000:${fakeSalt}:${fakeHex}`,
    `scrypt:${fakeSalt}:${"a".repeat(128)}`,
    "not-a-hash",
  ]) {
    process.env.ADMIN_PASSWORD_HASH = bad;
    assert.equal(authConfigured(), false, `must reject invalid hash: ${bad}`);
  }
  process.env.ADMIN_PASSWORD_HASH = generated;
  assert.equal(authConfigured(), true);
  assert.equal(await passwordMatches(password), true);
  assert.equal(await passwordMatches("wrong"), false);
  assert.equal(await passwordMatches("x".repeat(1025)), false);
  assert.equal(usernameMatches("admin-test"), true);
  assert.equal(usernameMatches("  admin-test  "), true);
  assert.equal(usernameMatches("other"), false);
  process.env.ADMIN_USERNAME = "  admin-test  ";
  assert.equal(usernameMatches("admin-test"), true);
  assert.notEqual(await hashPassword(password), process.env.ADMIN_PASSWORD_HASH, "fresh salt per password");
  const now = 1800000000000;
  const token = sessionToken(now);
  assert.equal(tokenMatches(token, now), true);
  assert.equal(tokenMatches(token, now - 30_000), true, "allows minor clock skew across isolates");
  assert.equal(tokenMatches(token, now - 120_000), false, "rejects large clock skew");
  assert.notEqual(token, sessionToken(now), "fresh session nonce");
  assert.equal(tokenMatches(token + "invalid", now), false);
  assert.equal(tokenMatches(token, now + SESSION_SECONDS * 1000), false);
  process.env.ADMIN_PASSWORD_HASH = await hashPassword("changed-password");
  assert.equal(tokenMatches(token, now), false, "password rotation revokes existing sessions");
  const nextToken = sessionToken(now);
  process.env.ADMIN_SESSION_SECRET = "rotated-test-secret".repeat(6);
  assert.equal(tokenMatches(nextToken, now), false);

  // Signed rate-limit cookie & store isolation
  const rlSecret = process.env.ADMIN_SESSION_SECRET!;
  const baseFail = nextAttempts({ fails: 3, until: 0 }, now);
  const signedCookie = encodeCookie(baseFail, rlSecret);
  assert.deepEqual(decodeCookie(signedCookie, rlSecret, now), baseFail);
  assert.deepEqual(decodeCookie("9999:0", rlSecret, now), { fails: 0, until: 0 }, "rejects unsigned cookie");
  assert.deepEqual(decodeCookie(signedCookie + "x", rlSecret, now), { fails: 0, until: 0 }, "rejects tampered cookie");
  assert.deepEqual(decodeCookie(signedCookie, rlSecret, now + 61 * 60_000), { fails: 0, until: 0 }, "expires old cookie");
  const ipKey = "test-ip-1";
  recordSuccess(ipKey);
  recordFailure(ipKey, getAttempts(ipKey, now), now);
  assert.equal(getAttempts(ipKey, now).fails, 1);
  assert.equal(getAttempts(ipKey, now + 61 * 60_000).fails, 0, "expires stale in-memory entry");
  recordSuccess(ipKey);

  // Google Service Account WebCrypto RS256 JWT + range quoting (ephemeral RSA keypair, no real secrets)
  delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  delete process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  assert.equal(googleServiceAccountConfigured(), false);
  assert.equal(normalizePrivateKeyPem('"-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----"'), "-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----");
  assert.equal(quoteSheetRange("RP-05-26"), "'RP-05-26'");
  assert.equal(quoteSheetRange("Abril '26"), "'Abril ''26'");

  const pair = await globalThis.crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const pkcs8 = Buffer.from(await globalThis.crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64");
  const wrapped = pkcs8.match(/.{1,64}/g)!.join("\\n");
  const pemEnv = `"-----BEGIN PRIVATE KEY-----\\n${wrapped}\\n-----END PRIVATE KEY-----"`;
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "test-bot@example.iam.gserviceaccount.com";
  process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY = pemEnv;
  assert.equal(googleServiceAccountConfigured(), true);

  const iat = 1800000000;
  const jwt = await buildServiceAccountJwt({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    privateKeyPem: pemEnv,
    scope: SHEETS_READONLY_SCOPE,
    nowSeconds: iat,
  });
  const parts = jwt.split(".");
  assert.equal(parts.length, 3);
  const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  assert.equal(payload.iss, process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);
  assert.equal(payload.scope, SHEETS_READONLY_SCOPE);
  assert.equal(payload.aud, "https://oauth2.googleapis.com/token");
  assert.equal(payload.iat, iat);
  assert.equal(payload.exp, iat + 3600);
  const sigOk = await globalThis.crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    pair.publicKey,
    Buffer.from(parts[2], "base64url"),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  assert.equal(sigOk, true, "JWT RS256 signature must verify with the public key");
} finally {
  for (const key of [
    "ADMIN_USERNAME",
    "ADMIN_PASSWORD_HASH",
    "ADMIN_SESSION_SECRET",
    "ADMIN_PATH",
    "GOOGLE_SERVICE_ACCOUNT_EMAIL",
    "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY",
  ]) {
    if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key];
  }
}
console.log("verify-auth: ok");
