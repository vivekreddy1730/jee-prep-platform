import { expect, test } from "@playwright/test";

/**
 * Safe read-only E2E smoke suite (runs with zero database writes or real logins).
 * Covers /login, /system-check, and the full interactive /demo NTA exam flow.
 */
test.describe("Public routes & demo exam E2E", () => {
  test("redirects unauthenticated / to /login with security headers", async ({ page }) => {
    const res = await page.goto("/");
    expect(res).not.toBeNull();
    await page.waitForURL(/\/login/);
    expect(page.url()).toContain("/login");
    await expect(page.getByRole("heading", { name: /Focused preparation for JEE Main & Advanced/i })).toBeVisible();
    await expect(page.getByLabel(/User ID/i)).toBeVisible();
    await expect(page.getByRole("textbox", { name: /^Password$/i })).toBeVisible();
    expect(res!.headers()["x-frame-options"]).toBe("DENY");
    expect(res!.headers()["x-content-type-options"]).toBe("nosniff");
    expect(res!.headers()["content-security-policy"]).toBeTruthy();
    expect(res!.headers()["x-request-id"]).toBeTruthy();
  });

  test("loads /system-check cleanly", async ({ page }) => {
    const res = await page.goto("/system-check");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
  });

  test("completes the /demo NTA exam flow: start -> answer -> mark -> clear -> submit", async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByText(/camera must be on/i)).toHaveCount(0);
    const beginBtn = page.getByRole("button", { name: /Begin the test/i }).first();
    await expect(beginBtn).toBeVisible();
    await expect(beginBtn).toBeEnabled();

    // Start the demo exam.
    await beginBtn.click();

    // Q1 should appear; select an option and click Save & Next.
    const options = page.getByRole("radio");
    if ((await options.count()) > 0) {
      await options.first().click();
    } else {
      await page.locator("label").first().click();
    }
    await page.getByRole("button", { name: /Save & Next/i }).first().click();

    // Q2: mark for review & next.
    await page.getByRole("button", { name: /Mark for Review & Next/i }).first().click();

    // Clear response button is accessible and responsive.
    const clearBtn = page.getByRole("button", { name: /Clear Response/i }).first();
    if (await clearBtn.isVisible()) await clearBtn.click();

    // Open submit dialog and confirm submission.
    await page.getByRole("button", { name: /^Submit test$|^Submit$/i }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: /Submit|Confirm/i }).first().click();

    // Verify result summary screen is shown.
    await expect(page.getByRole("heading", { name: /Demo finished/i })).toBeVisible();
    await expect(page.getByText(/Correct/i).first()).toBeVisible();
  });
});
