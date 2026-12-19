import expressSession from "express-session";
import MongoStore from "connect-mongo";
import mongoose from "mongoose";

// * Keep the existing OAuth cookie lifetime and use a dedicated collection in the same database.
const SESSION_TTL_SECONDS = 24 * 60 * 60;
const SESSION_COLLECTION = "oauth_sessions";

// ? Initialize a persistent OAuth session middleware using the established database connection.
const createOAuthSession = async () => {
  const connection = mongoose.connection;
  if (connection.readyState !== 1 || !connection.db) {
    throw new Error("MongoDB must be connected before initializing OAuth sessions.");
  }

  // ! Await the TTL index before serving requests; no additional connection or cleanup worker.
  await connection.db
    .collection(SESSION_COLLECTION)
    .createIndex({ expires: 1 }, { expireAfterSeconds: 0 });

  const store = MongoStore.create({
    client: connection.getClient(),
    dbName: connection.name,
    collectionName: SESSION_COLLECTION,
    ttl: SESSION_TTL_SECONDS,
    autoRemove: "disabled",
  });

  return expressSession({
    store,
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: SESSION_TTL_SECONDS * 1000,
    },
  });
};

export { createOAuthSession };
