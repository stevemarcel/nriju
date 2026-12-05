import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose from "mongoose";
import { chromium } from "playwright-core";
import { createBrowserAcceptanceFixtures } from "./fixtures.mjs";
import { runReleaseSuite } from "./release.mjs";
import { VIEWPORTS, runSmokeSuite } from "./smoke.mjs";

// * Repository and acceptance runtime paths.
const root = fileURLToPath(new URL("../../", import.meta.url));
const networkGuard = fileURLToPath(new URL("./network-guard.mjs", import.meta.url));
const mongoVersion = "8.2.6";
const replicaName = "nriju-browser-acceptance";
const supportedGroups = ["release", "smoke"];
const systemEnvironmentKeys = [
  "APPDATA",
  "COMSPEC",
  "HOME",
  "LOCALAPPDATA",
  "NUMBER_OF_PROCESSORS",
  "PATH",
  "PATHEXT",
  "PROCESSOR_ARCHITECTURE",
  "PROGRAMDATA",
  "SYSTEMDRIVE",
  "SYSTEMROOT",
  "TEMP",
  "TMP",
  "TMPDIR",
  "USERPROFILE",
  "WINDIR",
];

// * Mutable resources owned exclusively by this acceptance run.
const runtime = {
  artifactDirectory: null,
  backend: null,
  backendPort: null,
  backendUrl: null,
  baseUrl: null,
  browser: null,
  databaseName: null,
  fixtures: null,
  frontend: null,
  frontendPort: null,
  frontendUrl: null,
  mongoUri: null,
  replica: null,
  temporaryDirectory: null,
};

let cleanupPromise;
let interruptedSignal;

// ? Parse the small command-line surface without introducing another framework.
const parseArguments = () => {
  const args = process.argv.slice(2);
  const options = {
    externalBaseUrl: process.env.NRIJU_ACCEPTANCE_EXTERNAL_BASE_URL || "",
    externalAccessVerified: process.env.NRIJU_ACCEPTANCE_EXTERNAL_ACCESS_VERIFIED === "1",
    group: "release",
    headed: false,
    viewportNames: Object.keys(VIEWPORTS),
  };

  for (const argument of args) {
    if (argument === "--headed") options.headed = true;
    else if (argument.startsWith("--group=")) options.group = argument.slice("--group=".length);
    else if (argument.startsWith("--viewport=")) {
      options.viewportNames = argument.slice("--viewport=".length).split(",").filter(Boolean);
    } else if (!argument.startsWith("--")) options.group = argument;
    else throw new Error(`Unknown browser acceptance argument: ${argument}`);
  }

  if (!supportedGroups.includes(options.group)) {
    throw new Error(
      `Unknown group "${options.group}". Available groups: ${supportedGroups.join(", ")}`,
    );
  }
  if (options.externalBaseUrl) {
    if (!options.externalAccessVerified) {
      throw new Error(
        "External acceptance requires an explicit access-restriction verification flag.",
      );
    }
    throw new Error(
      "Browser acceptance refuses external URLs because it creates synthetic privileged accounts.",
    );
  }
  for (const viewportName of options.viewportNames) {
    if (!VIEWPORTS[viewportName]) {
      throw new Error(
        `Unknown viewport "${viewportName}". Available viewports: ${Object.keys(VIEWPORTS).join(", ")}`,
      );
    }
  }
  if (!options.viewportNames.length) throw new Error("Select at least one acceptance viewport.");
  return options;
};

// ? Return only the operating-system values required to launch local child processes.
const systemEnvironment = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      systemEnvironmentKeys.includes(key.toUpperCase()),
    ),
  );

// ? Check whether a fixed application port can be bound on loopback.
const portAvailable = (port) =>
  new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen({ host: "127.0.0.1", port, exclusive: true }, () =>
      server.close(() => resolve(true)),
    );
  });

// ? Allocate an ephemeral loopback port without using a public or tunnel-forwarded default.
const allocatePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once("error", reject);
    server.listen({ host: "127.0.0.1", port: 0, exclusive: true }, () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : null;
      server.close((error) => {
        if (error) reject(error);
        else if (!port) reject(new Error("Could not allocate a loopback port."));
        else resolve(port);
      });
    });
  });

