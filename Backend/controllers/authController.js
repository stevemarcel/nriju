import jwt from "jsonwebtoken";
import RevokedSession from "../models/RevokedSession.js";
import mongoose from "mongoose";
import ActivityLog from "../models/ActivityLog.js";
import { accountActivity } from "../utils/securityActivity.js";
import bcrypt from "bcryptjs";
import EmailChangeRequest from "../models/EmailChangeRequest.js";
import { sendVerification } from "../services/accountVerificationService.js";
import {
  clientLink,
  fail,
  hashToken,
  identityFilter,
  issueSecret,
  normalizeEmail,
  validEmail,
  validPassword,
  validToken,
  passwordErrorMessage,
} from "../utils/authSecurity.js";
import asyncHandler from "express-async-handler";
import User from "../models/User.js";
import EmailVerificationToken from "../models/EmailVerificationToken.js";
import PasswordResetToken from "../models/PasswordResetToken.js";
import { generateToken, setAuthCookie, clearAuthCookie } from "../utils/token.js";
import { generateToken as genSecret } from "../utils/crypto.js";
import { sendEmail, passwordResetEmail, passwordChangedEmail } from "../services/emailService.js";
import { createUserNotification } from "../services/notificationService.js";
import {
  uploadAvatarToCloudinary,
  deleteFromCloudinary,
  downloadAvatarFromCloudinary,
} from "../utils/cloudinaryUtils.js";

// @DESCRIPTION Register a new customer account
// @ROUTE       POST /api/v1/auth/register
// @ACCESS      Public
const register = asyncHandler(async (req, res) => {
  const { name, password, phone } = req.body;
  const email = normalizeEmail(req.body.email);
  if (!validEmail(email)) fail(400, "Enter a valid email address.");
  if (!validPassword(password)) fail(400, passwordErrorMessage(password));
  const exists = await User.exists({ email });
  if (exists)
    fail(
      409,
      "Could not create account. Sign in or recover your password if you already have one.",
    );
  let user;
  try {
    user = await User.create({ name, email, password, phone, passwordConfigured: true });
  } catch (error) {
    if (error.code === 11000)
      fail(409, "Could not create account. Sign in or recover your password.");
    throw error;
  }
  let verificationSent = false;
  try {
    await sendVerification(user);
    verificationSent = true;
  } catch {
    /* Account remains unverified; resend is available. */
  }
  setAuthCookie(res, generateToken(user._id, user.sessionVersion ?? 0));
  res.status(201).json({
    success: true,
    message: verificationSent
      ? "Registered. Check your email to verify."
      : "Account created. Request another verification email.",
    verificationSent,
    data: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      isVerified: false,
    },
  });
});

// @DESCRIPTION Log in with email and password
// @ROUTE       POST /api/v1/auth/login
// @ACCESS      Public
const login = asyncHandler(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const { password } = req.body;

  const user = await User.findOne({ email }).select("+password");
  if (
    !user ||
    !user.isActive ||
    typeof password !== "string" ||
    !(await user.matchPassword(password))
  ) {
    res.status(401);
    throw new Error("Invalid email or password");
  }

  setAuthCookie(res, generateToken(user._id, user.sessionVersion ?? 0));

  res.json({
    success: true,
    message: "Logged in",
    data: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar,
      isVerified: user.isVerified,
    },
  });
});

