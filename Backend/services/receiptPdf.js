import { renderReceiptDocument } from "./receiptDocument.js";

// Use a bounded renderer, with no network access or page JavaScript. The input
// is the same escaped, owner-authorized snapshot as the HTML receipt.
const MAX_CONCURRENT_PDFS = 2;
let active = 0;

export const renderReceiptPdf = async (receipt, { refunded = false } = {}) => {
  if (active >= MAX_CONCURRENT_PDFS) {
    const error = new Error("Receipt downloads are busy. Please try again shortly.");
    error.code = "RECEIPT_PDF_BUSY";
    throw error;
  }
  active++;
  let browser;
  try {
    const { chromium } = await import("playwright-core");
    browser = await chromium.launch({
      headless: true,
      chromiumSandbox: true,
      timeout: 15_000,
      executablePath: process.env.RECEIPT_CHROMIUM_EXECUTABLE_PATH || undefined,
    });
    const context = await browser.newContext({
      javaScriptEnabled: false,
      offline: true,
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    await page.setContent(renderReceiptDocument(receipt, { refunded, pdf: true }), {
      waitUntil: "load",
      timeout: 10_000,
    });
    const buffer = await page.pdf({
      format: "A4",
      printBackground: true,
      displayHeaderFooter: false,
      timeout: 15_000,
    });
    if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("Invalid receipt PDF");
    return buffer;
  } finally {
    try {
      await browser?.close();
    } finally {
      active--;
    }
  }
};