// ? Fail before startup instead of attaching to or terminating an unrelated application.
const assertPortsAvailable = async (ports) => {
  for (const port of ports) {
    if (!(await portAvailable(port))) {
      throw new Error(`Required loopback port ${port} is already in use.`);
    }
  }
};

// ? Start one owned Node child and capture its output without passing secrets to the shell.
const spawnLogged = ({ name, args, env, logPath }) => {
  const log = createWriteStream(logPath, { flags: "w" });
  const child = spawn(process.execPath, args, {
    cwd: root,
    env,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  child.stdout.on("data", (chunk) => log.write(chunk));
  child.stderr.on("data", (chunk) => log.write(chunk));
  child.once("error", (error) => log.write(`${name} spawn error: ${error.message}\n`));
  child.once("close", () => log.end());
  return child;
};

// ? Wait for an owned child to exit within a bounded time.
const waitForExit = (child, timeoutMs) =>
  new Promise((resolve) => {
    if (!child || child.exitCode !== null || child.signalCode !== null) return resolve(true);
    const timer = setTimeout(() => resolve(false), timeoutMs);
    child.once("close", () => {
      clearTimeout(timer);
      resolve(true);
    });
  });

// ? Stop only the exact process tree created by this runner.
const stopChild = async (child) => {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGTERM");
  if (await waitForExit(child, 5_000)) return;

  if (process.platform === "win32") {
    spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
      env: systemEnvironment(),
      timeout: 10_000,
      windowsHide: true,
    });
  } else {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
  await waitForExit(child, 5_000);
};

// ? Poll a local readiness endpoint while ensuring its child remains alive.
const waitForReadiness = async ({ child, url, validate, label, timeoutMs = 30_000 }) => {
  const deadline = Date.now() + timeoutMs;
  let lastFailure = "No response received.";
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`${label} exited before readiness.`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_500) });
      const body = await response.text();
      if (response.ok && validate(body)) return;
      lastFailure = `HTTP ${response.status} or readiness content mismatch.`;
    } catch (error) {
      lastFailure = error.message;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`${label} did not become ready within ${timeoutMs}ms: ${lastFailure}`);
};

// ? Return the exact cached MongoDB binary required by the acceptance policy.
const cachedMongoBinary = () => {
  if (process.platform !== "win32") return null;
  const binaryPath = path.join(
    root,
    "node_modules",
    ".cache",
    "mongodb-memory-server",
    `mongod-x64-win32-${mongoVersion}.exe`,
  );
  if (!existsSync(binaryPath)) {
    throw new Error(`Cached MongoDB ${mongoVersion} binary is missing.`);
  }
  return binaryPath;
};

// ? Start and independently verify a newly created loopback replica set.
const startReplicaSet = async () => {
  process.env.MONGOMS_RUNTIME_DOWNLOAD = "false";
  process.env.MONGOMS_DEBUG = "false";
  const { MongoMemoryReplSet } = await import("mongodb-memory-server");
  const systemBinary = cachedMongoBinary();
  const binary = { version: mongoVersion, ...(systemBinary ? { systemBinary } : {}) };
  const replica = new MongoMemoryReplSet({
    binary,
    replSet: { name: replicaName, count: 1, ip: "127.0.0.1", storageEngine: "wiredTiger" },
  });
  await replica.start();
  const uri = replica.getUri();
  const address = new URL(uri);
  if (address.hostname !== "127.0.0.1" || address.searchParams.get("replicaSet") !== replicaName) {
    await replica.stop({ doCleanup: true, force: true });
    throw new Error("Refusing an unexpected or non-loopback acceptance database.");
  }

  await mongoose.connect(uri, {
    dbName: "nriju_browser_acceptance_probe",
    serverSelectionTimeoutMS: 5_000,
  });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  await mongoose.disconnect();
  if (
    hello.setName !== replicaName ||
    hello.isWritablePrimary !== true ||
    hello.hosts?.length !== 1 ||
    hello.hosts[0] !== address.host
  ) {
    await replica.stop({ doCleanup: true, force: true });
    throw new Error("Acceptance database is not the expected isolated single-node replica set.");
  }
  return { replica, uri };
};

