import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import mongoose from "mongoose";

const root = fileURLToPath(new URL("../", import.meta.url));
const version = "8.2.6";
const replicaName = "nriju-test";
// * Each suite receives only its own disposable replica-set URI.
const suites = [
  ["RECOVERY_TEST_MONGO_URI", "accountRecoveryIntegration.test.js"],
  ["ADMIN_SECURITY_TEST_MONGO_URI", "adminSecurityIntegration.test.js"],
  ["CHECKOUT_TEST_MONGO_URI", "checkoutConcurrencyIntegration.test.js"],
  ["PAYMENT_TEST_MONGO_URI", "paymentLifecycleIntegration.test.js"],
  ["REFUND_TEST_MONGO_URI", "refundLifecycleIntegration.test.js"],
  ["FULFILMENT_TEST_MONGO_URI", "orderFulfilmentIntegration.test.js"],
];

// ! Never inherit application credentials or dotenv configuration in test children.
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
// Ignore inherited MongoMemoryServer overrides and prohibit runtime downloads.
for (const key of Object.keys(process.env)) {
  if (key.toUpperCase().startsWith("MONGOMS_")) delete process.env[key];
}
process.env.MONGOMS_RUNTIME_DOWNLOAD = "false";
process.env.MONGOMS_DEBUG = "false";

let replica;
let cwd;
let child;
let interrupted = false;
let interruptCode = 130;

// ? Terminate the runner and its child processes on interruption or timeout.
function stopChild(proc) {
  if (!proc?.pid || proc.exitCode !== null || proc.signalCode !== null) return;
  if (process.platform === "win32") {
    // Stop Node's test worker as well as the test runner on Windows.
    const result = spawnSync("taskkill.exe", ["/PID", String(proc.pid), "/T", "/F"], {
      stdio: "ignore",
      env,
      timeout: 10_000,
    });
    if (result.status !== 0) proc.kill();
  } else {
    try {
      process.kill(-proc.pid, "SIGKILL");
    } catch {
      proc.kill("SIGKILL");
    }
  }
}

// ? Record interruption and stop the active suite.
function interrupt(signal) {
  if (interrupted) return;
  interrupted = true;
  interruptCode = signal === "SIGTERM" ? 143 : 130;
  console.log("\nInterrupted; stopping integration tests and cleaning up...");
  stopChild(child);
}
const onInt = () => interrupt("SIGINT");
const onTerm = () => interrupt("SIGTERM");
process.on("SIGINT", onInt);
process.on("SIGTERM", onTerm);

// ? Run one integration suite with a bounded lifetime.
function runSuite(key, filename, uri) {
  return new Promise((resolve) => {
    const proc = spawn(
      process.execPath,
      ["--test", path.join(root, "Backend", "tests", filename)],
      {
        cwd,
        env: { ...env, NODE_ENV: "test", [key]: uri },
        stdio: "inherit",
        detached: process.platform !== "win32",
      },
    );
    child = proc;
    let timedOut = false;
    let spawnError;
    const timer = setTimeout(() => {
      timedOut = true;
      console.error(`${filename}: exceeded the 300-second timeout.`);
      stopChild(proc);
    }, 300_000);
    proc.once("error", (error) => {
      spawnError = error;
    });
    proc.once("close", (code, signal) => {
      clearTimeout(timer);
      child = undefined;
      if (spawnError) console.error(`${filename}: ${spawnError.message}`);
      if (signal && !interrupted && !timedOut) console.error(`${filename}: ${signal}`);
      resolve(code === 0 && !spawnError && !timedOut && !interrupted);
    });
  });
}

try {
  cwd = mkdtempSync(path.join(tmpdir(), "nriju-integration-"));
  const { MongoMemoryReplSet } = await import("mongodb-memory-server");
  const cachedWindowsBinary = path.join(
    root,
    "node_modules",
    ".cache",
    "mongodb-memory-server",
    `mongod-x64-win32-${version}.exe`,
  );
  const binary = { version };
  if (process.platform === "win32" && existsSync(cachedWindowsBinary)) {
    binary.systemBinary = cachedWindowsBinary;
  }
  console.log(`Starting isolated MongoDB ${version} replica set (downloads disabled)...`);
  replica = new MongoMemoryReplSet({
    binary,
    replSet: { name: replicaName, count: 1, ip: "127.0.0.1", storageEngine: "wiredTiger" },
  });
  await replica.start();
  if (!interrupted) {
    const uri = replica.getUri();
    const address = new URL(uri);
    if (
      address.hostname !== "127.0.0.1" ||
      address.searchParams.get("replicaSet") !== replicaName
    ) {
      throw new Error("Refusing a non-local or unexpected MongoDB connection.");
    }
    await mongoose.connect(uri, {
      dbName: "nriju_integration_probe",
      serverSelectionTimeoutMS: 5000,
    });
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (
      hello.setName !== replicaName ||
      hello.isWritablePrimary !== true ||
      hello.hosts?.length !== 1 ||
      hello.hosts[0] !== address.host
    ) {
      throw new Error("Expected the newly created single-node local test replica set.");
    }
    await mongoose.disconnect();
    console.log(`Replica set ready: ${uri}`);
    let passed = 0;
    for (const [key, filename] of suites) {
      if (interrupted) break;
      console.log(`\nRunning ${filename}`);
      if (await runSuite(key, filename, uri)) passed++;
    }
    console.log(`\nIntegration suites passed: ${passed}/${suites.length}`);
    process.exitCode = passed === suites.length ? 0 : 1;
  }
} catch (error) {
  console.error(`Integration runner failed: ${error.message}`);
  console.error(
    "The runner requires a cached MongoDB 8.2.6 binary; automatic downloads are disabled.",
  );
  process.exitCode = 1;
} finally {
  for (const [label, cleanup] of [
    ["Mongoose disconnect", () => mongoose.disconnect()],
    [
      "Replica set shutdown",
      async () => {
        if (replica) await replica.stop({ doCleanup: true, force: true });
      },
    ],
    [
      "Temporary directory removal",
      () => {
        if (cwd) rmSync(cwd, { recursive: true, force: true });
      },
    ],
  ]) {
    try {
      await cleanup();
    } catch (error) {
      console.error(`${label} failed: ${error.message}`);
      process.exitCode = 1;
    }
  }
  process.removeListener("SIGINT", onInt);
  process.removeListener("SIGTERM", onTerm);
  if (interrupted) process.exitCode = interruptCode;
  console.log("Integration runner cleanup finished.");
}
