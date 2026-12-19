import asyncHandler from "express-async-handler";
import Review from "../models/Review.js";
import Product from "../models/Product.js";
import Order from "../models/Order.js";
import mongoose from "mongoose";
import { stopSatisfiedReviewRemindersForUser } from "../services/reviewReminderService.js";

// @DESCRIPTION List approved reviews for a product
// @ROUTE       GET /api/v1/reviews/:productId
// @ACCESS      Public
const getProductReviews = asyncHandler(async (req, res) => {
  const reviews = await Review.find({
    product: req.params.productId,
    status: "approved",
  })
    .populate("user", "name avatar")
    .sort("-createdAt");

  res.json({ success: true, data: reviews });
});

// @DESCRIPTION Get reviewable products from one completed order.
// @ROUTE       GET /api/v1/reviews/order/:orderId/eligible
// @ACCESS      Authenticated (order owner)
const getOrderReviewEligibility = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.orderId)) {
    res.status(400);
    throw new Error("Invalid order ID.");
  }

  const order = await Order.findOne({ _id: req.params.orderId, user: req.user._id });
  if (!order) {
    res.status(404);
    throw new Error("Order not found.");
  }
  if (!["delivered", "picked_up"].includes(order.status)) {
    res.status(409);
    throw new Error("Reviews become available after the order is delivered or picked up.");
  }

  const productIds = order.items.map((item) => item.product);
  const reviews = await Review.find({
    user: req.user._id,
    product: { $in: productIds },
  })
    .select("product status rating comment title moderationNote")
    .lean();
  const reviewsByProduct = new Map(reviews.map((review) => [String(review.product), review]));

  res.json({
    success: true,
    data: {
      order: {
        _id: order._id,
        orderNumber: order.orderNumber,
        status: order.status,
        completedAt: order.completedAt,
      },
      items: order.items.map((item) => ({
        _id: item._id,
        product: item.product,
        name: item.name,
        image: item.image,
        quantity: item.quantity,
        reviewed:
          Boolean(reviewsByProduct.get(String(item.product))) &&
          reviewsByProduct.get(String(item.product)).status !== "rejected",
        review: reviewsByProduct.get(String(item.product)) || null,
      })),
    },
  });
});

// @DESCRIPTION Submit a new review (pending admin approval)
// @ROUTE       POST /api/v1/reviews
// @ACCESS      Authenticated (verified account)
const submitReview = asyncHandler(async (req, res) => {
  const { productId, rating, title = "", comment = "", description = "" } = req.body;
  const parsedRating = Number(rating);

  if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
    res.status(400);
    throw new Error("Choose a star rating from 1 to 5.");
  }

  const product = await Product.findById(productId);
  if (!product) {
    res.status(404);
    throw new Error("Product not found");
  }

  const completedPurchase = await Order.exists({
    user: req.user._id,
    status: { $in: ["delivered", "picked_up"] },
    "items.product": productId,
  });

  if (!completedPurchase) {
    res.status(403);
    throw new Error("You can review this product after a completed purchase.");
  }

  // Check if user already reviewed this product
  const alreadyReviewed = await Review.findOne({
    user: req.user._id,
    product: productId,
  });

  if (alreadyReviewed) {
    res.status(400);
    throw new Error("Product already reviewed");
  }

  const review = await Review.create({
    product: productId,
    user: req.user._id,
    rating: parsedRating,
    title,
    comment: comment || description,
    status: "pending",
    isVerifiedPurchase: true,
  });

  stopSatisfiedReviewRemindersForUser(req.user._id).catch((error) => {
    console.error("Could not update review reminders:", error.message);
  });

  req.activity = {
    action: "review.created",
    entity: "review",
    entityId: review._id,
    entityName: `${title} on ${product?.name || productId}`,
    actionType: "create",
    changes: [{ field: "rating", from: null, to: parsedRating }],
    description: `${req.user.name} reviewed "${product?.name}" with ${parsedRating} star${parsedRating > 1 ? "s" : ""}`,
  };

  res.status(201).json({
    success: true,
    message: "Review submitted. Thank you.",
    data: review,
  });
});

