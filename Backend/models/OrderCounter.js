import mongoose from "mongoose";
import { formatOrderNumber, orderMonth, orderSequence } from "../utils/orderNumber.js";

const orderCounterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  sequence: { type: Number, required: true, min: 0 },
});

const OrderCounter = mongoose.model("OrderCounter", orderCounterSchema);

// Seed lazily from the largest historical suffix, not the number of orders.
// Concurrent initializers may race; $max cannot rewind an allocated sequence.
const initializeMonth = async (Order, month) => {
  if (await OrderCounter.exists({ _id: month })) return;
  let maximum = 0;
  const cursor = Order.find({ orderNumber: { $regex: `^NRJ-${month}-` } })
    .select("orderNumber -_id")
    .lean()
    .cursor();
  for await (const order of cursor)
    maximum = Math.max(maximum, orderSequence(order.orderNumber, month));
  try {
    await OrderCounter.updateOne(
      { _id: month },
      { $max: { sequence: maximum } },
      { upsert: true, writeConcern: { w: "majority" } },
    );
  } catch (error) {
    if (error.code !== 11000 || !(await OrderCounter.exists({ _id: month }))) throw error;
    await OrderCounter.updateOne(
      { _id: month },
      { $max: { sequence: maximum } },
      { writeConcern: { w: "majority" } },
    );
  }
};

// Deliberately independent of checkout transactions: failed attempts may leave gaps,
// but allocated numbers are never reused and transaction retries need no shared counter lock.
export const allocateOrderNumber = async (Order, date = new Date()) => {
  const month = orderMonth(date);
  await initializeMonth(Order, month);
  const counter = await OrderCounter.findOneAndUpdate(
    { _id: month, sequence: { $lt: Number.MAX_SAFE_INTEGER } },
    { $inc: { sequence: 1 } },
    { returnDocument: "after", writeConcern: { w: "majority" } },
  );
  if (!counter) throw new Error("Order sequence is unavailable or exhausted.");
  return formatOrderNumber(month, counter.sequence);
};

export default OrderCounter;
