import { createHash } from "node:crypto";
import { generateToken } from "./crypto.js";

export const normalizeEmail = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";
export const validEmail = (value) =>
  value.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
export const validPassword = (value) =>
  typeof value === "string" && value.length >= 15 && Buffer.byteLength(value, "utf8") <= 72;
// Keep bcrypt's byte limit internal; explain failed validation in plain language.
export const passwordErrorMessage = (value) =>
  typeof value !== "string" || value.length < 15
    ? "Choose a password with at least 15 characters."
    : "Your password is too long. Try a slightly shorter password.";
export const validToken = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export const hashToken = (value) => createHash("sha256").update(value).digest("hex");
export const issueSecret = () => {
  const raw = generateToken();
  return { raw, hash: hashToken(raw) };
};
// ! Older accounts with no sessionVersion field are treated as version zero.
export const versionFilter = (version) =>
  version === 0
    ? { $or: [{ sessionVersion: 0 }, { sessionVersion: { $exists: false } }] }
    : { sessionVersion: version };
export const identityFilter = (user, email = user.email, version = user.sessionVersion ?? 0) => ({
  _id: user._id,
  email,
  isActive: true,
  ...versionFilter(version),
});
// ! Keep the secret in the URL fragment rather than the query string.
export const clientLink = (path, token) =>
  `${process.env.CLIENT_URL.replace(/\/$/, "")}${path}#token=${encodeURIComponent(token)}`;
export const fail = (status, message) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};
