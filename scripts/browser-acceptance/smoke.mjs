import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";

// * Supported acceptance viewports.
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 1024, height: 768 },
  mobile: { width: 390, height: 844 },
};

// * Expected anonymous session bootstrap response.
const EXPECTED_ANONYMOUS_RESPONSES = [{ status: 401, pathname: "/api/v1/auth/me" }];

// ? Determine whether an HTTP failure is explicitly expected by the current case.
const expectedResponse = (entry, expected) => {
  let pathname = "";
  try {
    pathname = new URL(entry.url).pathname;
  } catch {
    return false;
  }
  return expected.some((item) => item.status === entry.status && item.pathname === pathname);
};

// ? Attach reusable browser diagnostics before a page begins navigation.
const attachDiagnostics = (page) => {
  const diagnostics = {
    consoleErrors: [],
    pageErrors: [],
    requestFailures: [],
    httpErrors: [],
    externalRequests: [],
  };

  page.on("console", (message) => {
    if (message.type() === "error") diagnostics.consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => diagnostics.pageErrors.push(error.message));
  page.on("requestfailed", (request) => {
    diagnostics.requestFailures.push({
      url: request.url(),
      error: request.failure()?.errorText || "unknown request failure",
    });
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      diagnostics.httpErrors.push({ status: response.status(), url: response.url() });
    }
  });

  return diagnostics;
};

// ? Fail a case when browser diagnostics contain an unexpected application error.
const assertCleanDiagnostics = (diagnostics, expectedResponses = []) => {
  const expectedHttpErrors = diagnostics.httpErrors.filter((entry) =>
    expectedResponse(entry, expectedResponses),
  );
  const httpErrors = diagnostics.httpErrors.filter(
    (entry) => !expectedResponse(entry, expectedResponses),
  );
  let expectedUnauthorizedConsoleErrors = expectedHttpErrors.filter(
    ({ status }) => status === 401,
  ).length;
  const consoleErrors = diagnostics.consoleErrors.filter((message) => {
    if (
      expectedUnauthorizedConsoleErrors > 0 &&
      /Failed to load resource: the server responded with a status of 401 \(Unauthorized\)/.test(
        message,
      )
    ) {
      expectedUnauthorizedConsoleErrors--;
      return false;
    }
    return true;
  });
  // ! Chromium reports superseded SPA requests as aborted during an intentional route change.
  const requestFailures = diagnostics.requestFailures.filter(
    ({ error }) => error !== "net::ERR_ABORTED",
  );
  assert.deepEqual(consoleErrors, [], "Unexpected browser console errors");
  assert.deepEqual(diagnostics.pageErrors, [], "Unexpected unhandled page errors");
  assert.deepEqual(requestFailures, [], "Unexpected failed browser requests");
  assert.deepEqual(httpErrors, [], "Unexpected HTTP error responses");
  assert.deepEqual(diagnostics.externalRequests, [], "Unexpected external browser requests");
};

// ? Create an isolated context that blocks every non-loopback browser request.
const createContext = async (browser, viewport) => {
  const context = await browser.newContext({
    viewport,
    locale: "en-NG",
    timezoneId: "Africa/Lagos",
    serviceWorkers: "block",
    acceptDownloads: false,
  });
  const externalRequests = [];
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const allowedProtocols = ["http:", "https:"];
    const loopbackHosts = ["127.0.0.1", "localhost", "::1", "[::1]"];
    if (allowedProtocols.includes(url.protocol) && !loopbackHosts.includes(url.hostname)) {
      externalRequests.push(url.origin);
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });
  return { context, externalRequests };
};