// @DESCRIPTION Revoke the presented valid session and clear its JWT cookie
// @ROUTE       POST /api/v1/auth/logout
// @ACCESS      Public (valid session required for revocation)
const logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.jwt || req.headers.authorization?.split(" ")[1];
  let decoded;
  try {
    if (token) decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    /* Invalid or expired token. */
  }
  if (decoded && Number.isFinite(decoded.exp)) {
    try {
      await RevokedSession.updateOne(
        { digest: hashToken(token) },
        { $setOnInsert: { expiresAt: new Date(decoded.exp * 1000) } },
        { upsert: true },
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
  clearAuthCookie(res);
  res.json({ success: true, message: "Logged out" });
});

// @DESCRIPTION Verify email via token
// @ROUTE       POST /api/v1/auth/verify-email
// @ACCESS      Authenticated (email verification not required)
const verifyEmail = asyncHandler(async (req, res) => {
  const { token } = req.body;
  if (!validToken(token)) fail(400, "Invalid or expired verification link.");
  const record = await EmailVerificationToken.findOneAndDelete({
    user: req.user._id,
    email: req.user.email,
    sessionVersion: req.user.sessionVersion ?? 0,
    token: hashToken(token),
    expiresAt: { $gt: new Date() },
  });
  if (!record) fail(400, "Invalid or expired verification link. Request another one.");
  const user = await User.findOneAndUpdate(
    {
      ...identityFilter({ _id: record.user }, record.email, record.sessionVersion),
      isVerified: false,
    },
    { $set: { isVerified: true }, $inc: { sessionVersion: 1 } },
    { returnDocument: "after" },
  );
  if (!user) fail(400, "Invalid or expired verification link. Sign in again if already verified.");
  // Bind every outstanding link to the original security version. Old sessions cannot become verified automatically.
  await EmailVerificationToken.deleteMany({
    user: user._id,
    sessionVersion: record.sessionVersion,
  });
  await ActivityLog.create(
    accountActivity(user, "email.verified", "Account email verified."),
  ).catch((error) => console.error("Activity log write failed:", error.name));
  clearAuthCookie(res);
  res.json({ success: true, message: "Email verified. Sign in again." });
});

// @DESCRIPTION Resend the authenticated user email verification link
// @ROUTE       POST /api/v1/auth/resend-verification
// @ACCESS      Authenticated (email verification not required)
const resendVerification = asyncHandler(async (req, res) => {
  if (req.user.isVerified)
    return res.json({ success: true, message: "Your email is already verified." });
  if (
    await EmailVerificationToken.exists({
      user: req.user._id,
      email: req.user.email,
      sessionVersion: req.user.sessionVersion ?? 0,
      createdAt: { $gt: new Date(Date.now() - 60_000) },
    })
  )
    fail(429, "Wait one minute before requesting another verification email.");
  try {
    await sendVerification(req.user);
  } catch {
    fail(502, "Could not send verification email. Please try again later.");
  }
  res.json({ success: true, message: "Verification email sent." });
});

// @DESCRIPTION Request a password reset link
// @ROUTE       POST /api/v1/auth/forgot-password
// @ACCESS      Public
const forgotPassword = asyncHandler(async (req, res) => {
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const user = email ? await User.findOne({ email }) : null;
  if (!user || !user.isActive) {
    // Don't reveal whether the email exists
    return res.json({
      success: true,
      message: "If that email exists, a reset link has been sent.",
    });
  }

  try {
    if (
      await PasswordResetToken.exists({
        user: user._id,
        email: user.email,
        sessionVersion: user.sessionVersion ?? 0,
        createdAt: { $gt: new Date(Date.now() - 60_000) },
      })
    )
      return res.json({
        success: true,
        message: "If that email exists, a reset link has been sent.",
      });
    if (!process.env.BREVO_API_KEY) throw new Error("Email delivery unavailable");
    const { raw, hash } = issueSecret();
    const record = await PasswordResetToken.create({
      user: user._id,
      email: user.email,
      sessionVersion: user.sessionVersion ?? 0,
      token: hash,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });
    try {
      await sendEmail({
        to: user.email,
        toName: user.name,
        ...passwordResetEmail(clientLink("/reset-password", raw), user.name),
      });
    } catch {
      await record.deleteOne();
      throw new Error("Email delivery failed");
    }
  } catch {
    console.error("Password reset email delivery failed");
  }

  res.json({ success: true, message: "If that email exists, a reset link has been sent." });
});

// @DESCRIPTION Reset password using a token
// @ROUTE       POST /api/v1/auth/reset-password
// @ACCESS      Public (valid password reset token)
const resetPassword = asyncHandler(async (req, res) => {
  const { token, newPassword } = req.body;
  if (!validToken(token)) fail(400, "Invalid or expired reset link. Request a new one.");
  if (!validPassword(newPassword)) fail(400, passwordErrorMessage(newPassword));
  const password = await bcrypt.hash(newPassword, Number(process.env.SALT) || 10);
  const session = await mongoose.startSession();
  let record;
  let user;
  try {
    await session.withTransaction(async () => {
      record = await PasswordResetToken.findOneAndUpdate(
        {
          token: hashToken(token),
          used: false,
          expiresAt: { $gt: new Date() },
          email: { $type: "string" },
          sessionVersion: { $type: "number" },
        },
        { $set: { used: true } },
        { returnDocument: "after", session },
      );
      if (!record) fail(400, "Invalid or expired reset link. Request a new one.");
      // CAS prevents an old recovery link from resetting a password after an email or password change.
      const filter = identityFilter({ _id: record.user }, record.email, record.sessionVersion);
      // An unverified federated signup may have been created by someone who no longer controls
      // the mailbox. Recovery proves mailbox ownership, not ownership of that Google identity.
      // Revoke an unverified Google binding before allowing recovery to activate the account.
      const existing = await User.findOne(filter).select("isVerified").session(session);
      if (!existing) fail(400, "Invalid or expired reset link. Request a new one.");
      const update = {
        $set: { password, passwordConfigured: true, isVerified: true },
        $inc: { sessionVersion: 1 },
        ...(!existing.isVerified ? { $unset: { googleId: 1 } } : {}),
      };
      user = await User.findOneAndUpdate({ ...filter, isVerified: existing.isVerified }, update, {
        returnDocument: "after",
        session,
      });
      if (!user) fail(400, "Invalid or expired reset link. Request a new one.");
      await PasswordResetToken.deleteMany(
        { user: user._id, sessionVersion: record.sessionVersion },
        { session },
      );
      await EmailVerificationToken.deleteMany(
        { user: user._id, sessionVersion: record.sessionVersion },
        { session },
      );
      await EmailChangeRequest.deleteMany(
        { user: user._id, sessionVersion: record.sessionVersion },
        { session },
      );
    });
  } finally {
    await session.endSession();
  }

  try {
    await createUserNotification({
      user: user._id,
      type: "security",
      eventKey: `security:password-reset:${record._id}`,
      title: "Password changed",
      message:
        "Your password was reset successfully. Contact support if you did not make this change.",
      link: "/account/change-password",
      entityType: "user",
      entityId: user._id,
      email: {
        to: user.email,
        toName: user.name,
        ...passwordChangedEmail(user.name),
      },
    });
  } catch (error) {
    console.error("Could not queue password-reset alert:", error.message);
  }

  await ActivityLog.create(
    accountActivity(
      user,
      "password.reset",
      "Account password set or reset through a verified link.",
    ),
  ).catch((error) => console.error("Activity log write failed:", error.name));
  clearAuthCookie(res);
  res.json({ success: true, message: "Password reset" });
});

// @DESCRIPTION Change password while logged in
// @ROUTE       POST /api/v1/auth/change-password
// @ACCESS      Authenticated (verified account)
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== "string") fail(400, "Enter your current password.");
  if (!validPassword(newPassword)) fail(400, passwordErrorMessage(newPassword));
  const user = await User.findById(req.user._id).select("+password");

  if (!user || !user.password || !(await user.matchPassword(currentPassword))) {
    res.status(400);
    throw new Error("Current password is incorrect");
  }

  const password = await bcrypt.hash(newPassword, Number(process.env.SALT) || 10);
  const updated = await User.findOneAndUpdate(
    { ...identityFilter(user), isVerified: true },
    { $set: { password, passwordConfigured: true }, $inc: { sessionVersion: 1 } },
    { returnDocument: "after" },
  );
  if (!updated) fail(409, "Your account changed. Sign in again.");
  await Promise.all([
    PasswordResetToken.deleteMany({ user: user._id, sessionVersion: user.sessionVersion ?? 0 }),
    EmailVerificationToken.deleteMany({ user: user._id, sessionVersion: user.sessionVersion ?? 0 }),
    EmailChangeRequest.deleteMany({ user: user._id, sessionVersion: user.sessionVersion ?? 0 }),
  ]);

  try {
    await createUserNotification({
      user: user._id,
      type: "security",
      eventKey: `security:password-change:${genSecret()}`,
      title: "Password changed",
      message: "Your account password was changed successfully.",
      link: "/account/change-password",
      entityType: "user",
      entityId: user._id,
      email: {
        to: user.email,
        toName: user.name,
        ...passwordChangedEmail(user.name),
      },
    });
  } catch (error) {
    console.error("Could not queue password-change alert:", error.message);
  }

  req.activity = {
    action: "password.changed",
    entity: "user",
    entityId: user._id,
    entityName: user.name,
    actionType: "update",
    description: `${user.name} changed their password`,
  };

  setAuthCookie(res, generateToken(updated._id, updated.sessionVersion ?? 0));
  res.json({ success: true, message: "Password changed" });
});

