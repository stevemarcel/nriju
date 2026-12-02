import crypto from "crypto";

// ? Generate a random hexadecimal secret for email verification or password reset.
export const generateToken = () => crypto.randomBytes(32).toString("hex");