// ? Construct a sanitized child environment with every application value explicitly overridden.
const applicationEnvironment = ({
  mongoUri,
  databaseName,
  encryptionKey,
  handoffSecret,
  runId,
  backendUrl,
  baseUrl,
  backendPort,
}) => ({
  ...systemEnvironment(),
  ACCOUNT_RECOVERY_ENABLED: "false",
  ACCOUNT_RECOVERY_STAFF_TOTP_SECRETS: "{}",
  BREVO_API_KEY: "",
  CLIENT_URL: baseUrl,
  CLOUDINARY_API_KEY: "",
  CLOUDINARY_API_SECRET: "",
  CLOUDINARY_CLOUD_NAME: "",
  EMAIL_FROM: "browser-qa@example.test",
  EMAIL_FROM_NAME: "Nriju Browser QA",
  GOOGLE_CLIENT_ID: "browser-acceptance-disabled.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "browser-acceptance-disabled",
  HANDOFF_OTP_SECRET: handoffSecret,
  JWT_SECRET: randomBytes(32).toString("hex"),
  MONGO_DB_NAME: databaseName,
  MONGO_URI: mongoUri,
  MONGOMS_RUNTIME_DOWNLOAD: "false",
  NRIJU_ACCEPTANCE_API_TARGET: backendUrl,
  NRIJU_BROWSER_ACCEPTANCE: "1",
  NRIJU_BROWSER_ACCEPTANCE_RUN_ID: runId,
  NODE_ENV: "test",
  PAYSTACK_PUBLIC_KEY: "",
  PAYSTACK_SECRET_KEY: "",
  PORT: String(backendPort),
  RECEIPT_CHROMIUM_EXECUTABLE_PATH: chromium.executablePath(),
  SALT: "10",
  SESSION_SECRET: randomBytes(32).toString("hex"),
  STAFF_AUTHENTICATOR_ENCRYPTION_KEY: encryptionKey,
  TRUSTED_CLIENT_ORIGINS: "",
  TRUST_PROXY: "0",
});

// ? Refuse to drop any database not created by this exact runner naming policy.
const dropAcceptanceDatabase = async () => {
  if (!runtime.mongoUri || !runtime.databaseName) return { dropped: false, absent: true };
  assert.match(runtime.databaseName, /^nriju_browser_[a-f0-9]{16}$/);
  await mongoose.connect(runtime.mongoUri, {
    dbName: runtime.databaseName,
    serverSelectionTimeoutMS: 5_000,
  });
  try {
    await mongoose.connection.dropDatabase();
    const listing = await mongoose.connection.db.admin().listDatabases({ nameOnly: true });
    const remains = listing.databases.some(({ name }) => name === runtime.databaseName);
    if (remains) throw new Error("Disposable browser database still exists after cleanup.");
    return { dropped: true, absent: true };
  } finally {
    await mongoose.disconnect();
  }
};

// ? Remove only the temporary directory allocated by mkdtemp for this run.
const removeTemporaryDirectory = () => {
  if (!runtime.temporaryDirectory) return true;
  const resolved = path.resolve(runtime.temporaryDirectory);
  const allowedParent = path.resolve(tmpdir());
  if (
    path.dirname(resolved) !== allowedParent ||
    !path.basename(resolved).startsWith("nriju-browser-")
  ) {
    throw new Error("Refusing to remove an unexpected temporary directory.");
  }
  rmSync(resolved, { recursive: true, force: true });
  return !existsSync(resolved);
};

