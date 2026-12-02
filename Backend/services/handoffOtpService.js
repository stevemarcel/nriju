import crypto from "crypto";

const otpSecret = () => process.env.HANDOFF_OTP_SECRET || process.env.JWT_SECRET;

// ? Derive the code from the order and its current version without storing the code.
const deriveHandoffOtp = (order) => {
  const secret = otpSecret();
  if (!secret || !order.handoffOtpVersion) return null;
  const digest = crypto
    .createHmac("sha256", secret)
    .update(`${order._id}:${order.handoffOtpVersion}`)
    .digest("hex");
  return String(Number.parseInt(digest.slice(0, 12), 16) % 1_000_000).padStart(6, "0");
};

// ? Rotate the handoff version and reset the validity and attempt state.
const issueHandoffOtp = (order, expiryMinutes = 240) => {
  if (!otpSecret()) throw new Error("Handoff code secret is not configured.");
  const previousCode = deriveHandoffOtp(order);
  do {
    order.handoffOtpVersion = crypto.randomBytes(16).toString("hex");
  } while (previousCode && deriveHandoffOtp(order) === previousCode);
  order.handoffOtpGeneratedAt = new Date();
  order.handoffOtpExpiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);
  order.handoffOtpVerifiedAt = null;
  order.handoffOtpAttemptCount = 0;
};

export { deriveHandoffOtp, issueHandoffOtp };
