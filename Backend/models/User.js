import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const addressSchema = new mongoose.Schema(
  {
    label: { type: String, enum: ["home", "work", "other"], default: "home" },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    line1: { type: String, required: true },
    line2: { type: String, default: "" },
    city: { type: String, required: true },
    state: { type: String, required: true },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true },
);

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      select: false,
      minlength: [6, "Password must be at least 6 characters"],
    },
    name: { type: String, required: [true, "Name is required"], trim: true },
    phone: { type: String, default: "" },
    reviewRemindersEnabled: { type: Boolean, default: true },
    promotionalNotificationsEnabled: { type: Boolean, default: true },
    sessionVersion: { type: Number, default: 0, min: 0 },
    passwordConfigured: { type: Boolean, select: false },
    staffVerificationSerial: { type: Number, default: 0, select: false },
    staffAuthenticatorReady: { type: Boolean, default: false },
    staffAuthenticatorLegacyBlocked: { type: Boolean, default: false, select: false },
    staffAuthenticator: {
      type: new mongoose.Schema(
        { encryptedSecret: String, recoveryHashes: [String], lastStep: Number },
        { _id: false },
      ),
      select: false,
    },
    googleId: { type: String, unique: true, sparse: true, index: true },
    avatar: { type: String, default: "" },
    avatarPublicId: { type: String, default: "" },
    role: {
      type: String,
      enum: ["customer", "courier", "pickupStaff", "admin", "superAdmin"],
      default: "customer",
      index: true,
    },
    pickupLocationIds: [
      { type: mongoose.Schema.Types.ObjectId, ref: "PickupLocation", index: true },
    ],
    isVerified: { type: Boolean, default: false, index: true },
    isActive: { type: Boolean, default: true, index: true },
    addresses: [addressSchema],
  },
  { timestamps: true },
);

// Enforce at most one Super Admin across all documents, including inactive accounts.
const superAdminIndexKeys = { role: 1 };
const superAdminIndexOptions = {
  unique: true,
  partialFilterExpression: { role: "superAdmin" },
  name: "unique_super_admin",
};
userSchema.index(superAdminIndexKeys, superAdminIndexOptions);

// ! Hash only changed passwords to avoid hashing an existing digest again.
userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  const salt = await bcrypt.genSalt(Number(process.env.SALT) || 10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

const User = mongoose.model("User", userSchema);

// Await this before accepting requests, even when autoIndex is disabled.
export const ensureSingleSuperAdminIndex = async () => {
  await User.init();
  await User.collection.createIndex(superAdminIndexKeys, superAdminIndexOptions);
};

export default User;
export { addressSchema };
