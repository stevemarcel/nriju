import mongoose from "mongoose";

// * Revoked token digests expire with their original sessions.
const schema = new mongoose.Schema({
  digest: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true, expires: 0 },
});

export default mongoose.model("RevokedSession", schema);
