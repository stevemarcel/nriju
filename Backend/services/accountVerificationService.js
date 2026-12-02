import EmailVerificationToken from "../models/EmailVerificationToken.js";
import { sendEmail, emailVerificationEmail } from "./emailService.js";
import { issueSecret, clientLink } from "../utils/authSecurity.js";

// ? Issue an email verification secret bound to the current account identity.
export const sendVerification = async (user) => {
  const { raw, hash } = issueSecret();
  const record = await EmailVerificationToken.create({
    user: user._id,
    email: user.email,
    sessionVersion: user.sessionVersion ?? 0,
    token: hash,
    expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
  });
  try {
    if (!process.env.BREVO_API_KEY) throw new Error("Email delivery is not configured");
    await sendEmail({
      to: user.email,
      toName: user.name,
      ...emailVerificationEmail(clientLink("/verify-email", raw), user.name),
    });
  } catch {
    await record.deleteOne();
    throw new Error("Could not send verification email. Please try again later.");
  }
};
