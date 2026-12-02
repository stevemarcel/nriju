import { recipientName } from "../utils/securityActivity.js";
import { BrevoClient } from "@getbrevo/brevo";
import { ensureBrandedHtml } from "./emailTemplates.js";

// Lazily created - avoids crashing at import time if env is missing.
let _client = null;
const getClient = () => {
  if (_client) return _client;
  _client = new BrevoClient({
    apiKey: process.env.BREVO_API_KEY,
  });
  return _client;
};

// ? Send branded transactional mail, or retain the existing development fallback.
const send = async ({ to, toName, subject, html, text }) => {
  if (!process.env.BREVO_API_KEY) {
    console.log(`[EMAIL-DEV] To: ${to} | Subject: ${subject}`);
    return true;
  }

  try {
    const result = await getClient().transactionalEmails.sendTransacEmail({
      sender: {
        email: process.env.EMAIL_FROM || "orders@nriju.com",
        name: process.env.EMAIL_FROM_NAME || "Nriju Store",
      },
      to: [{ email: to, name: recipientName(toName) }],
      subject,
      htmlContent: ensureBrandedHtml({ subject, html, text }),
      ...(text ? { textContent: text } : {}),
    });
    return result || true;
  } catch (error) {
    const providerMessage =
      error?.body?.message ||
      error?.response?.body?.message ||
      error?.message ||
      "Unknown email provider error";
    console.error("Brevo send failed:", providerMessage);
    throw new Error(providerMessage);
  }
};

// Keep existing imports stable; all email design is defined in one module.
export { send, send as sendEmail };
export {
  emailVerificationEmail,
  passwordResetEmail,
  passwordChangedEmail,
  orderConfirmationEmail,
  orderStatusEmail,
  handoffCodeReissuedEmail,
} from "./emailTemplates.js";
