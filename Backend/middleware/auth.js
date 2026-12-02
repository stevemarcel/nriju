import asyncHandler from "express-async-handler";
import jwt from "jsonwebtoken";
import { hashToken } from "../utils/authSecurity.js";
import RevokedSession from "../models/RevokedSession.js";
import User from "../models/User.js";

// ? Authenticate a session, optionally allowing an unverified email address.
// ! Prefer the HttpOnly cookie; accept an Authorization header as a fallback.
const authenticate = (allowUnverified = false) =>
  asyncHandler(async (req, res, next) => {
    const token = req.cookies?.jwt || req.headers.authorization?.split(" ")[1];

    if (!token) {
      res.status(401);
      throw new Error("Please log in to continue");
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      res.status(401);
      throw new Error("Your session has expired. Please log in again");
    }

    if (await RevokedSession.exists({ digest: hashToken(token) })) {
      res.status(401);
      throw new Error("Your session has ended. Please log in again");
    }
    const user = await User.findById(decoded.userId).select("-password");
    if (!user) {
      res.status(401);
      throw new Error("User account not found");
    }
    if (!user.isActive) {
      res.status(401);
      throw new Error("Account is no longer active");
    }

    if ((decoded.sessionVersion ?? 0) !== (user.sessionVersion ?? 0)) {
      res.status(401);
      throw new Error("Your session has expired. Please log in again");
    }

    if (!allowUnverified && !user.isVerified) {
      res.status(403);
      return res.json({
        success: false,
        code: "EMAIL_VERIFICATION_REQUIRED",
        message: "Verify your email to continue.",
      });
    }
    req.user = user;
    req.authSessionId = hashToken(token);
    next();
  });

// * Authentication policies for verified-only and unverified account routes.
const auth = authenticate();
const authUnverified = authenticate(true);

// ? Require enrolled authenticators for administrative staff.
export const requireStaffEnrollment = (req, res, next) => {
  if (["admin", "superAdmin"].includes(req.user?.role) && req.user.staffAuthenticatorReady !== true)
    return res.status(403).json({
      success: false,
      code: "STAFF_AUTHENTICATOR_REQUIRED",
      message: "Set up your staff authenticator to continue.",
    });
  next();
};

// ? Require an administrative role and staff authenticator enrollment.
const admin = asyncHandler(async (req, res, next) => {
  if (!req.user || (req.user.role !== "admin" && req.user.role !== "superAdmin")) {
    res.status(403);
    throw new Error("Access denied - admin role required");
  }
  return requireStaffEnrollment(req, res, next);
});

// ? Require the Super Admin role and staff authenticator enrollment.
const superAdmin = asyncHandler(async (req, res, next) => {
  if (!req.user || req.user.role !== "superAdmin") {
    res.status(403);
    throw new Error("Access denied - super admin role required");
  }
  return requireStaffEnrollment(req, res, next);
});

// ? Restrict the route to courier accounts.
const courier = asyncHandler(async (req, res, next) => {
  if (!req.user || req.user.role !== "courier") {
    res.status(403);
    throw new Error("Access denied: courier role required");
  }
  next();
});

export { auth, authUnverified, admin, superAdmin, courier };
