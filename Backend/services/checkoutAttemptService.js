import CheckoutAttempt from "../models/CheckoutAttempt.js";

const conflict = (message) => {
  const error = new Error(message);
  error.statusCode = 409;
  throw error;
};

export const openCheckoutAttempt = async (user, key, fingerprint) => {
  // First claim is durable even if the following order transaction fails.
  const now = new Date();
  try {
    await CheckoutAttempt.updateOne(
      { user, key },
      {
        $setOnInsert: {
          user,
          key,
          fingerprint,
          state: "pending",
          serial: 0,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true, timestamps: false, writeConcern: { w: "majority" } },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  const attempt = await CheckoutAttempt.findOne({ user, key });
  if (!attempt) throw new Error("Checkout attempt could not be recorded.");
  if (attempt.state === "abandoned") conflict("This checkout was closed. Start a new checkout.");
  if (attempt.fingerprint !== fingerprint)
    conflict("This checkout key was already used for a different order.");
  return attempt;
};

// Both order creation and abandonment write the same document. A competing
// transaction must retry or see the closed state before stock can be reserved.
export const lockCheckoutAttempt = async (attempt, session) => {
  const locked = await CheckoutAttempt.findOneAndUpdate(
    { _id: attempt._id, state: "pending" },
    { $inc: { serial: 1 } },
    { returnDocument: "after", session },
  );
  if (locked) return locked;
  const current = await CheckoutAttempt.findById(attempt._id).session(session);
  if (current?.state === "completed") return current;
  conflict("This checkout was closed. Start a new checkout.");
};

export const completeCheckoutAttempt = async (attempt, order, session) => {
  const result = await CheckoutAttempt.updateOne(
    { _id: attempt._id, state: "pending" },
    { $set: { state: "completed", order } },
    { session },
  );
  if (result.modifiedCount !== 1) throw new Error("Checkout attempt could not be completed.");
};

export const closeCheckoutAttempt = async (user, key) => {
  const options = { returnDocument: "after", writeConcern: { w: "majority" } };
  // If no submit ever reached the server, insert a tombstone to fence off a delayed submit.
  for (let retry = 0; retry < 3; retry += 1) {
    const closed = await CheckoutAttempt.findOneAndUpdate(
      { user, key, state: "pending" },
      { $set: { state: "abandoned" } },
      options,
    );
    if (closed) return closed;
    const existing = await CheckoutAttempt.findOne({ user, key });
    if (existing) {
      if (existing.state !== "pending") return existing;
      continue;
    }
    try {
      const now = new Date();
      await CheckoutAttempt.updateOne(
        { user, key },
        {
          $setOnInsert: {
            user,
            key,
            state: "abandoned",
            serial: 0,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true, timestamps: false, writeConcern: { w: "majority" } },
      );
      const current = await CheckoutAttempt.findOne({ user, key });
      if (current && current.state !== "pending") return current;
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  throw new Error("Checkout is still being processed. Please try checking it again.");
};
