import mongoose from "mongoose";
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    event: { type: String, required: true },
    purpose: String,
    resource: String,
    method: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export default mongoose.model("StaffAuthenticatorAudit", schema);