// ? Authenticate through the same visible form a user operates.
const login = async (page, baseUrl, credential, destinationPath = "") => {
  await page.goto(`${baseUrl}${destinationPath || "/login"}`, {
    waitUntil: "domcontentloaded",
  });
  if (destinationPath) await page.waitForURL((url) => url.pathname === "/login");
  await page.getByLabel("Email address").fill(credential.email);
  await page.locator("#password").fill(credential.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(
    (url) => (destinationPath ? url.pathname === destinationPath : url.pathname !== "/login"),
    { timeout: 15_000 },
  );
  await page.waitForLoadState("networkidle");
};

// ? Run one bounded smoke case and retain structured evidence.
const runCase = async ({ name, viewport, results, timeoutMs, task, failureScreenshot }) => {
  const startedAt = Date.now();
  const record = { name, viewport, status: "PASS", durationMs: 0, evidence: [] };
  let timer;
  try {
    await Promise.race([
      task(record),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Case exceeded ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } catch (error) {
    record.status = "FAIL";
    record.error = error.message.slice(0, 4_000);
    if (failureScreenshot) {
      try {
        await failureScreenshot();
      } catch {
        record.evidence.push("Failure screenshot could not be captured.");
      }
    }
  } finally {
    clearTimeout(timer);
    record.durationMs = Date.now() - startedAt;
    results.push(record);
  }
};

// ? Exercise the reusable browser acceptance infrastructure without entering QA.1 or QA.2.
const runSmokeSuite = async ({
  browser,
  baseUrl,
  backendUrl,
  frontendUrl,
  artifactDirectory,
  credentials,
  viewportNames,
  timeoutMs = 30_000,
}) => {
  const results = [];

  await runCase({
    name: "application startup readiness",
    viewport: "service",
    results,
    timeoutMs,
    task: async (record) => {
      const backend = await fetch(backendUrl);
      const frontend = await fetch(frontendUrl);
      assert.equal(backend.status, 200);
      assert.match(await backend.text(), /Nriju server is ready/);
      assert.equal(frontend.status, 200);
      assert.match(await frontend.text(), /<div id="root"><\/div>/);
      record.evidence.push("Backend and Vite returned their expected readiness content.");
    },
  });

  for (const viewportName of viewportNames) {
    let page;
    let context;
    const screenshotPath = path.join(artifactDirectory, `homepage-${viewportName}.png`);
    await runCase({
      name: `homepage and storefront navigation - ${viewportName}`,
      viewport: viewportName,
      results,
      timeoutMs,
      failureScreenshot: async () => page?.screenshot({ path: screenshotPath, fullPage: true }),
      task: async (record) => {
        const created = await createContext(browser, VIEWPORTS[viewportName]);
        context = created.context;
        page = await context.newPage();
        const diagnostics = attachDiagnostics(page);
        diagnostics.externalRequests = created.externalRequests;
        await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
        await assert.doesNotReject(() =>
          page
            .getByRole("heading", { name: /Authentic Nigerian flavours, delivered\./i })
            .waitFor({ timeout: 15_000 }),
        );
        await page.locator('a[href="/shop"]:visible').first().click();
        await page.waitForURL((url) => url.pathname === "/shop");
        await page.getByRole("heading", { name: "Nigerian favourites for every table" }).waitFor();
        await page.screenshot({ path: screenshotPath, fullPage: true });
        assert.equal(existsSync(screenshotPath), true);
        assertCleanDiagnostics(diagnostics, EXPECTED_ANONYMOUS_RESPONSES);
        record.evidence.push(`Generated ${path.basename(screenshotPath)}.`);
        await context.close();
        context = undefined;
      },
    });
    await context?.close();
  }

  let guestPage;
  let guestContext;
  await runCase({
    name: "unauthorized account access rejection",
    viewport: "desktop",
    results,
    timeoutMs,
    task: async (record) => {
      const created = await createContext(browser, VIEWPORTS.desktop);
      guestContext = created.context;
      guestPage = await guestContext.newPage();
      const diagnostics = attachDiagnostics(guestPage);
      diagnostics.externalRequests = created.externalRequests;
      await guestPage.goto(`${baseUrl}/account`, { waitUntil: "domcontentloaded" });
      await guestPage.waitForURL((url) => url.pathname === "/login");
      await guestPage.getByRole("heading", { name: "Welcome back to Nriju" }).waitFor();
      assertCleanDiagnostics(diagnostics, EXPECTED_ANONYMOUS_RESPONSES);
      record.evidence.push("Anonymous account navigation redirected to the login page.");
      await guestContext.close();
      guestContext = undefined;
    },
  });
  await guestContext?.close();

  let customerPage;
  let customerContext;
  const customerScreenshot = path.join(artifactDirectory, "customer-account.png");
  await runCase({
    name: "synthetic customer login and account access",
    viewport: "desktop",
    results,
    timeoutMs,
    failureScreenshot: async () =>
      customerPage?.screenshot({ path: customerScreenshot, fullPage: true }),
    task: async (record) => {
      const created = await createContext(browser, VIEWPORTS.desktop);
      customerContext = created.context;
      customerPage = await customerContext.newPage();
      const diagnostics = attachDiagnostics(customerPage);
      diagnostics.externalRequests = created.externalRequests;
      await login(customerPage, baseUrl, credentials.customer, "/account");
      await customerPage.getByRole("heading", { name: /Welcome, QA/i }).waitFor();
      await customerPage
        .locator("#account-content")
        .getByText(credentials.customer.email, { exact: true })
        .waitFor();
      await customerPage.screenshot({ path: customerScreenshot, fullPage: true });
      assertCleanDiagnostics(diagnostics, EXPECTED_ANONYMOUS_RESPONSES);
      record.evidence.push("Customer session reached the protected account dashboard.");
      await customerContext.close();
      customerContext = undefined;
    },
  });
  await customerContext?.close();

  let adminPage;
  let adminContext;
  const adminScreenshot = path.join(artifactDirectory, "admin-dashboard.png");
  await runCase({
    name: "synthetic administrator login and authorized access",
    viewport: "desktop",
    results,
    timeoutMs,
    failureScreenshot: async () => adminPage?.screenshot({ path: adminScreenshot, fullPage: true }),
    task: async (record) => {
      const created = await createContext(browser, VIEWPORTS.desktop);
      adminContext = created.context;
      adminPage = await adminContext.newPage();
      const diagnostics = attachDiagnostics(adminPage);
      diagnostics.externalRequests = created.externalRequests;
      await login(adminPage, baseUrl, credentials.admin);
      await adminPage.waitForURL((url) => url.pathname === "/admin");
      await adminPage.getByRole("heading", { name: "Dashboard", exact: true }).waitFor();
      await adminPage.screenshot({ path: adminScreenshot, fullPage: true });
      assertCleanDiagnostics(diagnostics, EXPECTED_ANONYMOUS_RESPONSES);
      record.evidence.push("Enrolled regular Admin reached the protected Admin dashboard.");
      await adminContext.close();
      adminContext = undefined;
    },
  });
  await adminContext?.close();

  let probeContext;
  await runCase({
    name: "browser diagnostic signal detection",
    viewport: "desktop",
    results,
    timeoutMs,
    task: async (record) => {
      const created = await createContext(browser, VIEWPORTS.desktop);
      probeContext = created.context;
      const page = await probeContext.newPage();
      const diagnostics = attachDiagnostics(page);
      diagnostics.externalRequests = created.externalRequests;
      await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
      await page.route("**/__qa_http_probe", (route) =>
        route.fulfill({ status: 503, contentType: "text/plain", body: "expected QA probe" }),
      );
      await page.evaluate(() => console.error("NRIJU_QA_EXPECTED_CONSOLE_ERROR"));
      await page.evaluate(() => {
        window.setTimeout(() => {
          throw new Error("NRIJU_QA_EXPECTED_PAGE_ERROR");
        }, 0);
      });
      await page.evaluate(() => fetch("/__qa_http_probe").catch(() => undefined));
      await page.evaluate(() =>
        fetch("http://127.0.0.1:1/__qa_request_probe").catch(() => undefined),
      );
      await page.waitForTimeout(250);
      assert.ok(
        diagnostics.consoleErrors.some((message) =>
          message.includes("NRIJU_QA_EXPECTED_CONSOLE_ERROR"),
        ),
      );
      assert.ok(
        diagnostics.pageErrors.some((message) => message.includes("NRIJU_QA_EXPECTED_PAGE_ERROR")),
      );
      assert.ok(
        diagnostics.requestFailures.some((entry) => entry.url.includes("__qa_request_probe")),
      );
      assert.ok(
        diagnostics.httpErrors.some(
          (entry) => entry.status === 503 && entry.url.includes("__qa_http_probe"),
        ),
      );
      assert.deepEqual(diagnostics.externalRequests, []);
      record.evidence.push(
        "Captured controlled console, page, request and HTTP response failure probes.",
      );
      await probeContext.close();
      probeContext = undefined;
    },
  });
  await probeContext?.close();

  return results;
};

export {
  EXPECTED_ANONYMOUS_RESPONSES,
  VIEWPORTS,
  assertCleanDiagnostics,
  attachDiagnostics,
  createContext,
  login,
  runCase,
  runSmokeSuite,
};
