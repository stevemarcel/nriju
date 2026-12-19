import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import Notification from "../models/Notification.js";
import Order from "../models/Order.js";
import User from "../models/User.js";
import { createUserNotification } from "../services/notificationService.js";

// ? Validate notification pagination parameters.
const parsePagination = (req) => {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);

  if (!Number.isInteger(page) || page < 1) {
    const error = new Error("Page must be a positive integer.");
    error.status = 400;
    throw error;
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    const error = new Error("Limit must be an integer between 1 and 50.");
    error.status = 400;
    throw error;
  }

  return { page, limit, skip: (page - 1) * limit };
};

// @DESCRIPTION List the current account notifications with pagination
// @ROUTE       GET /api/v1/notifications
// @ACCESS      Authenticated (verified account)
const getNotifications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req);
  const query = { user: req.user._id };
  if (req.query.unreadOnly === "true") query.read = false;

  const [notifications, total, unread] = await Promise.all([
    Notification.find(query).sort({ lastTriggeredAt: -1, _id: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(query),
    Notification.countDocuments({ user: req.user._id, read: false }),
  ]);

  res.json({
    success: true,
    data: notifications,
    meta: { page, limit, total, unread },
  });
});

// @DESCRIPTION Count unread notifications for the current account
// @ROUTE       GET /api/v1/notifications/unread-count
// @ACCESS      Authenticated (verified account)
const getUnreadCount = asyncHandler(async (req, res) => {
  const unread = await Notification.countDocuments({
    user: req.user._id,
    read: false,
  });
  res.json({ success: true, data: { unread } });
});

// @DESCRIPTION Mark an owned notification as read
// @ROUTE       PATCH /api/v1/notifications/:id/read
// @ACCESS      Authenticated (verified account)
const markRead = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(400);
    throw new Error("Invalid notification ID.");
  }

  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { read: true, readAt: new Date() } },
    { returnDocument: "after" },
  );

  if (!notification) {
    res.status(404);
    throw new Error("Notification not found.");
  }

  res.json({ success: true, data: notification });
});

// @DESCRIPTION Mark all notifications for the current account as read
// @ROUTE       PATCH /api/v1/notifications/read-all
// @ACCESS      Authenticated (verified account)
const markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany(
    { user: req.user._id, read: false },
    { $set: { read: true, readAt: new Date() } },
  );
  res.json({ success: true, message: "All notifications marked as read." });
});

// @DESCRIPTION Get optional notification preferences
// @ROUTE       GET /api/v1/notifications/preferences
// @ACCESS      Authenticated (verified account)
const getPreferences = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      reviewRemindersEnabled: req.user.reviewRemindersEnabled !== false,
      promotionalNotificationsEnabled: req.user.promotionalNotificationsEnabled !== false,
    },
  });
});

// @DESCRIPTION Update optional notification preferences
// @ROUTE       PATCH /api/v1/notifications/preferences
// @ACCESS      Authenticated (verified account)
const updatePreferences = asyncHandler(async (req, res) => {
  const keys = ["reviewRemindersEnabled", "promotionalNotificationsEnabled"];
  const changes = Object.fromEntries(Object.entries(req.body || {}));
  if (
    !Object.keys(changes).length ||
    Object.entries(changes).some(
      ([key, value]) => !keys.includes(key) || typeof value !== "boolean",
    )
  ) {
    res.status(400);
    throw new Error("Choose valid notification preferences.");
  }
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: changes },
    { returnDocument: "after" },
  );
  res.json({
    success: true,
    data: {
      reviewRemindersEnabled: user.reviewRemindersEnabled !== false,
      promotionalNotificationsEnabled: user.promotionalNotificationsEnabled !== false,
    },
  });
});

// @DESCRIPTION Dismiss an owned review reminder and stop future reminders
// @ROUTE       PATCH /api/v1/notifications/:id/dismiss-review
// @ACCESS      Authenticated (verified account)
const dismissReviewReminder = asyncHandler(async (req, res) => {
  const notification = await Notification.findOne({
    _id: req.params.id,
    user: req.user._id,
    type: "review",
    eventKey: /^review-reminder:/,
  });
  if (!notification) {
    res.status(404);
    throw new Error("Review reminder not found.");
  }
  const now = new Date();
  await Order.updateOne(
    { _id: notification.entityId, user: req.user._id },
    {
      $set: {
        reviewReminderStoppedAt: now,
        nextReviewReminderAt: null,
        reviewReminderProcessingAt: null,
      },
    },
  );
  await Notification.updateOne(
    { _id: notification._id, user: req.user._id },
    { $set: { read: true, readAt: now, "data.dismissed": true } },
  );
  res.json({ success: true });
});

// @DESCRIPTION Create a notification for an active account
// @ROUTE       POST /api/v1/notifications
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const createNotification = asyncHandler(async (req, res) => {
  const { userId, type, title, message, link } = req.body;
  if (!mongoose.isValidObjectId(userId)) {
    res.status(400);
    throw new Error("Choose a valid notification recipient.");
  }
  if (!(await User.exists({ _id: userId, isActive: true }))) {
    res.status(404);
    throw new Error("Notification recipient not found.");
  }
  if (!String(title || "").trim() || !String(message || "").trim()) {
    res.status(400);
    throw new Error("Notification title and message are required.");
  }

  const notification = await createUserNotification({
    user: userId,
    type,
    title: String(title).trim(),
    message: String(message).trim(),
    link,
  });
  res.status(201).json({ success: true, data: notification });
});

export {
  getPreferences,
  updatePreferences,
  dismissReviewReminder,
  createNotification,
  getNotifications,
  getUnreadCount,
  markAllRead,
  markRead,
};
