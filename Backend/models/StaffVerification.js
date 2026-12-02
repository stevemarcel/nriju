import mongoose from "mongoose";
// * Short-lived, session-bound staff verification and enrollment records.
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, enum: ["step", "enroll"], required: true },
    sid: { type: String, required: true },
    version: { type: Number, required: true },
    purpose: String,
    resource: String,
    primaryAt: Date,
    factorAt: Date,
    factorMethod: String,
    encryptedSecret: String,
    oauthStateHash: String,
    oauthVerifier: String,
    oauthNonce: String,
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);
export default mongoose.model("StaffVerification", schema);
