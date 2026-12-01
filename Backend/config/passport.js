import crypto from "crypto";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import User from "../models/User.js";
import { normalizeEmail, validEmail } from "../utils/authSecurity.js";
import { downloadBufferFromUrl, uploadAvatarToCloudinary } from "../utils/cloudinaryUtils.js";

// Google users authenticate via OAuth, not a password. A random value keeps
// the required password field satisfied without exposing a usable credential;
// anyone trying email/password login on a Google account gets a normal
// "Invalid email or password" rather than a model validation error.
const randomPassword = () => crypto.randomBytes(32).toString("hex");

passport.use(
  new GoogleStrategy(
    {
      state: true,
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: `${process.env.CLIENT_URL?.replace(/\/$/, "")}/api/v1/auth/google/callback`,
    },
    async (_accessToken, _refreshToken, profile, done) => {
      try {
        const email = normalizeEmail(profile.emails?.[0]?.value);
        const claims = profile._json || {};
        // Passport obtains this profile directly from Google's authenticated UserInfo endpoint.
        const verified = claims.email_verified === true || claims.verified_email === true;
        if (!profile.id || !validEmail(email) || !verified) return done(null, false);
        const authoritative =
          email.endsWith("@gmail.com") ||
          (typeof claims.hd === "string" && claims.hd.toLowerCase() === email.split("@")[1]);
        let user = await User.findOne({ googleId: profile.id });
        if (user) return done(null, user.isActive ? user : false);
        // Never silently link an existing local account, even when Google says the email is verified.
        if (await User.exists({ email })) return done(null, false);

        // Case 3: brand-new Google signup
        // Download and upload the Google photo server-side so it lands in
        // Cloudinary with a proper publicId — required for the crop editor.
        let avatarPublicId = "";
        let avatarUrl = "";
        if (profile.photos?.[0]?.value) {
          try {
            const { buffer } = await downloadBufferFromUrl(profile.photos[0].value);
            const uploaded = await uploadAvatarToCloudinary(buffer);
            avatarUrl = uploaded.url;
            avatarPublicId = uploaded.publicId;
          } catch (uploadError) {
            console.warn(
              "Could not upload Google avatar to Cloudinary, falling back to Google URL:",
              uploadError.message,
            );
            avatarUrl = profile.photos[0].value;
          }
        }

        user = await User.create({
          googleId: profile.id,
          name: profile.displayName,
          email,
          avatar: avatarUrl,
          avatarPublicId,
          isVerified: authoritative,
          password: randomPassword(),
          passwordConfigured: false,
        });

        done(null, user);
      } catch (error) {
        if (error.code === 11000) return done(null, false);
        done(error, null);
      }
    },
  ),
);

passport.serializeUser((user, done) => done(null, user._id));
passport.deserializeUser(async (id, done) => {
  try {
    const user = await User.findById(id).select("-password");
    done(null, user);
  } catch (error) {
    done(error, null);
  }
});