// @DESCRIPTION Revise and resubmit an eligible unapproved review
// @ROUTE       PATCH /api/v1/reviews/:id
// @ACCESS      Authenticated (review owner)
const updateReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);

  if (!review) {
    res.status(404);
    throw new Error("Review not found");
  }

  if (review.user.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error("Not authorized to update this review");
  }

  if (review.status === "approved") {
    res.status(400);
    throw new Error("Cannot edit an approved review");
  }

  const { rating, title, comment } = req.body;
  const changes = { status: "pending", moderationNote: "" };
  if (rating !== undefined) {
    const parsedRating = Number(rating);
    if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      res.status(400);
      throw new Error("Choose a star rating from 1 to 5.");
    }
    changes.rating = parsedRating;
  }
  if (title !== undefined) changes.title = title;
  if (comment !== undefined) changes.comment = comment;

  // A stale owner edit must not overwrite an administrator's decision.
  const updated = await Review.findOneAndUpdate(
    { _id: review._id, user: req.user._id, status: review.status, __v: review.__v },
    { $set: changes, $unset: { moderatedBy: "", moderatedAt: "" }, $inc: { __v: 1 } },
    { returnDocument: "after", runValidators: true },
  );
  if (!updated) {
    res.status(409);
    throw new Error("The review changed. Refresh and try again.");
  }
  res.json({ success: true, data: updated });
});

// @DESCRIPTION Moderation: Approve or reject a review (admin)
// @ROUTE       PATCH /api/v1/reviews/:id/moderate
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const moderateReview = asyncHandler(async (req, res) => {
  const { status, moderationNote, version } = req.body;
  if (!["approved", "rejected"].includes(status)) {
    res.status(400);
    throw new Error("Choose an approval or rejection.");
  }
  const session = await mongoose.startSession();
  let review;
  let oldStatus;
  try {
    await session.withTransaction(async () => {
      const existing = await Review.findById(req.params.id).session(session);
      if (!existing) {
        const error = new Error("Review not found");
        error.status = 404;
        throw error;
      }
      oldStatus = existing.status;
      if (oldStatus !== "pending" || (version !== undefined && version !== existing.__v)) {
        const error = new Error(
          "The review changed or has already been moderated. Refresh and try again.",
        );
        error.status = 409;
        throw error;
      }
      // Serialize moderation of reviews for the same product before recalculating ratings.
      await Product.updateOne({ _id: existing.product }, { $inc: { __v: 1 } }, { session });
      review = await Review.findOneAndUpdate(
        { _id: existing._id, status: "pending", __v: existing.__v },
        {
          $set: {
            status,
            moderatedBy: req.user._id,
            moderatedAt: new Date(),
            moderationNote: moderationNote || "",
          },
          $inc: { __v: 1 },
        },
        { returnDocument: "after", runValidators: true, session },
      ).populate("product", "name");
      if (!review) {
        const error = new Error("The review changed. Refresh and try again.");
        error.status = 409;
        throw error;
      }
      const approved = await Review.find({ product: existing.product, status: "approved" })
        .select("rating")
        .session(session);
      const averageRating = approved.length
        ? approved.reduce((sum, item) => sum + item.rating, 0) / approved.length
        : 0;
      await Product.updateOne(
        { _id: existing.product },
        { $set: { averageRating, reviewCount: approved.length } },
        { session },
      );
    });
  } finally {
    await session.endSession();
  }

  // ? Identifier: review title when present, otherwise the product name.
  const reviewLabel = review.title || `on ${review.product?.name || "unknown product"}`;

  req.activity = {
    action: "review.moderated",
    entity: "review",
    entityId: review._id,
    entityName: review.title || `Review by ${review.user?.name || "Unknown"}`,
    actionType: status === "approved" ? "status_toggle" : "update",
    changes: [
      { field: "status", from: oldStatus, to: status },
      moderationNote ? { field: "note", from: "-", to: moderationNote } : null,
    ].filter(Boolean),
    description: `${req.user.name} ${status === "approved" ? "approved" : "rejected"} review ${reviewLabel}`,
  };

  res.json({ success: true, data: review });
});

// @DESCRIPTION List all reviews with product and user details for moderation
// @ROUTE       GET /api/v1/reviews/all
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const getAllReviews = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, status } = req.query;

  const query = {};
  if (status) query.status = status;

  const skip = (Number(page) - 1) * Number(limit);
  const [reviews, total] = await Promise.all([
    Review.find(query)
      .sort("-createdAt")
      .skip(skip)
      .limit(Number(limit))
      .populate("user", "name email")
      .populate("product", "name slug images"),
    Review.countDocuments(query),
  ]);

  res.json({
    success: true,
    data: reviews,
    meta: { page: Number(page), limit: Number(limit), total },
  });
});

export {
  getProductReviews,
  getOrderReviewEligibility,
  submitReview,
  updateReview,
  moderateReview,
  getAllReviews,
};
