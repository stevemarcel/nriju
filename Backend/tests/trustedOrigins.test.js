import test from "node:test";
import assert from "node:assert/strict";
import {
  trustedClientOrigins,
  isTrustedBrowserRequest,
  requireTrustedOriginExceptGoogleCallback,
} from "../utils/trustedOrigins.js";
const env = {
  CLIENT_URL: "https://example.devtunnels.ms/",
  TRUSTED_CLIENT_ORIGINS: " http://localhost:5173, https://example.devtunnels.ms ",
};
const origins = trustedClientOrigins(env);
test("normalizes canonical URL and allows exact additional origins", () => {
  assert.deepEqual([...origins], ["https://example.devtunnels.ms", "http://localhost:5173"]);
  for (const origin of origins)
    assert.equal(isTrustedBrowserRequest({ origin, fetchSite: "same-origin" }, origins), true);
});
test("rejects foreign, null, similar and different-port origins", () => {
  for (const origin of [
    "https://evil.example",
    "https://example.devtunnels.ms.evil.example",
    "http://localhost:5174",
    "null",
    "http://127.0.0.1:5173",
  ])
    assert.equal(isTrustedBrowserRequest({ origin }, origins), false);
});
test("rejects cross-site even if origin is absent or trusted", () => {
  for (const origin of [undefined, ...origins])
    assert.equal(isTrustedBrowserRequest({ origin, fetchSite: "cross-site" }, origins), false);
  assert.equal(isTrustedBrowserRequest({}, origins), true);
});
test("invalid configurations fail closed", () => {
  for (const invalid of [
    "*",
    "https://*.example.com",
    "https://a.example/path",
    "https://user@a.example",
    "https://a.example?q=1",
    "ftp://a.example",
  ]) {
    // URL accepts literal wildcard host; config must explicitly reject it.
    assert.throws(() => trustedClientOrigins({ ...env, TRUSTED_CLIENT_ORIGINS: invalid }));
  }
  assert.throws(() => trustedClientOrigins({ ...env, NODE_ENV: "production" }));
  assert.throws(() => trustedClientOrigins({}));
});
test("OAuth exception is only the GET callback", () => {
  let passed = false;
  requireTrustedOriginExceptGoogleCallback({ method: "GET", path: "/google/callback" }, {}, () => {
    passed = true;
  });
  assert.equal(passed, true);
});
test("middleware returns a useful typed 403 and does not bypass POST callback", async () => {
  const { requireTrustedOrigin } = await import("../utils/trustedOrigins.js");
  const previous = process.env.CLIENT_URL;
  process.env.CLIENT_URL = env.CLIENT_URL;
  try {
    let response;
    const req = {
      method: "POST",
      path: "/google/callback",
      get: (name) => (name === "Origin" ? "https://evil.example" : "cross-site"),
    };
    const res = {
      status(code) {
        assert.equal(code, 403);
        return this;
      },
      json(body) {
        response = body;
        return this;
      },
    };
    const next = () => assert.fail("untrusted request passed");
    requireTrustedOrigin(req, res, next);
    assert.equal(response.code, "UNTRUSTED_CLIENT_ORIGIN");
    requireTrustedOriginExceptGoogleCallback(req, res, next);
    assert.equal(response.success, false);
  } finally {
    if (previous === undefined) delete process.env.CLIENT_URL;
    else process.env.CLIENT_URL = previous;
  }
});
