import { test, expect, type Page } from "@playwright/test";

const STOP_BUTTON = 'button:has-text("STOP ANALYSIS")';
const CANCELLED_BANNER = 'text="Analysis stopped. Showing only completed results."';

async function startScan(page: Page): Promise<string> {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.fill('input[id="target"]', "example.com");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/scan\/([a-f0-9-]+)/, { timeout: 30000 });
  const jobId = page.url().match(/\/scan\/([a-f0-9-]+)/)?.[1];
  expect(jobId).toBeTruthy();
  return jobId!;
}

/**
 * Wait until at least one module has completed (status "done").
 * The module grid renders one button per module; completed modules are
 * enabled (not disabled) and carry the primary color class.
 */
async function waitForFirstModuleDone(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        page.locator('button:not([disabled])').filter({ hasText: /DNS|WHOIS|SSL|HTTP/ }).count(),
      { timeout: 60000, intervals: [500, 1000, 2000] }
    )
    .toBeGreaterThan(0);
}

test.describe("Scan stop analysis", () => {
  test("should stop scan and show partial results", async ({ page }) => {
    await startScan(page);

    // Stop button only renders while running/pending.
    await expect(page.locator(STOP_BUTTON)).toBeVisible({ timeout: 30000 });

    // Let at least one module finish so partial results exist.
    await waitForFirstModuleDone(page);

    await page.click(STOP_BUTTON);

    // Give the DELETE request + next poll cycle time to observe "cancelled".
    await page.waitForTimeout(1500);

    // Cancelled banner appears once the poll observes status "cancelled".
    await expect(page.locator(CANCELLED_BANNER).first()).toBeVisible({ timeout: 20000 });

    // Partial results section renders (stopped message + ResultView tabs).
    await expect(page.locator(CANCELLED_BANNER).first()).toBeVisible();
    // ResultView tab bar is present when job.result exists.
    await expect(page.locator('button:has-text("DNS")').first()).toBeVisible({ timeout: 10000 });

    // Stop button is gone after cancellation.
    await expect(page.locator(STOP_BUTTON)).toHaveCount(0);
  });

  test("should return cancelled status with partial result from API", async ({ page }) => {
    const jobId = await startScan(page);

    await expect(page.locator(STOP_BUTTON)).toBeVisible({ timeout: 30000 });
    await waitForFirstModuleDone(page);

    await page.click(STOP_BUTTON);
    await page.waitForTimeout(1500);
    await expect(page.locator(CANCELLED_BANNER).first()).toBeVisible({ timeout: 20000 });

    // Use page.evaluate to fetch via the browser context so the session cookie
    // (set by the initial page load) is included. The GET /api/scan/[id] uses
    // canAccessJob which requires job.ownerId === sessionId — the test's direct
    // page.request would create a fresh session and get 404.
    let data: { status: string; result: { modules?: unknown } | null } | null = null;
    await expect
      .poll(
        async () => {
          data = await page.evaluate(
            async ({ jobId }) => {
              const res = await fetch(`/api/scan/${jobId}`, { credentials: "same-origin" });
              if (!res.ok) return null;
              return res.json();
            },
            { jobId }
          );
          return data?.result;
        },
        { timeout: 30000, intervals: [500, 1000, 2000] }
      )
      .not.toBeNull();

    expect(data!.status).toBe("cancelled");
    expect(data!.result!.modules).toBeTruthy();
  });
});
