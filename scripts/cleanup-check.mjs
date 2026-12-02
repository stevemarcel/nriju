import { readdirSync, existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

// * Root-level authored files included in the punctuation check.
const ROOT_FILES = [
  "AGENTS.md",
  "README.md",
  ".env.example",
  "package.json",
  "client/index.html",
  "client/package.json",
  "client/eslint.config.js",
  "client/vite.config.js",
];

const root = fileURLToPath(new URL("../", import.meta.url));
const backend = path.join(root, "Backend");
const args = process.argv.slice(2);
const excluded = new Set(["node_modules", "vendor", "uploads", "dist", ".git"]);

function collect(directory, pattern = /\.(?:js|mjs|cjs)$/) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory() && !excluded.has(entry.name)) return collect(full, pattern);
    return entry.isFile() && pattern.test(entry.name) ? [full] : [];
  });
}

// ? Check authored source and documentation, not customer data, dependencies or generated output.
function checkPunctuation() {
  const pattern = /\.(?:js|jsx|mjs|cjs|css|html|json|md|txt|svg)$/i;
  const files = [
    ...["Backend", "client/src", "scripts", "docs"].flatMap((folder) =>
      collect(path.join(root, folder), pattern),
    ),
    ...ROOT_FILES.map((file) => path.join(root, file)),
  ].filter(existsSync);
  const prohibited = [
    String.fromCodePoint(0x2014),
    String.fromCharCode(92) + "u" + "2014",
    "&md" + "ash;",
    "&#" + "8212;",
    "&#x" + "2014;",
  ];
  const failures = files.filter((file) => {
    const source = readFileSync(file, "utf8").toLowerCase();
    return prohibited.some((value) => source.includes(value));
  });
  for (const file of failures)
    console.error(`Use an ASCII hyphen instead of U+2014: ${path.relative(root, file)}`);
  console.log(
    `Punctuation check: ${files.length} files checked (${failures.length ? "failed" : "passed"}).`,
  );
  return failures.length === 0;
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
    "ADMIN_SECURITY_TEST_MONGO_URI",
    "CHECKOUT_TEST_MONGO_URI",
    "REFUND_TEST_MONGO_URI",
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

  if (!checkPunctuation()) valid = false;

  // ! Invoke the project's installed ESLint directly, including on Windows, without network installs or shell quoting.
  const eslint = path.join(root, "client", "node_modules", "eslint", "bin", "eslint.js");
  if (!existsSync(eslint)) {
    console.error("Client ESLint is not installed. Run npm install --prefix client, then retry.");
    valid = false;
  } else {
    if (!run(process.execPath, [eslint, "src"], { cwd: path.join(root, "client") })) {
      valid = false;
    }
    // ! Run structural rules from the repository root, including backend and maintenance scripts.
    const structuralArgs = [
      eslint,
      "--config",
      "scripts/cleanup-eslint.config.mjs",
      "Backend",
      "scripts",
      "client/src",
      "client/eslint.config.js",
      "client/vite.config.js",
    ];
    const structuralPassed = run(process.execPath, structuralArgs);
    console.log(`Repository structural lint: ${structuralPassed ? "passed" : "failed"}.`);
    if (!structuralPassed) valid = false;
  }
  console.log("Read-only checks complete. Review warnings; no files were rewritten.");
  process.exitCode = valid ? 0 : 1;
} else {
  console.error("Usage: npm run cleanup:check OR npm run test:unit");
  process.exitCode = 1;
}
