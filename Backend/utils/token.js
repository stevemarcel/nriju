import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";

// ? Sign a 24-hour session token with a unique session identifier.
export const generateToken = (userId, sessionVersion = 0) => {
  return jwt.sign({ userId, sessionVersion }, process.env.JWT_SECRET, {
    expiresIn: "24h",
    jwtid: randomUUID(),
  });
};

// JWT refresh token - longer-lived (future use)
export const generateRefreshToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: "7d",
  });
};

// ? Set the HttpOnly session cookie, using Secure in production.
export const setAuthCookie = (res, token) => {
  res.cookie("jwt", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    // * Keep the cookie lifetime aligned with the 24-hour JWT.
    maxAge: 24 * 60 * 60 * 1000,
  });
};

export const clearAuthCookie = (res) => {
  res.cookie("jwt", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    maxAge: 0,
  });
};
