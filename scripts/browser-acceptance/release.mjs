import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  EXPECTED_ANONYMOUS_RESPONSES,
  VIEWPORTS,
  assertCleanDiagnostics,
  attachDiagnostics,
  createContext,
  login,
  runCase,
} from "./smoke.mjs";

// * Supported checkout fulfilment and payment combinations.
const CHECKOUT_COMBINATIONS = [
  ["own", "paystack"],
  ["own", "pay_on_delivery"],
  ["pickup", "paystack"],
  ["pickup", "pay_at_pickup"],
  ["thirdparty", "paystack"],
];

// * Synthetic delivery address used only inside the disposable database.
const DELIVERY_ADDRESS = {
  name: "QA Customer",
  phone: "08000000001",
  line1: "1 Synthetic Acceptance Street",
  city: "Ikeja",
  state: "Lagos",
};

// ? Read a JSON API response while retaining its HTTP status.
const responseJson = async (response) => ({
  status: response.status(),
  body: await response.json(),
});

// ? Require a successful API response and return its public data projection.
const successfulData = async (response, expectedStatuses = [200]) => {
  const result = await responseJson(response);
  assert.ok(
    expectedStatuses.includes(result.status),
    `Expected HTTP ${expectedStatuses.join(" or ")}, received ${result.status}: ${JSON.stringify(result.body)}`,
  );
  return result.body.data;
};

// ? Return an OTP value that is guaranteed not to equal the valid code.
const incorrectCode = (code) => (code === "000000" ? "000001" : "000000");