// ? Close all owned resources and verify the application ports are released.
const cleanupEnvironment = () => {
  if (cleanupPromise) return cleanupPromise;
  cleanupPromise = (async () => {
    const cleanup = {
      browserClosed: false,
      frontendStopped: false,
      backendStopped: false,
      databaseDropped: false,
      replicaStopped: false,
      temporaryDirectoryRemoved: false,
      portsReleased: false,
    };
    const errors = [];

    try {
      await runtime.browser?.close();
      cleanup.browserClosed = true;
    } catch (error) {
      errors.push(`Browser close: ${error.message}`);
    }
    try {
      await stopChild(runtime.frontend);
      cleanup.frontendStopped =
        !runtime.frontend ||
        runtime.frontend.exitCode !== null ||
        runtime.frontend.signalCode !== null;
    } catch (error) {
      errors.push(`Frontend stop: ${error.message}`);
    }
    try {
      await stopChild(runtime.backend);
      cleanup.backendStopped =
        !runtime.backend ||
        runtime.backend.exitCode !== null ||
        runtime.backend.signalCode !== null;
    } catch (error) {
      errors.push(`Backend stop: ${error.message}`);
    }
    try {
      const database = await dropAcceptanceDatabase();
      cleanup.databaseDropped = database.absent;
    } catch (error) {
      errors.push(`Database cleanup: ${error.message}`);
    }
    try {
      if (runtime.replica) await runtime.replica.stop({ doCleanup: true, force: true });
      cleanup.replicaStopped = true;
    } catch (error) {
      errors.push(`Replica set stop: ${error.message}`);
    }
    try {
      cleanup.temporaryDirectoryRemoved = removeTemporaryDirectory();
    } catch (error) {
      errors.push(`Temporary directory cleanup: ${error.message}`);
    }
    try {
      cleanup.portsReleased =
        (!runtime.backendPort || (await portAvailable(runtime.backendPort))) &&
        (!runtime.frontendPort || (await portAvailable(runtime.frontendPort)));
      if (!cleanup.portsReleased) errors.push("Application ports remain in use after cleanup.");
    } catch (error) {
      errors.push(`Port verification: ${error.message}`);
    }

    cleanup.errors = errors;
    return cleanup;
  })();
  return cleanupPromise;
};

// ? Keep a short tail available for a failure message without exposing environment values.
const logTail = (logPath) => {
  try {
    return readFileSync(logPath, "utf8").split(/\r?\n/).slice(-20).join("\n");
  } catch {
    return "Log unavailable.";
  }
};

