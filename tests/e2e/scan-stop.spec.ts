import { test, expect } from "@playwright/test";

test.describe("Scan stop analysis", () => {
  test("should stop scan and show partial results", async ({ page }) => {
    // Navigate to home page
    await page.goto("/");

    // Wait for page to load
    await page.waitForLoadState("networkidle");

    // Fill in target (example.com - fast to scan)
    await page.fill('input[id="target"]', "example.com");

    // Submit scan
    await page.click('button[type="submit"]');

    // Wait for redirect to scan page
    await page.waitForURL(/\/scan\/[a-f0-9-]+/);

    // Wait for scan to start (status becomes "running" or "pending")
    // The stop button only appears when status is running/pending
    await page.waitForSelector('button:has-text("STOP ANALYSIS")', {
      state: "visible",
      timeout: 30000,
    });

    // Click Stop Analysis button
    await page.click('button:has-text("STOP ANALYSIS")');

    // Wait for cancelled banner to appear (English locale)
    await page.waitForSelector('text="Analysis stopped. Showing only completed results."', {
      state: "visible",
      timeout: 10000,
    });

    // Verify cancelled banner is visible
    await expect(page.locator('text="Analysis stopped. Showing only completed results."')).toBeVisible();

    // Verify stopped message appears (same text in this case)
    await expect(page.locator('text="Analysis stopped. Showing only completed results."')).toBeVisible();

    // Verify partial results are rendered (ResultView component)
    // Check that at least one module result is visible
    await expect(page.locator('text="DNS", text="HTTP"').first()).toBeVisible({ timeout: 10000 });

    // Verify job status is "cancelled" in the UI
    await expect(page.locator('text="cancelled"').first()).toBeVisible();
  });

  test("should show cancelled status in job API after stop", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.fill('input[id="target"]', "example.com");
    await page.click('button[type="submit"]');

    await page.waitForURL(/\/scan\/([a-f0-9-]+)/);
    const url = page.url();
    const jobId = url.match(/\/scan\/([a-f0-9-]+)/)?.[1];

    expect(jobId).toBeTruthy();

    // Wait for stop button
    await page.waitForSelector('button:has-text("STOP ANALYSIS")', {
      state: "visible",
      timeout: 30000,
    });

    // Click stop
    await page.click('button:has-text("STOP ANALYSIS")');

    // Wait for cancelled banner
    await page.waitForSelector('text="Analysis stopped. Showing only completed results."', {
      state: "visible",
      timeout: 10000,
    });

    // Verify API returns cancelled status with result
    const response = await page.request.get(`/api/scan/${jobId}`, {
      headers: { Origin: page.url().split("/").slice(0, 3).join("/") },
    });

    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.status).toBe("cancelled");
    expect(data.result).not.toBeNull();
    expect(data.result.modules).toBeTruthy();
  });
});