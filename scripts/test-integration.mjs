import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import mongoose from "mongoose";

// Deliberately do not accept the application URI or inherit credentials from the shell.
const uri = "mongodb://127.0.0.1:27018/?replicaSet=nriju-test&directConnection=true";
const root = fileURLToPath(new URL("../", import.meta.url));
const suites = [
  ["RECOVERY_TEST_MONGO_URI", "accountRecoveryIntegration.test.js"],
  ["ADMIN_SECURITY_TEST_MONGO_URI", "adminSecurityIntegration.test.js"],
  ["CHECKOUT_TEST_MONGO_URI", "checkoutConcurrencyIntegration.test.js"],
  ["PAYMENT_TEST_MONGO_URI", "paymentLifecycleIntegration.test.js"],
  ["REFUND_TEST_MONGO_URI", "refundLifecycleIntegration.test.js"],
  ["FULFILMENT_TEST_MONGO_URI", "orderFulfilmentIntegration.test.js"],
];
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) =>
    [
      "PATH",
      "SYSTEMROOT",
      "WINDIR",
      "COMSPEC",
      "TEMP",
      "TMP",
      "TMPDIR",
      "PATHEXT",
      "HOME",
      "USERPROFILE",
    ].includes(key.toUpperCase()),
  ),
);
const cwd = mkdtempSync(path.join(tmpdir(), "nriju-integration-"));
try {
  await mongoose.connect(uri, {
    dbName: "nriju_integration_probe",
    serverSelectionTimeoutMS: 5000,
  });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (
    hello.setName !== "nriju-test" ||
    hello.isWritablePrimary !== true ||
    hello.hosts?.length !== 1 ||
    hello.hosts[0] !== "127.0.0.1:27018"
  ) {
    throw new Error("Expected the dedicated single-node test replica set on port 27018.");
  }
  await mongoose.disconnect();
  let passed = true;
  for (const [key, filename] of suites) {
    console.log(`\nRunning ${filename}`);
    // A blank temporary working directory prevents dotenv from loading the project's .env.
    const result = spawnSync(
      process.execPath,
      ["--test", path.join(root, "Backend", "tests", filename)],
      {
        cwd,
        env: { ...env, NODE_ENV: "test", [key]: uri },
        stdio: "inherit",
        timeout: 300_000,
      },
    );
    if (result.status !== 0 || result.error) {
      passed = false;
      if (result.error) console.error(`${filename}: ${result.error.code || result.error.name}`);
    }
  }
  process.exitCode = passed ? 0 : 1;
} catch (error) {
  console.error(
    "Integration test preflight failed. Start the dedicated local replica set as documented.",
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
  rmSync(cwd, { recursive: true, force: true });
}