// @DESCRIPTION Complete Google OAuth sign-in
// @ROUTE       GET /api/v1/auth/google/callback
// @ACCESS      Public (successful Google OAuth authentication)
const googleCallback = asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user?.isActive)
    return res.redirect(`${process.env.CLIENT_URL.replace(/\/$/, "")}/login?google=failed`);
  setAuthCookie(res, generateToken(user._id, user.sessionVersion ?? 0));
  if (!user.isVerified) {
    try {
      await sendVerification(user);
    } catch {
      /* Resend is available. */
    }
    return res.redirect(`${process.env.CLIENT_URL.replace(/\/$/, "")}/verify-email`);
  }
  res.redirect(process.env.CLIENT_URL);
});

// @DESCRIPTION Get the currently authenticated user
// @ROUTE       GET /api/v1/auth/me
// @ACCESS      Authenticated (email verification not required)
const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("-password");
  res.json({ success: true, data: user });
});

// @DESCRIPTION Return the current avatar's original image bytes through this API origin
// @ROUTE       GET /api/v1/auth/me/avatar/source
// @ACCESS      Authenticated (verified account)
const getAvatarSource = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("avatarPublicId");
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }
  if (!user.avatarPublicId) {
    res.status(404);
    throw new Error("No profile picture has been saved.");
  }

  try {
    const { buffer, contentType } = await downloadAvatarFromCloudinary(user.avatarPublicId);
    res.set({
      "Content-Type": contentType,
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    });
    return res.status(200).send(buffer);
  } catch (error) {
    console.error("Could not load current avatar for cropping:", error);
    res.status(502);
    throw new Error("Could not load the current profile photo. Please try again.");
  }
});

