import { readdirSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const backend = path.join(root, "Backend");
const args = process.argv.slice(2);
const excluded = new Set(["node_modules", "vendor", "uploads", "dist", ".git"]);

function collect(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory() && !excluded.has(entry.name)) return collect(full);
    return entry.isFile() && /\.(?:js|mjs|cjs)$/.test(entry.name) ? [full] : [];
  });
}

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, { cwd: root, stdio: "inherit", ...options });
  if (result.error) console.error(result.error.message);
  return result.status === 0;
}

if (args.length === 1 && args[0] === "--unit") {
  // ! Keep all database integration suites and browser launch opt-ins out of the default unit command.
  const tests = collect(path.join(backend, "tests")).filter(
    (file) => file.endsWith(".test.js") && !/Integration\.test\.js$/i.test(file),
  );
  const env = { ...process.env };
  delete env.RUN_RECEIPT_PDF_TESTS;
  for (const key of [
    "RECOVERY_TEST_MONGO_URI",
    "PAYMENT_TEST_MONGO_URI",
    "FULFILMENT_TEST_MONGO_URI",
  ]) {
    delete env[key];
  }
  process.exitCode = tests.length && run(process.execPath, ["--test", ...tests], { env }) ? 0 : 1;
} else if (args.length === 0) {
  const files = collect(backend);
  let valid = true;
  for (const file of files) {
    if (!run(process.execPath, ["--check", file])) valid = false;
  }
  console.log(`Backend syntax: ${files.length} files checked (${valid ? "passed" : "failed"}).`);

  // ! Invoke the project's installed ESLint directly, including on Windows, without network installs or shell quoting.
  const eslint = path.join(root, "client", "node_modules", "eslint", "bin", "eslint.js");
  if (!existsSync(eslint)) {
    console.error("Client ESLint is not installed. Run npm install --prefix client, then retry.");
    valid = false;
  } else if (!run(process.execPath, [eslint, "src"], { cwd: path.join(root, "client") })) {
    valid = false;
  }
  console.log("Read-only checks complete. Review warnings; no files were rewritten.");
  process.exitCode = valid ? 0 : 1;
} else {
  console.error("Usage: npm run cleanup:check OR npm run test:unit");
  process.exitCode = 1;
}