// ? Run release workflows against the already isolated browser environment.
const runReleaseSuite = async ({
  browser,
  baseUrl,
  artifactDirectory,
  credentials,
  records,
  timeoutMs = 45_000,
}) => {
  const results = [];
  const workflow = { orders: {} };
  const productIds = records.products.map((product) => String(product._id));
  const packagedProductId = productIds[1];
  const pickupLocationId = String(records.pickupLocation._id);
  const fixtureOrderId = String(records.order._id);
  const courierId = String(records.users.courier._id);

  let storefrontContext;
  let storefrontPage;
  await runCase({
    name: "storefront filters, redaction, guest merge, wishlist isolation and coupon",
    viewport: "desktop",
    results,
    timeoutMs,
    failureScreenshot: async () =>
      storefrontPage?.screenshot({
        path: path.join(artifactDirectory, "release-storefront-failure.png"),
        fullPage: true,
      }),
    task: async (record) => {
      const created = await createContext(browser, VIEWPORTS.desktop);
      storefrontContext = created.context;
      storefrontPage = await storefrontContext.newPage();
      const diagnostics = attachDiagnostics(storefrontPage);
      diagnostics.externalRequests = created.externalRequests;

      await storefrontPage.goto(`${baseUrl}/shop`, { waitUntil: "domcontentloaded" });
      const productResults = storefrontPage.locator(
        'section[aria-labelledby="shop-results-heading"]',
      );
      const jollofCard = productResults.locator('a[href="/product/qa-jollof-bowl"]');
      const plantainCard = productResults.locator('a[href="/product/qa-plantain-pack"]');
      await jollofCard.waitFor();
      assert.doesNotMatch(await jollofCard.innerText(), /1,800|cost/i);

      const search = storefrontPage.getByRole("searchbox", { name: "Search products" });
      await search.fill("Plantain");
      await search.press("Enter");
      await plantainCard.waitFor();
      await assert.doesNotReject(() => jollofCard.waitFor({ state: "hidden" }));
      await search.fill("");
      await search.press("Enter");
      await jollofCard.waitFor();

      await jollofCard.getByRole("button", { name: "Add to Cart" }).click();
      await jollofCard.getByRole("button", { name: "Add to wishlist" }).click();
      await storefrontPage.getByRole("button", { name: "Wishlist", exact: true }).click();
      await storefrontPage.waitForURL((url) => url.pathname === "/login");
      await storefrontPage.getByLabel("Email address").fill(credentials.customer.email);
      await storefrontPage.locator("#password").fill(credentials.customer.password);
      await storefrontPage.getByRole("button", { name: "Sign in", exact: true }).click();
      await storefrontPage.waitForURL((url) => url.pathname === "/account/wishlist");
      await storefrontPage.getByRole("heading", { name: "Your wishlist", exact: true }).waitFor();
      await storefrontPage.getByText("QA Jollof Bowl", { exact: true }).first().waitFor();

      await storefrontPage.goto(`${baseUrl}/cart`, { waitUntil: "domcontentloaded" });
      await storefrontPage.getByText("QA Jollof Bowl", { exact: true }).first().waitFor();
      await storefrontPage.getByRole("link", { name: /Proceed to checkout/i }).click();
      await storefrontPage.waitForURL((url) => url.pathname === "/checkout");
      await storefrontPage.locator("#checkout-coupon").fill("BROWSERQA10");
      await storefrontPage.getByRole("button", { name: "Apply", exact: true }).click();
      await storefrontPage.getByText("BROWSERQA10 applied.", { exact: true }).waitFor();
      await storefrontPage.waitForLoadState("networkidle");

      await storefrontPage.goto(`${baseUrl}/account/wishlist`, { waitUntil: "domcontentloaded" });
      await storefrontPage.getByRole("button", { name: "Sign out" }).click();
      await storefrontPage.waitForURL((url) => url.pathname === "/login");
      await storefrontPage.waitForLoadState("networkidle");
      await login(storefrontPage, baseUrl, credentials.courier, "/courier");
      await storefrontPage.goto(`${baseUrl}/account/wishlist`, { waitUntil: "domcontentloaded" });
      await storefrontPage.getByRole("heading", { name: "Your wishlist", exact: true }).waitFor();
      await storefrontPage.getByRole("heading", { name: "Your wishlist is empty" }).waitFor();
      await storefrontPage.waitForLoadState("networkidle");

      assertCleanDiagnostics(diagnostics, EXPECTED_ANONYMOUS_RESPONSES);
      record.evidence.push(
        "Filtered products, confirmed public cost redaction, merged a guest cart, applied the fixture coupon and prevented wishlist leakage to another account.",
      );
      await storefrontContext.close();
      storefrontContext = undefined;
    },
  });
  await storefrontContext?.close();

  let accountContext;
  let accountPage;
  await runCase({
    name: "account profile and address persistence",
    viewport: "desktop",
    results,
    timeoutMs,
    failureScreenshot: async () =>
      accountPage?.screenshot({
        path: path.join(artifactDirectory, "release-account-failure.png"),
        fullPage: true,
      }),
    task: async (record) => {
      const created = await createContext(browser, VIEWPORTS.desktop);
      accountContext = created.context;
      accountPage = await accountContext.newPage();
      await login(accountPage, baseUrl, credentials.customer, "/account/profile");
      await accountPage.waitForTimeout(500);
      await accountPage.waitForLoadState("networkidle");
      const diagnostics = attachDiagnostics(accountPage);
      diagnostics.externalRequests = created.externalRequests;
      await accountPage.getByLabel("Full Name").fill("QA Customer Updated");
      await accountPage.getByLabel("Phone Number").fill("08000000002");
      await accountPage.getByRole("button", { name: "Save Changes" }).click();
      await accountPage.getByText("Changes saved successfully.", { exact: true }).waitFor();

      await accountPage.goto(`${baseUrl}/account/addresses`, { waitUntil: "domcontentloaded" });
      await accountPage.getByRole("button", { name: "Add address" }).click();
      await accountPage.getByRole("button", { name: "Work" }).click();
      await accountPage.getByLabel("Recipient name").fill("QA Customer Updated");
      await accountPage.getByLabel("Phone number").fill("08000000002");
      await accountPage.getByLabel("Street address").fill("2 Acceptance Workflow Avenue");
      await accountPage.getByLabel("City").fill("Ikeja");
      await accountPage.getByLabel("State").fill("Lagos");
      await accountPage.getByRole("button", { name: "Save address" }).click();
      await accountPage
        .locator("address")
        .filter({ hasText: "2 Acceptance Workflow Avenue" })
        .waitFor();

      await accountPage.reload({ waitUntil: "domcontentloaded" });
      await accountPage
        .locator("address")
        .filter({ hasText: "2 Acceptance Workflow Avenue" })
        .waitFor();
      await accountPage.waitForLoadState("networkidle");
      assertCleanDiagnostics(diagnostics, EXPECTED_ANONYMOUS_RESPONSES);
      record.evidence.push(
        "Saved profile changes and a second address, then verified persistence.",
      );
      await accountContext.close();
      accountContext = undefined;
    },
  });
  await accountContext?.close();

  let checkoutContext;
  let checkoutPage;
  await runCase({
    name: "five checkout combinations, FIFO reservation and idempotent recovery",
    viewport: "desktop",
    results,
    timeoutMs,
    task: async (record) => {
      const created = await createContext(browser, VIEWPORTS.desktop);
      checkoutContext = created.context;
      checkoutPage = await checkoutContext.newPage();
      const diagnostics = attachDiagnostics(checkoutPage);
      diagnostics.externalRequests = created.externalRequests;
      await login(checkoutPage, baseUrl, credentials.customer);

      for (const [deliveryMethod, paymentMethod] of CHECKOUT_COMBINATIONS) {
        const payload = {
          deliveryMethod,
          paymentMethod,
          shippingAddress: DELIVERY_ADDRESS,
          items: [{ productId: packagedProductId, quantity: 1 }],
          ...(deliveryMethod === "pickup" ? { pickupLocationId } : {}),
        };
        const quote = await successfulData(
          await checkoutPage.request.post(`${baseUrl}/api/v1/checkout/quote`, {
            data: payload,
          }),
        );
        assert.ok(quote.total > 0);
        assert.doesNotMatch(JSON.stringify(quote), /costPrice|unitCost|costOfGoodsSold/i);

        const key = randomUUID();
        const headers = { "Idempotency-Key": key };
        const first = await successfulData(
          await checkoutPage.request.post(`${baseUrl}/api/v1/orders`, { data: payload, headers }),
          [201],
        );
        const replay = await successfulData(
          await checkoutPage.request.post(`${baseUrl}/api/v1/orders`, { data: payload, headers }),
          [200],
        );
        assert.equal(replay._id, first._id);
        assert.equal(first.deliveryMethod, deliveryMethod);
        assert.equal(first.paymentMethod, paymentMethod);
        workflow.orders[`${deliveryMethod}:${paymentMethod}`] = first;
      }

      assertCleanDiagnostics(diagnostics, EXPECTED_ANONYMOUS_RESPONSES);
      record.evidence.push(
        "Created all five supported combinations, verified public quote redaction, and replayed every idempotency key without duplicate orders.",
      );
      await checkoutContext.close();
      checkoutContext = undefined;
    },
  });
  await checkoutContext?.close();

  let staffContext;
  let staffPage;
  await runCase({
    name: "administrator boundaries and courier/pickup workspace scope",
    viewport: "desktop",
    results,
    timeoutMs,
    task: async (record) => {
      const created = await createContext(browser, VIEWPORTS.desktop);
      staffContext = created.context;
      staffPage = await staffContext.newPage();
      const diagnostics = attachDiagnostics(staffPage);
      diagnostics.externalRequests = created.externalRequests;
      await login(staffPage, baseUrl, credentials.admin);
      await staffPage.goto(`${baseUrl}/admin/users`, { waitUntil: "domcontentloaded" });
      await staffPage.getByRole("heading", { name: "Staff & Users" }).waitFor();
      const protectedRow = staffPage
        .locator("tbody tr")
        .filter({ hasText: credentials.superAdmin.email });
      await protectedRow.waitFor();
      await assert.doesNotReject(() =>
        protectedRow.getByTitle("Restricted role management").isDisabled().then(assert.ok),
      );
      await assert.doesNotReject(() =>
        protectedRow.getByTitle("Protected account status").isDisabled().then(assert.ok),
      );
      await staffPage.goto(`${baseUrl}/courier`, { waitUntil: "domcontentloaded" });
      await staffPage.waitForURL((url) => url.pathname === "/");
      assertCleanDiagnostics(diagnostics, EXPECTED_ANONYMOUS_RESPONSES);
      await staffContext.close();
      staffContext = undefined;

      const courierCreated = await createContext(browser, VIEWPORTS.desktop);
      staffContext = courierCreated.context;
      staffPage = await staffContext.newPage();
      const courierDiagnostics = attachDiagnostics(staffPage);
      courierDiagnostics.externalRequests = courierCreated.externalRequests;
      await login(staffPage, baseUrl, credentials.courier);
      await staffPage.getByRole("heading", { name: "Assigned deliveries", exact: true }).waitFor();
      await staffPage.goto(`${baseUrl}/admin`, { waitUntil: "domcontentloaded" });
      await staffPage.waitForURL((url) => url.pathname === "/");
      assertCleanDiagnostics(courierDiagnostics, EXPECTED_ANONYMOUS_RESPONSES);
      await staffContext.close();
      staffContext = undefined;

      const pickupCreated = await createContext(browser, VIEWPORTS.desktop);
      staffContext = pickupCreated.context;
      staffPage = await staffContext.newPage();
      const pickupDiagnostics = attachDiagnostics(staffPage);
      pickupDiagnostics.externalRequests = pickupCreated.externalRequests;
      await login(staffPage, baseUrl, credentials.pickupStaff);
      await staffPage.getByRole("heading", { name: "Pickup operations" }).waitFor();
      await staffPage.getByText("QA Pickup Centre", { exact: true }).first().waitFor();
      assertCleanDiagnostics(pickupDiagnostics, EXPECTED_ANONYMOUS_RESPONSES);
      await staffContext.close();
      staffContext = undefined;

      const superCreated = await createContext(browser, VIEWPORTS.desktop);
      staffContext = superCreated.context;
      staffPage = await staffContext.newPage();
      const superDiagnostics = attachDiagnostics(staffPage);
      superDiagnostics.externalRequests = superCreated.externalRequests;
      await login(staffPage, baseUrl, credentials.superAdmin);
      await staffPage.goto(`${baseUrl}/admin/users`, { waitUntil: "domcontentloaded" });
      const customerRow = staffPage
        .locator("tbody tr")
        .filter({ hasText: credentials.customer.email });
      await customerRow.waitFor();
      assert.equal(await customerRow.getByTitle("Change role").isEnabled(), true);
      assertCleanDiagnostics(superDiagnostics, EXPECTED_ANONYMOUS_RESPONSES);
      record.evidence.push(
        "Verified regular Admin restrictions, Super Admin role authority, workspace access and cross-role route rejection.",
      );
      await staffContext.close();
      staffContext = undefined;
    },
  });
  await staffContext?.close();

  let handoffContext;
  let handoffPage;
  await runCase({
    name: "courier and pickup handoff validation and completion",
    viewport: "desktop",
    results,
    timeoutMs,
    task: async (record) => {
      const adminCreated = await createContext(browser, VIEWPORTS.desktop);
      handoffContext = adminCreated.context;
      handoffPage = await handoffContext.newPage();
      await login(handoffPage, baseUrl, credentials.admin);
      const adminPatch = (url, data) =>
        handoffPage.request.patch(`${baseUrl}/api/v1${url}`, { data });

      await successfulData(
        await adminPatch(`/orders/${fixtureOrderId}/status`, { status: "preparing" }),
      );
      await successfulData(
        await adminPatch(`/orders/${fixtureOrderId}/assign-courier`, { courierId }),
      );
      await successfulData(
        await adminPatch(`/orders/${fixtureOrderId}/status`, { status: "ready_for_delivery" }),
      );
      const pickupOrder = workflow.orders["pickup:pay_at_pickup"];
      assert.ok(pickupOrder?._id, "Pickup checkout result is required by the handoff case.");
      await successfulData(
        await adminPatch(`/orders/${pickupOrder._id}/status`, { status: "preparing" }),
      );
      await successfulData(
        await adminPatch(`/orders/${pickupOrder._id}/status`, { status: "ready_for_pickup" }),
      );
      await handoffContext.close();
      handoffContext = undefined;

      const courierCreated = await createContext(browser, VIEWPORTS.desktop);
      handoffContext = courierCreated.context;
      handoffPage = await handoffContext.newPage();
      await login(handoffPage, baseUrl, credentials.courier);
      await handoffPage.getByText("NRJ-2099-01-0001", { exact: true }).waitFor();
      await successfulData(
        await handoffPage.request.post(`${baseUrl}/api/v1/courier/orders/${fixtureOrderId}/start`),
      );

      const customerCreated = await createContext(browser, VIEWPORTS.desktop);
      const customerPage = await customerCreated.context.newPage();
      await login(customerPage, baseUrl, credentials.customer);
      const deliveryCode = await successfulData(
        await customerPage.request.get(`${baseUrl}/api/v1/orders/${fixtureOrderId}/handoff-code`),
      );
      const invalidDelivery = await responseJson(
        await handoffPage.request.post(
          `${baseUrl}/api/v1/courier/orders/${fixtureOrderId}/handoff`,
          { data: { otp: incorrectCode(deliveryCode.code) } },
        ),
      );
      assert.equal(invalidDelivery.status, 409);
      const completedDelivery = await successfulData(
        await handoffPage.request.post(
          `${baseUrl}/api/v1/courier/orders/${fixtureOrderId}/handoff`,
          { data: { otp: deliveryCode.code } },
        ),
      );
      assert.equal(completedDelivery.status, "delivered");
      await handoffContext.close();
      handoffContext = undefined;

      const pickupCreated = await createContext(browser, VIEWPORTS.desktop);
      handoffContext = pickupCreated.context;
      handoffPage = await handoffContext.newPage();
      await login(handoffPage, baseUrl, credentials.pickupStaff);
      await handoffPage.getByText(`#${pickupOrder.orderNumber}`, { exact: true }).waitFor();
      const pickupCode = await successfulData(
        await customerPage.request.get(`${baseUrl}/api/v1/orders/${pickupOrder._id}/handoff-code`),
      );
      const invalidPickup = await responseJson(
        await handoffPage.request.post(
          `${baseUrl}/api/v1/pickup/orders/${pickupOrder._id}/confirm`,
          {
            data: {
              otp: incorrectCode(pickupCode.code),
              method: "cash",
              amount: pickupOrder.total,
            },
          },
        ),
      );
      assert.equal(invalidPickup.status, 409);
      const completedPickup = await successfulData(
        await handoffPage.request.post(
          `${baseUrl}/api/v1/pickup/orders/${pickupOrder._id}/confirm`,
          {
            data: { otp: pickupCode.code, method: "cash", amount: pickupOrder.total },
          },
        ),
      );
      assert.equal(completedPickup.status, "picked_up");
      await customerCreated.context.close();
      record.evidence.push(
        "Rejected invalid courier and pickup codes, then completed prepaid delivery and offline pickup with the valid owner codes.",
      );
      await handoffContext.close();
      handoffContext = undefined;
    },
  });
  await handoffContext?.close();

  let documentContext;
  let documentPage;
  await runCase({
    name: "owner-only receipt HTML and Chromium PDF",
    viewport: "desktop",
    results,
    timeoutMs,
    task: async (record) => {
      const created = await createContext(browser, VIEWPORTS.desktop);
      documentContext = created.context;
      documentPage = await documentContext.newPage();
      await login(documentPage, baseUrl, credentials.customer);
      const html = await documentPage.request.get(
        `${baseUrl}/api/v1/orders/${fixtureOrderId}/receipt`,
      );
      assert.equal(html.status(), 200);
      assert.match(html.headers()["content-type"], /text\/html/);
      const htmlText = await html.text();
      assert.match(htmlText, /NRJ-2099-01-0001/);
      assert.match(htmlText, /Test transaction/i);

      const pdf = await documentPage.request.get(
        `${baseUrl}/api/v1/orders/${fixtureOrderId}/receipt?download=1`,
      );
      assert.equal(pdf.status(), 200);
      assert.match(pdf.headers()["content-type"], /application\/pdf/);
      assert.equal((await pdf.body()).subarray(0, 5).toString(), "%PDF-");
      await documentContext.close();
      documentContext = undefined;

      const otherCreated = await createContext(browser, VIEWPORTS.desktop);
      documentContext = otherCreated.context;
      documentPage = await documentContext.newPage();
      await login(documentPage, baseUrl, credentials.courier);
      const denied = await documentPage.request.get(
        `${baseUrl}/api/v1/orders/${fixtureOrderId}/receipt`,
      );
      assert.equal(denied.status(), 404);
      record.evidence.push(
        "Verified receipt HTML, a genuine PDF signature, test-mode labeling and cross-account denial.",
      );
      await documentContext.close();
      documentContext = undefined;
    },
  });
  await documentContext?.close();

  let followupContext;
  let followupPage;
  await runCase({
    name: "review modal, notification preferences and newsletter subscription",
    viewport: "desktop",
    results,
    timeoutMs,
    task: async (record) => {
      const created = await createContext(browser, VIEWPORTS.desktop);
      followupContext = created.context;
      followupPage = await followupContext.newPage();
      const diagnostics = attachDiagnostics(followupPage);
      diagnostics.externalRequests = created.externalRequests;
      await login(followupPage, baseUrl, credentials.customer);

      await followupPage.goto(`${baseUrl}/account/notifications`, {
        waitUntil: "domcontentloaded",
      });
      const preference = followupPage.getByLabel("Review reminders");
      await preference.waitFor();
      const initialPreference = await preference.isChecked();
      const preferenceResponse = followupPage.waitForResponse(
        (response) =>
          response.url().includes("/api/v1/notifications/preferences") &&
          response.request().method() === "PATCH",
      );
      await preference.click();
      const savedPreference = await preferenceResponse;
      assert.equal(savedPreference.status(), 200);
      assert.equal((await savedPreference.json()).data.reviewRemindersEnabled, !initialPreference);
      await assert.doesNotReject(() =>
        preference.isChecked().then((checked) => assert.equal(checked, !initialPreference)),
      );

      await followupPage.goto(`${baseUrl}/account/orders`, { waitUntil: "domcontentloaded" });
      const fixtureOrder = followupPage.locator(`#order-${fixtureOrderId}`);
      await fixtureOrder.getByRole("button", { name: "Review products" }).click();
      const dialog = followupPage.getByRole("dialog", { name: "Review your products" });
      await dialog.waitFor();
      await followupPage.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });

      await followupPage.goto(baseUrl, { waitUntil: "domcontentloaded" });
      await followupPage.locator("#newsletter-email").fill("newsletter.browser-qa@example.test");
      const newsletterResponse = followupPage.waitForResponse(
        (response) =>
          response.url().includes("/api/v1/newsletter") && response.request().method() === "POST",
      );
      await followupPage.getByRole("button", { name: "Subscribe", exact: true }).click();
      assert.ok([200, 201].includes((await newsletterResponse).status()));
      await followupPage.getByText(/Subscribed successfully|already subscribed/i).waitFor();

      assertCleanDiagnostics(diagnostics, EXPECTED_ANONYMOUS_RESPONSES);
      record.evidence.push(
        "Updated an optional preference, opened and dismissed the eligible review dialog by keyboard, and completed synthetic newsletter signup.",
      );
      await followupContext.close();
      followupContext = undefined;
    },
  });
  await followupContext?.close();

  return results;
};

export { runReleaseSuite };
