import puppeteer from "puppeteer";
import { existsSync } from "fs";

/**
 * Render a URL to a PDF buffer using headless Chromium.
 * The caller is responsible for ensuring the URL is same-origin and trusted.
 */
export async function renderPdf(url: string): Promise<Buffer> {
  // --no-sandbox is required inside Docker (root user), but unsafe elsewhere.
  const isDocker = existsSync("/.dockerenv");
  const args = isDocker ? ["--no-sandbox", "--disable-setuid-sandbox"] : [];
  const browser = await puppeteer.launch({
    headless: true,
    args,
  });
  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: "networkidle0", timeout: 30000 });
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "16mm", bottom: "16mm", left: "12mm", right: "12mm" },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
