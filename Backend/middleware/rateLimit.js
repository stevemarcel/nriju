import rateLimit from "express-rate-limit";

// * Authentication rate limiter.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,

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
  max: 100,

  message: {
    success: false,
    code: "API_RATE_LIMIT_EXCEEDED",
    message: "Too many requests in a short period. Please wait a moment before trying again.",
  },

  standardHeaders: true,
  legacyHeaders: false,
});
