import https from "node:https";
import { expectedDomain, paystackTestOnly } from "../utils/paystackPolicy.js";

// ? Contact the fixed Paystack host with bounded response size and request timeout.
export const paystackRequest = ({ path, method = "GET", body }) =>
  new Promise((resolve, reject) => {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) return reject(new Error("Paystack is not configured."));
    if (paystackTestOnly() && expectedDomain(secret) !== "test") {
      return reject(
        new Error("Paystack test credentials are required. Live payments are disabled."),
      );
    }
    const request = https.request(
      {
        hostname: "api.paystack.co",
        port: 443,
        path,
        method,
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      },
      (response) => {
        let data = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          data += chunk;
          if (data.length > 2_000_000) request.destroy(new Error("Paystack response too large"));
        });
        response.on("error", reject);
        response.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            reject(new Error("Invalid Paystack response"));
          }
        });
      },
    );
    request.setTimeout(12_000, () => request.destroy(new Error("Paystack verification timed out")));
    request.on("error", reject);
    request.end(body ? JSON.stringify(body) : undefined);
  });
