import rateLimit from "express-rate-limit";

// ? Permit relaxed limits only inside a runner-owned disposable test database.
const acceptanceRateLimitsEnabled = (environment = process.env) =>
  environment.NODE_ENV === "test" &&
  environment.NRIJU_BROWSER_ACCEPTANCE === "1" &&
  /^[a-zA-Z0-9_-]{8,120}$/.test(environment.NRIJU_BROWSER_ACCEPTANCE_RUN_ID || "") &&
  /^nriju_browser_[a-f0-9]{16}$/.test(environment.MONGO_DB_NAME || "");

// * Acceptance-only request ceiling for the isolated multi-role browser suite.
const acceptanceMax = (productionMax, environment = process.env) =>
  acceptanceRateLimitsEnabled(environment) ? 1000 : productionMax;

// * Authentication rate limiter.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: acceptanceMax(10),

  message: {
    success: false,
    code: "AUTH_RATE_LIMIT_EXCEEDED",
    message: "Too many authentication attempts. Please try again later.",
  },

  standardHeaders: true,
  legacyHeaders: false,
});

// * General API rate limiter.
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: acceptanceMax(100),

  message: {
    success: false,
    code: "API_RATE_LIMIT_EXCEEDED",
    message: "Too many requests in a short period. Please wait a moment before trying again.",
  },

  standardHeaders: true,
  legacyHeaders: false,
});

export { acceptanceMax, acceptanceRateLimitsEnabled };
