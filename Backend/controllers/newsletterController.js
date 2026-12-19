import asyncHandler from "express-async-handler";
import Subscriber from "../models/Subscriber.js";
import { send } from "../services/emailService.js";
import { renderEmail } from "../services/emailTemplates.js";
import {
  clientLink,
  hashToken,
  issueSecret,
  normalizeEmail,
  validEmail,
  validToken,
} from "../utils/authSecurity.js";

// @DESCRIPTION Subscribe an email to the newsletter
// @ROUTE       POST /api/v1/newsletter
// @ACCESS      Public
const subscribe = asyncHandler(async (req, res) => {
  const trimmed = normalizeEmail(req.body.email);
  if (!validEmail(trimmed)) {
    res.status(400);
    throw new Error("Please enter a valid email address");
  }

  const secret = issueSecret();
  let subscriber;
  try {
    subscriber = await Subscriber.findOneAndUpdate(
      { email: trimmed, unsubscribeTokenHash: { $exists: false } },
      { $set: { unsubscribeTokenHash: secret.hash }, $setOnInsert: { email: trimmed } },
      { upsert: true, returnDocument: "after", runValidators: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    // A concurrent signup or an existing subscriber already has a link.
    if (!(await Subscriber.exists({ email: trimmed }))) throw error;
  }
  if (subscriber) {
    const emailContent = {
      to: trimmed,
      toName: "",
      ...renderEmail({
        subject: "You're subscribed to Nriju!",
        heading: "You're on the list!",
        eyebrow: "Welcome to Nriju",
        paragraphs: [
          "Thanks for subscribing to Nriju. Look out for our latest dishes, seasonal specials and exclusive deals.",
          "You can unsubscribe at any time using the link below.",
        ],
        action: { label: "Unsubscribe", url: clientLink("/newsletter/unsubscribe", secret.raw) },
      }),
    };
    await send(emailContent).catch(async () => {
      // Permit a fresh link on a subsequent signup if the provider rejects this message.
      await Subscriber.updateOne(
        { _id: subscriber._id, unsubscribeTokenHash: secret.hash },
        { $unset: { unsubscribeTokenHash: "" } },
      );
    });
  }
  res.status(subscriber ? 201 : 200).json({
    success: true,
    message: subscriber ? "Subscribed successfully." : "You're already subscribed.",
  });
});

// @DESCRIPTION Unsubscribe using an email-bound secret
// @ROUTE       POST /api/v1/newsletter/unsubscribe
// @ACCESS      Public
const unsubscribe = asyncHandler(async (req, res) => {
  if (!validToken(req.body.token)) {
    res.status(400);
    throw new Error("Open the unsubscribe link from your newsletter email.");
  }
  await Subscriber.deleteOne({ unsubscribeTokenHash: hashToken(req.body.token) });
  res.json({ success: true, message: "Newsletter subscription removed if the link was valid." });
});

// @DESCRIPTION List subscribers with search and pagination (admin)
// @ROUTE       GET /api/v1/newsletter
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const getSubscribers = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const search = req.query.search?.trim();

  const filter = search ? { email: { $regex: search, $options: "i" } } : {};

  const total = await Subscriber.countDocuments(filter);
  const subscribers = await Subscriber.find(filter)
    .sort("-createdAt")
    .skip((page - 1) * limit)
    .limit(limit);

  res.json({
    success: true,
    data: subscribers,
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

// @DESCRIPTION Delete a subscriber (admin)
// @ROUTE       DELETE /api/v1/newsletter/:id
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const deleteSubscriber = asyncHandler(async (req, res) => {
  const subscriber = await Subscriber.findById(req.params.id);

  if (!subscriber) {
    res.status(404);
    throw new Error("Subscriber not found");
  }

  await subscriber.deleteOne();
  res.json({ success: true, message: "Subscriber removed." });
});

// @DESCRIPTION Export all subscribers as a CSV file (admin)
// @ROUTE       GET /api/v1/newsletter/export
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const exportSubscribers = asyncHandler(async (_req, res) => {
  const subscribers = await Subscriber.find().sort("-createdAt").lean();

  const escapeCsv = (value) => `"${String(value).replaceAll('"', '""')}"`;
  const rows = ["Email,Subscribed At"];
  for (const s of subscribers) {
    rows.push(`${escapeCsv(s.email)},${escapeCsv(new Date(s.createdAt).toISOString())}`);
  }

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="nriju-subscribers.csv"');
  res.send(rows.join("\n"));
});

export { subscribe, unsubscribe, getSubscribers, deleteSubscriber, exportSubscribers };