// @DESCRIPTION Add a new shipping address
// @ROUTE       POST /api/v1/auth/me/addresses
// @ACCESS      Authenticated (verified account)
const addAddress = asyncHandler(async (req, res) => {
  const { label, name, phone, line1, line2, city, state, isDefault } = req.body;
  const user = await User.findById(req.user._id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  if (isDefault && user.addresses) {
    user.addresses.forEach((address) => (address.isDefault = false));
  }

  const newAddress = {
    label: label || "home",
    name: name || user.name,
    phone: phone || user.phone,
    line1,
    line2: line2 || "",
    city,
    state,
    isDefault: isDefault || false,
  };

  if (!user.addresses) user.addresses = [];
  user.addresses.push(newAddress);
  await user.save();

  res.status(201).json({ success: true, data: user });
});

// @DESCRIPTION Update user profile, optionally including a new avatar upload
// @ROUTE       PUT /api/v1/auth/me or POST /api/v1/auth/me/avatar
// @ACCESS      Authenticated (verified account)
const updateMe = asyncHandler(async (req, res) => {
  const { name, email, phone } = req.body;
  const user = await User.findById(req.user._id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  // Email is the recovery credential. Do not let a session replace it without
  // proof of control of the existing address. A verified change flow is separate.
  if (
    email !== undefined &&
    (typeof email !== "string" || email.trim().toLowerCase() !== user.email)
  ) {
    res.status(400);
    throw new Error("Email changes require verification. Contact support for assistance.");
  }
  const changes = [];
  const fields = { name, phone };
  Object.keys(fields).forEach((key) => {
    if (fields[key] !== undefined && user[key] !== fields[key]) {
      changes.push({
        field: key,
        from: user[key] || "-",
        to: fields[key],
      });
      user[key] = fields[key];
    }
  });

  const previousAvatarPublicId = user.avatarPublicId;
  let newlyUploadedAvatar = null;

  if (req.file) {
    changes.push({
      field: "avatar",
      from: user.avatar ? "current photo" : "none",
      to: "new photo",
    });
    // Upload first; do not destroy the user's current image before the new one
    // has uploaded and the database has accepted the replacement.
    newlyUploadedAvatar = await uploadAvatarToCloudinary(req.file.buffer);
    user.avatar = newlyUploadedAvatar.url;
    user.avatarPublicId = newlyUploadedAvatar.publicId;
  }

  try {
    await user.save();
  } catch (error) {
    // If MongoDB rejects the update, best-effort cleanup of the newly uploaded
    // asset prevents a permanent orphan in Cloudinary. Keep the old avatar.
    if (newlyUploadedAvatar?.publicId) {
      try {
        await deleteFromCloudinary(newlyUploadedAvatar.publicId);
      } catch (cleanupError) {
        console.error(
          "Could not clean up an avatar after a failed user save:",
          cleanupError.message,
        );
      }
    }
    throw error;
  }

  if (changes.length > 0) {
    const fieldNames = changes.map((c) => c.field).join(", ");
    req.activity = {
      action: "profile.updated",
      entity: "user",
      entityId: user._id,
      entityName: user.name,
      actionType: "update",
      changes,
      description: `${user.name} updated their ${fieldNames}`,
    };
  }

  // Only remove the previous asset after the user's new avatar is safely saved.
  // A Cloudinary cleanup problem should not make a successful profile update
  // appear to have failed; log it for later cleanup instead.
  if (
    newlyUploadedAvatar?.publicId &&
    previousAvatarPublicId &&
    previousAvatarPublicId !== newlyUploadedAvatar.publicId
  ) {
    try {
      await deleteFromCloudinary(previousAvatarPublicId);
    } catch (cleanupError) {
      console.error("Could not delete the previous avatar from Cloudinary:", cleanupError.message);
    }
  }

  res.json({ success: true, data: user });
});

// @DESCRIPTION Delete the authenticated user's profile picture
// @ROUTE       DELETE /api/v1/auth/me/avatar
// @ACCESS      Authenticated (verified account)
const deleteAvatar = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  const previousPublicId = user.avatarPublicId;

  // Delete the Cloudinary asset first. If Cloudinary reports a real failure, do
  // not clear MongoDB; the current avatar remains visible and the user can retry.
  if (previousPublicId) {
    try {
      await deleteFromCloudinary(previousPublicId);
    } catch (error) {
      console.error("Could not delete avatar from Cloudinary:", error.message);
      res.status(502);
      throw new Error(
        "Could not delete the profile photo from storage. Your profile was not changed.",
      );
    }
  }

  user.avatar = "";
  user.avatarPublicId = "";
  await user.save();

  res.json({ success: true, data: user });
});