// ? Execute isolated browser acceptance and write a credential-free result artifact.
const main = async () => {
  const options = parseArguments();
  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`;
  runtime.artifactDirectory = path.join(root, "artifacts", "browser-acceptance", runId);
  runtime.temporaryDirectory = mkdtempSync(path.join(tmpdir(), "nriju-browser-"));
  mkdirSync(runtime.artifactDirectory, { recursive: true });
  const resultPath = path.join(runtime.artifactDirectory, "results.json");
  const backendLog = path.join(runtime.artifactDirectory, "backend.log");
  const frontendLog = path.join(runtime.artifactDirectory, "frontend.log");
  const result = {
    runId,
    group: options.group,
    headed: options.headed,
    viewports: options.viewportNames,
    status: "FAIL",
    startedAt: new Date().toISOString(),
    cases: [],
    fixtureSummary: null,
    isolation: {
      mongoVersion,
      replicaName,
      loopbackOnly: true,
      runtimeDownloadsDisabled: true,
      externalApplicationNetworkDisabled: true,
      externalBrowserNetworkDisabled: true,
      inheritedApplicationEnvironment: false,
    },
  };

  try {
    runtime.backendPort = await allocatePort();
    runtime.frontendPort = await allocatePort();
    if (runtime.frontendPort === runtime.backendPort) runtime.frontendPort = await allocatePort();
    await assertPortsAvailable([runtime.backendPort, runtime.frontendPort]);
    runtime.backendUrl = `http://127.0.0.1:${runtime.backendPort}`;
    runtime.baseUrl = `http://localhost:${runtime.frontendPort}`;
    runtime.frontendUrl = `http://127.0.0.1:${runtime.frontendPort}`;
    result.isolation.applicationOrigin = "localhost-ephemeral";
    result.isolation.publicTunnelUsed = false;
    result.isolation.backendPort = runtime.backendPort;
    result.isolation.frontendPort = runtime.frontendPort;
    const database = await startReplicaSet();
    runtime.replica = database.replica;
    runtime.mongoUri = database.uri;
    runtime.databaseName = `nriju_browser_${randomBytes(8).toString("hex")}`;
    const encryptionKey = randomBytes(32).toString("hex");
    const handoffSecret = randomBytes(32).toString("hex");

    await mongoose.connect(runtime.mongoUri, {
      dbName: runtime.databaseName,
      serverSelectionTimeoutMS: 5_000,
    });
    const previousClientUrl = process.env.CLIENT_URL;
    const previousHandoffSecret = process.env.HANDOFF_OTP_SECRET;
    process.env.CLIENT_URL = runtime.baseUrl;
    process.env.HANDOFF_OTP_SECRET = handoffSecret;
    try {
      runtime.fixtures = await createBrowserAcceptanceFixtures({ encryptionKey });
    } finally {
      if (previousClientUrl === undefined) delete process.env.CLIENT_URL;
      else process.env.CLIENT_URL = previousClientUrl;
      if (previousHandoffSecret === undefined) delete process.env.HANDOFF_OTP_SECRET;
      else process.env.HANDOFF_OTP_SECRET = previousHandoffSecret;
    }
    result.fixtureSummary = runtime.fixtures.summary;
    await mongoose.disconnect();

    const applicationEnv = applicationEnvironment({
      mongoUri: runtime.mongoUri,
      databaseName: runtime.databaseName,
      encryptionKey,
      handoffSecret,
      runId,
      backendUrl: runtime.backendUrl,
      baseUrl: runtime.baseUrl,
      backendPort: runtime.backendPort,
    });
    const guardImport = pathToFileURL(networkGuard).href;
    runtime.backend = spawnLogged({
      name: "backend",
      args: ["--import", guardImport, "Backend/server.js"],
      env: applicationEnv,
      logPath: backendLog,
    });
    await waitForReadiness({
      child: runtime.backend,
      url: `${runtime.backendUrl}/__qa/readiness`,
      validate: (body) => {
        try {
          return JSON.parse(body).runId === runId;
        } catch {
          return false;
        }
      },
      label: "Backend",
    });

    const vitePath = path.join(root, "client", "node_modules", "vite", "bin", "vite.js");
    if (!existsSync(vitePath)) throw new Error("Client Vite executable is not installed.");
    runtime.frontend = spawnLogged({
      name: "frontend",
      args: [
        "--import",
        guardImport,
        vitePath,
        "client",
        "--host",
        "127.0.0.1",
        "--port",
        String(runtime.frontendPort),
        "--strictPort",
      ],
      env: applicationEnv,
      logPath: frontendLog,
    });
    await waitForReadiness({
      child: runtime.frontend,
      url: runtime.frontendUrl,
      validate: () => true,
      label: "Vite",
    });

    runtime.browser = await chromium.launch({
      headless: !options.headed,
      timeout: 15_000,
      executablePath: chromium.executablePath(),
    });
    const smokeCases = await runSmokeSuite({
      browser: runtime.browser,
      baseUrl: runtime.baseUrl,
      backendUrl: runtime.backendUrl,
      frontendUrl: runtime.frontendUrl,
      artifactDirectory: runtime.artifactDirectory,
      credentials: runtime.fixtures.credentials,
      viewportNames: options.viewportNames,
    });
    const releaseCases =
      options.group === "release"
        ? await runReleaseSuite({
            browser: runtime.browser,
            baseUrl: runtime.baseUrl,
            artifactDirectory: runtime.artifactDirectory,
            credentials: runtime.fixtures.credentials,
            records: runtime.fixtures.records,
          })
        : [];
    result.cases = [...smokeCases, ...releaseCases];
    result.status = result.cases.every(({ status }) => status === "PASS") ? "PASS" : "FAIL";
  } catch (error) {
    result.error = error.message;
    if (runtime.backend?.exitCode !== null) result.backendLogTail = logTail(backendLog);
    if (runtime.frontend?.exitCode !== null) result.frontendLogTail = logTail(frontendLog);
  } finally {
    result.cleanup = await cleanupEnvironment();
    if (result.cleanup.errors.length) result.status = "FAIL";
    result.completedAt = new Date().toISOString();
    writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
    console.log(`Browser acceptance ${result.status}: ${result.cases.length} cases.`);
    console.log(`Artifacts: ${path.relative(root, runtime.artifactDirectory)}`);
    if (result.error) console.error(result.error);
    for (const error of result.cleanup.errors) console.error(error);
    if (interruptedSignal) console.error(`Interrupted by ${interruptedSignal}.`);
    process.exitCode = result.status === "PASS" && !interruptedSignal ? 0 : 1;
  }
};

// ? Clean owned resources before honoring an interruption.
const interrupt = (signal) => {
  if (interruptedSignal) return;
  interruptedSignal = signal;
  void cleanupEnvironment().then(() => {
    process.exitCode = signal === "SIGTERM" ? 143 : 130;
  });
};

process.once("SIGINT", () => interrupt("SIGINT"));
process.once("SIGTERM", () => interrupt("SIGTERM"));

await main();
