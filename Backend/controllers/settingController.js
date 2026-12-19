import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import Setting from "../models/Setting.js";

// * Setting keys that require non-negative integer values.
const NON_NEGATIVE_INTEGER_KEYS = new Set([
  "delivery_fee_own",
  "delivery_fee_thirdparty",
  "delivery_fee_increment_per_5000",
  "pay_on_delivery_max_order_kobo",
]);

// ? Validate and normalize a setting according to its key.
const normalizeSettingValue = (key, value) => {
  if (["delivery_states_own", "delivery_states_thirdparty"].includes(key)) {
    if (typeof value !== "string" || value.length > 2000) {
      const error = new Error("Enter a comma-separated list of supported states.");
      error.status = 400;
      throw error;
    }
    return value
      .split(",")
      .map((state) => state.trim())
      .filter(Boolean)
      .join(", ");
  }
  if (NON_NEGATIVE_INTEGER_KEYS.has(key)) {
    if (!Number.isSafeInteger(value) || value < 0) {
      const error = new Error(`${key} must be a non-negative integer in kobo.`);
      error.status = 400;
      throw error;
    }
  }
  if (key === "vat_rate_basis_points") {
    if (!Number.isSafeInteger(value) || value < 0 || value > 10000) {
      const error = new Error("VAT rate must be between 0% and 100%.");
      error.status = 400;
      throw error;
    }
  }
  if (["pay_on_delivery_enabled", "pickup_available"].includes(key) && typeof value !== "boolean") {
    const error = new Error(`${key} must be true or false.`);
    error.status = 400;
    throw error;
  }
  if (
    key === "handoff_otp_expiry_minutes" &&
    (!Number.isSafeInteger(value) || value < 15 || value > 1440)
  ) {
    const error = new Error("Handoff code lifetime must be between 15 and 1440 minutes.");
    error.status = 400;
    throw error;
  }
  return value;
};

// @DESCRIPTION Get public settings (delivery fees, business info)
// @ROUTE       GET /api/v1/settings/public
// @ACCESS      Public
const getPublicSettings = asyncHandler(async (_req, res) => {
  const keys = [
    "business_name",
    "business_phone",
    "business_email",
    "business_address",
    "delivery_states_own",
    "delivery_states_thirdparty",
    "delivery_fee_own",
    "delivery_fee_thirdparty",
    "delivery_fee_increment_per_5000",
    "vat_rate_basis_points",
    "pay_on_delivery_enabled",
    "pay_on_delivery_max_order_kobo",
    "pickup_available",
    "whatsapp_number",
    "instagram_handle",
    "facebook_page",
    "opening_hours",
    "return_policy",
    "privacy_policy",
    "terms_and_conditions",
  ];

  const settings = await Setting.find({ key: { $in: keys } });
  const result = {};
  settings.forEach((s) => {
    result[s.key] = s.value;
  });

  res.json({ success: true, data: result });
});

// @DESCRIPTION Get all settings (admin)
// @ROUTE       GET /api/v1/settings
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const getSettings = asyncHandler(async (_req, res) => {
  const settings = await Setting.find().sort("key");
  res.json({ success: true, data: settings });
});

// @DESCRIPTION Update a setting (admin)
// @ROUTE       PUT /api/v1/settings/:key
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const updateSetting = asyncHandler(async (req, res) => {
  const { key } = req.params;
  const value = normalizeSettingValue(key, req.body.value);

  const setting = await Setting.findOneAndUpdate(
    { key },
    { $set: { value } },
    { upsert: true, returnDocument: "after", runValidators: true },
  );

  res.json({ success: true, data: setting });
});

// @DESCRIPTION Update multiple settings at once (admin)
// @ROUTE       PUT /api/v1/settings
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const updateSettings = asyncHandler(async (req, res) => {
  const updates = req.body;
  if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
    res.status(400);
    throw new Error("Provide a settings object.");
  }
  const entries = Object.entries(updates).map(([key, value]) => [
    key,
    normalizeSettingValue(key, value),
  ]);
  const session = await mongoose.startSession();
  let updated;
  try {
    await session.withTransaction(async () => {
      updated = [];
      for (const [key, value] of entries.sort(([a], [b]) => a.localeCompare(b))) {
        updated.push(
          await Setting.findOneAndUpdate(
            { key },
            { $set: { value } },
            { upsert: true, returnDocument: "after", runValidators: true, session },
          ),
        );
      }
    });
  } finally {
    await session.endSession();
  }

  res.json({ success: true, data: updated });
});

export { getPublicSettings, getSettings, updateSetting, updateSettings };