// @DESCRIPTION Remove a shipping address
// @ROUTE       DELETE /api/v1/auth/me/addresses/:addressId
// @ACCESS      Authenticated (verified account)
const deleteAddress = asyncHandler(async (req, res) => {
  const { addressId } = req.params;
  const user = await User.findById(req.user._id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  if (!user.addresses) {
    return res.status(404).json({ success: false, message: "No addresses found" });
  }

  const index = user.addresses.findIndex((address) => address._id.toString() === addressId);
  if (index === -1) {
    res.status(404);
    throw new Error("Address not found");
  }

  user.addresses.splice(index, 1);
  await user.save();

  res.json({ success: true, data: user });
});

// @DESCRIPTION Update an existing shipping address
// @ROUTE       PUT /api/v1/auth/me/addresses/:addressId
// @ACCESS      Authenticated (verified account)
const updateAddress = asyncHandler(async (req, res) => {
  const { addressId } = req.params;
  const { label, name, phone, line1, line2, city, state, isDefault } = req.body;
  const user = await User.findById(req.user._id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  if (!user.addresses) {
    return res.status(404).json({ success: false, message: "No addresses found" });
  }

  const address = user.addresses.find((a) => a._id.toString() === addressId);
  if (!address) {
    res.status(404);
    throw new Error("Address not found");
  }

  if (isDefault) {
    user.addresses.forEach((a) => (a.isDefault = false));
  }

  address.label = label || address.label;
  address.name = name || address.name;
  address.phone = phone || address.phone;
  address.line1 = line1 || address.line1;
  address.line2 = line2 !== undefined ? line2 : address.line2;
  address.city = city || address.city;
  address.state = state || address.state;
  address.isDefault = isDefault || false;

  await user.save();
  res.json({ success: true, data: user });
});

// @DESCRIPTION Set the default shipping address
// @ROUTE       PATCH /api/v1/auth/me/addresses/:addressId/default
// @ACCESS      Authenticated (verified account)
const setAddressDefault = asyncHandler(async (req, res) => {
  const { addressId } = req.params;
  const user = await User.findById(req.user._id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  if (!user.addresses) {
    return res.status(404).json({ success: false, message: "No addresses found" });
  }

  const address = user.addresses.find((a) => a._id.toString() === addressId);
  if (!address) {
    res.status(404);
    throw new Error("Address not found");
  }

  user.addresses.forEach((a) => (a.isDefault = false));
  address.isDefault = true;

  await user.save();
  res.json({ success: true, data: user });
});

export {
  register,
  login,
  logout,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  changePassword,
  googleCallback,
  getMe,
  getAvatarSource,
  updateMe,
  addAddress,
  deleteAvatar,
  deleteAddress,
  updateAddress,
  setAddressDefault,
};
