import mongoose from "mongoose";

// Separate token schema - purged automatically on expiry.
// Never pollutes the User document with raw token strings.
const emailVerificationTokenSchema = new mongoose.Schema(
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
  },
  { timestamps: true },
);

export default mongoose.model("EmailVerificationToken", emailVerificationTokenSchema);
