import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    request: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AccountRecoveryRequest",
      required: true,
      index: true,
    },
    reference: { type: String, required: true, index: true },
    action: { type: String, required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    fromStatus: String,
    toStatus: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
// Application-level append-only: no update/delete route. DB access policies/backups still matter.
export default mongoose.model("AccountRecoveryAudit", schema);
