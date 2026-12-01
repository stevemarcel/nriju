import { randomBytes, createCipheriv, createDecipheriv, createHash } from "node:crypto";
export const STAFF_ROLES = ["admin", "superAdmin"];
export const keyBytes = (value = process.env.STAFF_AUTHENTICATOR_ENCRYPTION_KEY) => {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/i.test(value))
    throw new Error(
      "STAFF_AUTHENTICATOR_ENCRYPTION_KEY must be 32 random bytes in hexadecimal format",
    );
  return Buffer.from(value, "hex");
};
export const encryptSeed = (seed, user, key = keyBytes()) => {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`nriju:mfa:v1:${user}`));
  const body = Buffer.concat([cipher.update(seed, "utf8"), cipher.final()]);
  return ["v1", iv.toString("hex"), cipher.getAuthTag().toString("hex"), body.toString("hex")].join(
    ":",
  );
};
export const decryptSeed = (value, user, key = keyBytes()) => {
  const [version, iv, tag, body] = String(value).split(":");
  if (
    version !== "v1" ||
    !/^[a-f0-9]{24}$/.test(iv || "") ||
    !/^[a-f0-9]{32}$/.test(tag || "") ||
    !/^[a-f0-9]+$/.test(body || "")
  )
    throw new Error("Invalid encrypted MFA seed");
  const cipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "hex"));
  cipher.setAAD(Buffer.from(`nriju:mfa:v1:${user}`));
  cipher.setAuthTag(Buffer.from(tag, "hex"));
  return Buffer.concat([cipher.update(Buffer.from(body, "hex")), cipher.final()]).toString("utf8");
};
export const base32 = (hex) => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0,
    value = 0,
    out = "";
  for (const byte of Buffer.from(hex, "hex")) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) out += alphabet[(value << (5 - bits)) & 31];
  return out;
};
export const newSeed = () => randomBytes(20).toString("hex");
export const normalizeRecoveryCode = (code) =>
  typeof code === "string" ? code.trim().replaceAll("-", "").toUpperCase() : "";
export const recoveryHash = (code, user) =>
  createHash("sha256")
    .update(`nriju:recovery-code:${user}:${normalizeRecoveryCode(code)}`)
    .digest("hex");
export const newRecoveryCodes = () =>
  Array.from({ length: 10 }, () =>
    randomBytes(16)
      .toString("hex")
      .toUpperCase()
      .match(/.{1,8}/g)
      .join("-"),
  );
export const validRecoveryCode = (code) => /^[A-F0-9]{32}$/.test(normalizeRecoveryCode(code));
export const freshGoogleAuth = (authTime, now = Date.now()) =>
  Number.isInteger(authTime) &&
  authTime * 1000 <= now + 30_000 &&
  authTime * 1000 >= now - 5 * 60_000;
export const matchesBinding = (challenge, context, purpose, resource, now = new Date()) =>
  Boolean(
    challenge &&
    String(challenge.user) === String(context.user._id) &&
    challenge.sid === context.sid &&
    challenge.version === (context.user.sessionVersion ?? 0) &&
    challenge.purpose === purpose &&
    challenge.resource === resource &&
    challenge.expiresAt > now,
  );
