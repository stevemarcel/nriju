import "dotenv/config";
import mongoose from "mongoose";

// ? Connect to the configured database and fail startup if it is unavailable.
const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      ...(process.env.MONGO_DB_NAME ? { dbName: process.env.MONGO_DB_NAME } : {}),
    });
    console.log(`MongoDB Connected: ${conn.connection.host}`.green);
  } catch (error) {
    console.error(`Error: ${error.message}`.red.underline.bold);
    process.exit(1);
  }
};

export default connectDB;
