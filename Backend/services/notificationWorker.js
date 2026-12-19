import EmailOutbox from "../models/EmailOutbox.js";
import { sendEmail } from "./emailService.js";
import { processDueReviewReminders } from "./reviewReminderService.js";

// * Worker polling, claim and retry limits.
const EMAIL_INTERVAL_MS = 30 * 1000;
const REVIEW_INTERVAL_MS = 5 * 60 * 1000;
const CLAIM_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_EMAILS_PER_RUN = 20;
const MAX_ATTEMPTS = 8;

let workersStarted = false;

// ? Atomically claim a due email, including an abandoned worker claim.
const claimNextEmail = async (now = new Date()) => {
  const staleClaim = new Date(now.getTime() - CLAIM_TIMEOUT_MS);
  return EmailOutbox.findOneAndUpdate(
    {
      nextAttemptAt: { $lte: now },
      attempts: { $lt: MAX_ATTEMPTS },
      $or: [
        { status: { $in: ["pending", "failed"] } },
        { status: "processing", claimedAt: { $lte: staleClaim } },
      ],
    },
    {
      $set: { status: "processing", claimedAt: now },
      $inc: { attempts: 1 },
    },
    { returnDocument: "after", sort: { nextAttemptAt: 1 } },
  );
};

// ? Process a bounded batch of outbox messages and record provider results.
const processPendingEmails = async ({ limit = MAX_EMAILS_PER_RUN } = {}) => {
  if (!process.env.BREVO_API_KEY) return 0;
  const staleClaim = new Date(Date.now() - CLAIM_TIMEOUT_MS);
  await EmailOutbox.updateMany(
    {
      attempts: { $gte: MAX_ATTEMPTS },
      $or: [
        { status: { $in: ["pending", "failed"] } },
        { status: "processing", claimedAt: { $lte: staleClaim } },
      ],
    },
    { $set: { status: "permanent_failure", claimedAt: null } },
  );
  let processed = 0;

  while (processed < limit) {
    const email = await claimNextEmail();
    if (!email) break;

    let sendError = null;
    let result;
    try {
      if (!process.env.BREVO_API_KEY) throw new Error("Email delivery is not configured");
      result = await sendEmail({
        to: email.to,
        toName: email.toName,
        subject: email.subject,
        html: email.html,
        text: email.text,
      });
    } catch (error) {
      sendError = error;
    }
    const now = new Date();
    const fields = sendError
      ? {
          status: email.attempts >= MAX_ATTEMPTS ? "permanent_failure" : "failed",
          claimedAt: null,
          lastError: "Email provider delivery attempt failed.",
          nextAttemptAt: new Date(
            now.getTime() + Math.min(60, 2 ** Math.min(email.attempts, 6)) * 60_000,
          ),
        }
      : {
          status: "sent",
          sentAt: now,
          claimedAt: null,
          lastError: "",
          providerMessageId: typeof result?.messageId === "string" ? result.messageId : "",
        };
    // An expired claim must not overwrite a newer worker's result.
    await EmailOutbox.updateOne(
      { _id: email._id, status: "processing", attempts: email.attempts },
      { $set: fields },
    );
    processed += 1;
  }

  return processed;
};

const runWorker = (label, task) => {
  task().catch((error) => console.error(`${label} failed:`, error.message));
};

const startNotificationWorkers = () => {
  if (workersStarted) return;
  workersStarted = true;

  runWorker("Notification email worker", processPendingEmails);
  runWorker("Review reminder worker", processDueReviewReminders);

  const emailTimer = setInterval(
    () => runWorker("Notification email worker", processPendingEmails),
    EMAIL_INTERVAL_MS,
  );
  const reminderTimer = setInterval(
    () => runWorker("Review reminder worker", processDueReviewReminders),
    REVIEW_INTERVAL_MS,
  );

  emailTimer.unref();
  reminderTimer.unref();
};

export { processPendingEmails, startNotificationWorkers };
