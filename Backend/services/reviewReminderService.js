import mongoose from "mongoose";
import User from "../models/User.js";
import Order from "../models/Order.js";
import Review from "../models/Review.js";
import Notification from "../models/Notification.js";
import { createUserNotification } from "./notificationService.js";

// * Fulfilment states and reminder timing limits.
const COMPLETED_STATUSES = ["delivered", "picked_up"];
const REMINDER_INTERVAL_MS = 24 * 60 * 60 * 1000;
const MAX_REVIEW_REMINDERS = 3;
const PROCESSING_TIMEOUT_MS = 15 * 60 * 1000;

// ? Find purchased products the customer has not reviewed.
const getUnreviewedOrderItems = async (order, { session } = {}) => {
  if (!order?.user || !order?.items?.length) return [];

  const productIds = [
    ...new Set(order.items.map((item) => String(item.product?._id || item.product))),
  ];
  const reviewed = await Review.find({
    user: order.user?._id || order.user,
    product: { $in: productIds },
  })
    .select("product")
    .session(session || null)
    .lean();
  const reviewedIds = new Set(reviewed.map((review) => String(review.product)));

  return order.items
    .filter((item) => !reviewedIds.has(String(item.product?._id || item.product)))
    .map((item) => ({
      product: item.product?._id || item.product,
      name: item.name,
      image: item.image || item.product?.images?.[0] || "",
    }));
};

const scheduleReviewReminders = async (
  order,
  items,
  { session, completedAt = new Date() } = {},
) => {
  order.completedAt ||= completedAt;

  const user = await User.findById(order.user)
    .select("reviewRemindersEnabled")
    .session(session || null);
  if (!items.length || !user || user.reviewRemindersEnabled === false) {
    order.nextReviewReminderAt = null;
    order.reviewReminderStoppedAt = completedAt;
    return;
  }

  order.nextReviewReminderAt = new Date(order.completedAt.getTime() + REMINDER_INTERVAL_MS);
  order.reviewReminderStoppedAt = null;
};

// ? Claim a due reminder and recheck eligibility inside the transaction.
const processReviewReminder = async (orderId, now = new Date()) => {
  const staleProcessingAt = new Date(now.getTime() - PROCESSING_TIMEOUT_MS);
  const order = await Order.findOneAndUpdate(
    {
      _id: orderId,
      status: { $in: COMPLETED_STATUSES },
      nextReviewReminderAt: { $lte: now },
      reviewReminderStoppedAt: null,
      $or: [
        { reviewReminderProcessingAt: null },
        { reviewReminderProcessingAt: { $lte: staleProcessingAt } },
      ],
    },
    { $set: { reviewReminderProcessingAt: now } },
    { returnDocument: "after" },
  );

  if (!order) return false;

  const session = await mongoose.startSession();
  const claim = { _id: order._id, reviewReminderProcessingAt: now, reviewReminderStoppedAt: null };
  try {
    await session.withTransaction(async () => {
      const current = await Order.findOne(claim).session(session);
      if (!current) return;
      const user = await User.findById(current.user)
        .select("reviewRemindersEnabled")
        .session(session);
      const items = await getUnreviewedOrderItems(current, { session });
      // ! Legacy records with a prior reminder but no counter already used one send.
      const count = current.reviewReminderCount || (current.lastReviewReminderAt ? 1 : 0);
      if (
        !user ||
        user.reviewRemindersEnabled === false ||
        !items.length ||
        count >= MAX_REVIEW_REMINDERS
      ) {
        await Order.updateOne(
          claim,
          {
            $set: { reviewReminderStoppedAt: now },
            $unset: { nextReviewReminderAt: "", reviewReminderProcessingAt: "" },
          },
          { session },
        );
        return;
      }
      await createUserNotification(
        {
          user: current.user,
          type: "review",
          eventKey: `review-reminder:${current._id}`,
          title: "How was your order?",
          message: `You have ${items.length === 1 ? "1 product" : `${items.length} products`} from order ${current.orderNumber} ready to review.`,
          link: `/account/orders?order=${current._id}&action=review`,
          entityType: "order",
          entityId: current._id,
          data: {
            orderId: current._id,
            orderNumber: current.orderNumber,
            reviewProductIds: items.map((item) => item.product),
          },
          refresh: true,
        },
        { session },
      );
      const finished = count + 1 >= MAX_REVIEW_REMINDERS;
      await Order.updateOne(
        claim,
        {
          $set: {
            reviewReminderCount: count + 1,
            lastReviewReminderAt: now,
            nextReviewReminderAt: finished ? null : new Date(now.getTime() + REMINDER_INTERVAL_MS),
            ...(finished ? { reviewReminderStoppedAt: now } : {}),
          },
          $unset: { reviewReminderProcessingAt: "" },
        },
        { session },
      );
    });
    return true;
  } catch (error) {
    await Order.updateOne(claim, { $unset: { reviewReminderProcessingAt: "" } });
    throw error;
  } finally {
    await session.endSession();
  }
};

const processDueReviewReminders = async ({ limit = 25, now = new Date() } = {}) => {
  const dueOrders = await Order.find({
    status: { $in: COMPLETED_STATUSES },
    nextReviewReminderAt: { $lte: now },
    reviewReminderStoppedAt: null,
  })
    .select("_id")
    .sort({ nextReviewReminderAt: 1 })
    .limit(limit)
    .lean();

  for (const order of dueOrders) {
    await processReviewReminder(order._id, now);
  }

  return dueOrders.length;
};

// ? Stop reminders once every purchased item in an order has been reviewed.
const stopSatisfiedReviewRemindersForUser = async (userId) => {
  const orders = await Order.find({
    user: userId,
    status: { $in: COMPLETED_STATUSES },
    reviewReminderStoppedAt: null,
  });
  const now = new Date();

  for (const order of orders) {
    const items = await getUnreviewedOrderItems(order);
    if (items.length) continue;

    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          reviewReminderStoppedAt: now,
          nextReviewReminderAt: null,
          reviewReminderProcessingAt: null,
        },
      },
    );
    await Notification.updateOne(
      { user: userId, eventKey: `review-reminder:${order._id}`, read: false },
      { $set: { read: true, readAt: now } },
    );
  }
};

export {
  COMPLETED_STATUSES,
  REMINDER_INTERVAL_MS,
  getUnreviewedOrderItems,
  processDueReviewReminders,
  scheduleReviewReminders,
  stopSatisfiedReviewRemindersForUser,
};
