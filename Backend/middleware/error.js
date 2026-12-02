// ? Forward an unmatched route to the centralized error handler.
const notFound = (req, res, next) => {
  const error = new Error(`Not Found - ${req.originalUrl}`);
  res.status(404);
  next(error);
};

// ? Return safe client errors without exposing database internals or stack traces.
// ! Express identifies error middleware by its four positional parameters.
const errorHandler = (err, _req, res, _next) => {
  // Mongoose duplicate key
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0];

    const messages = {
      email: "An account with this email address already exists.",
      phone: "This phone number is already registered.",
      slug: "An item with this name already exists.",
      code: "This code is already in use.",
      orderNumber: "This order reference is already in use.",
      role: "Only one Super Admin account is permitted.",
      paystackRef:
        "A payment with this reference already exists. Please check the payment record before continuing.",
    };

    // Keep technical details on the server.
    if (process.env.NODE_ENV === "development") {
      console.error("[Database conflict]", err);
    }

    // A missing Paystack reference is an internal database issue.
    if (field === "paystackRef" && err.keyValue?.paystackRef == null) {
      return res.status(500).json({
        success: false,
        code: "PAYMENT_RECORD_FAILED",
        message:
          "We couldn't record the payment at this time. Please contact an administrator before completing the pickup.",
      });
    }

    return res.status(409).json({
      success: false,
      code: "DUPLICATE_RECORD",
      message:
        messages[field] ||
        "A matching record already exists. Please review your information and try again.",
    });
  }

  // Mongoose CastError (invalid ObjectId)
  if (err.name === "CastError") {
    if (process.env.NODE_ENV === "development") {
      console.error("[Invalid database value]", err);
    }

    return res.status(400).json({
      success: false,
      code: "INVALID_REQUEST",
      message: "The information provided is invalid. Please check and try again.",
    });
  }

  // Mongoose validation error
  if (err.name === "ValidationError") {
    const errors = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ success: false, message: "Validation failed", errors });
  }

  const declaredStatus = Number(err.statusCode || err.status);
  const status =
    res.statusCode && res.statusCode !== 200
      ? res.statusCode
      : Number.isInteger(declaredStatus) && declaredStatus >= 400 && declaredStatus < 600
        ? declaredStatus
        : 500;

  res.status(status).json({
    success: false,
    message: status === 500 ? "Something went wrong. Please try again." : err.message,
    ...(status !== 500 && err.details ? { details: err.details } : {}),
  });
};

export { notFound, errorHandler };
