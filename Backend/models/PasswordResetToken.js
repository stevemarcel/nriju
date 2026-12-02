import mongoose from "mongoose";

// Separate token schema - purged automatically on expiry.
// `used` prevents replay attacks after a successful reset.
const passwordResetTokenSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    email: { type: String, required: true, lowercase: true, trim: true },
    sessionVersion: { type: Number, required: true },
    token: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
      // ! MongoDB TTL removes expired records asynchronously.
      expireAfterSeconds: 0,
    },
    used: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true },
);

export default mongoose.model("PasswordResetToken", passwordResetTokenSchema);
