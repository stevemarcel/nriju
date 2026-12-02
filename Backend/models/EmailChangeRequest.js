import mongoose from "mongoose";

// * One pending email change per user, with separate confirmation token hashes.
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    oldEmail: { type: String, required: true },
    newEmail: { type: String, required: true },
    sessionVersion: { type: Number, required: true },
    oldTokenHash: { type: String, required: true, unique: true },
    newTokenHash: { type: String, required: true, unique: true },
    oldConfirmed: { type: Boolean, default: false },
    newConfirmed: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

export default mongoose.model("EmailChangeRequest", schema);
