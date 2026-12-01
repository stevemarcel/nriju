import mongoose from "mongoose";
import { RECOVERY_STATUSES } from "../utils/accountRecoveryPolicy.js";
const objectId = mongoose.Schema.Types.ObjectId;
const messageSchema = new mongoose.Schema(
  {
    from: { type: String, enum: ["customer", "support"], required: true },
    text: { type: String, required: true, maxlength: 1000 },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);
const schema = new mongoose.Schema(
  {
    reference: { type: String, required: true, unique: true },
    oldEmail: { type: String, required: true },
    newEmail: { type: String, required: true },
    name: { type: String, required: true, maxlength: 120 },
    reason: { type: String, required: true, maxlength: 1000 },
    status: {
      type: String,
      enum: RECOVERY_STATUSES,
      default: "pending_email_verification",
      index: true,
    },
    trackingHash: { type: String, required: true, unique: true, select: false },
    disputeHash: { type: String, unique: true, sparse: true, select: false },
    verifyUntil: { type: Date, required: true },
    verifiedAt: Date,
    expiresAt: { type: Date, required: true, index: true },
    purgeAt: { type: Date, required: true, expires: 0 },
    user: { type: objectId, ref: "User" },
    sessionVersion: Number,
    proofMethod: { type: String, enum: ["password", "google"] },
    proofAt: Date,
    reviewer: { type: objectId, ref: "User" },
    approver: { type: objectId, ref: "User" },
    reviewNote: { type: String, maxlength: 1000 },
    approvalNote: { type: String, maxlength: 1000 },
    noticeKey: String,
    noticeSentAt: Date,
    holdHours: Number,
    holdUntil: Date,
    resolvedAt: Date,
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true, optimisticConcurrency: true },
);
schema.index({ status: 1, holdUntil: 1 });
export default mongoose.model("AccountRecoveryRequest", schema);
