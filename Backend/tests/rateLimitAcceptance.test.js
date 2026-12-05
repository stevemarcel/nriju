import test from "node:test";
import assert from "node:assert/strict";
import { acceptanceMax, acceptanceRateLimitsEnabled } from "../middleware/rateLimit.js";

// * Complete runner-owned acceptance environment used by the positive case.
const isolatedAcceptanceEnvironment = {
  NODE_ENV: "test",
  NRIJU_BROWSER_ACCEPTANCE: "1",
  NRIJU_BROWSER_ACCEPTANCE_RUN_ID: "2026-12-04T10-00-00-000Z-abcd1234",
  MONGO_DB_NAME: "nriju_browser_0123456789abcdef",
};

test("never relaxes production limits when the acceptance flag is accidentally configured", () => {
  const environment = { ...isolatedAcceptanceEnvironment, NODE_ENV: "production" };
  assert.equal(acceptanceRateLimitsEnabled(environment), false);
  assert.equal(acceptanceMax(10, environment), 10);
  assert.equal(acceptanceMax(100, environment), 100);
});

test("requires the disposable test database and runner identifier before relaxing limits", () => {
  assert.equal(
    acceptanceRateLimitsEnabled({
      ...isolatedAcceptanceEnvironment,
      MONGO_DB_NAME: "nriju",
    }),
    false,
  );
  assert.equal(
    acceptanceRateLimitsEnabled({
      ...isolatedAcceptanceEnvironment,
      NRIJU_BROWSER_ACCEPTANCE_RUN_ID: "short",
    }),
    false,
  );
  assert.equal(acceptanceRateLimitsEnabled(isolatedAcceptanceEnvironment), true);
  assert.equal(acceptanceMax(10, isolatedAcceptanceEnvironment), 1000);
});
