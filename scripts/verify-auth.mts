import assert from "node:assert/strict";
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
  assert.equal(usernameMatches("other"), false);
  assert.notEqual(await hashPassword(password), process.env.ADMIN_PASSWORD_HASH, "fresh salt per password");
  const now = 1800000000000;
  const token = sessionToken(now);
  assert.equal(tokenMatches(token, now), true);
  assert.notEqual(token, sessionToken(now), "fresh session nonce");
  assert.equal(tokenMatches(token + "invalid", now), false);
  assert.equal(tokenMatches(token, now + SESSION_SECONDS * 1000), false);
  process.env.ADMIN_PASSWORD_HASH = await hashPassword("changed-password");
  assert.equal(tokenMatches(token, now), false, "password rotation revokes existing sessions");
  const nextToken = sessionToken(now);
  process.env.ADMIN_SESSION_SECRET = "rotated-test-secret".repeat(6);
  assert.equal(tokenMatches(nextToken, now), false);
} finally {
  for (const key of ["ADMIN_USERNAME", "ADMIN_PASSWORD_HASH", "ADMIN_SESSION_SECRET", "ADMIN_PATH"]) {
    if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key];
  }
}
console.log("verify-auth: ok");
