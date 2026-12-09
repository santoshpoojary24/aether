import { test, expect } from "@playwright/test";

test.describe("Aether AI — 3D Landing Page & Workspace", () => {
  test("renders animated 3D landing page at / and navigates to /login", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText(/sculpted in 3D/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /Sign In/i }).first()).toBeVisible();

    await page.getByRole("link", { name: /Sign In/i }).first().click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText(/Welcome back/i)).toBeVisible();

    await page.getByRole("button", { name: /Forgot password\?/i }).click();
    await expect(page.getByText(/Reset password via Email OTP/i)).toBeVisible();
    await page.getByRole("button", { name: /Back to Sign In/i }).click();
  });

  test("renders Aurora glassmorphic workspace at /chat and toggles Incognito", async ({ page }) => {
    await page.goto("/chat");
    await expect(page.getByText("Aether")).toBeVisible();
    await expect(page.getByPlaceholder("Ask Aether (Gemini) anything...")).toBeVisible();

    await page.getByRole("button", { name: /Incognito/i }).click();
    await expect(page.getByText(/Incognito mode active/i)).toBeVisible();
  });

  test("opens and closes modals at /chat and renders dedicated pages", async ({ page }) => {
    await page.goto("/chat");

    await page.getByRole("button", { name: /Projects/i }).click();
    await expect(page.getByText("Projects & Knowledge Bases")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: /MCP Tools/i }).click();
    await expect(page.getByText("MCP Servers & Tools")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: /Plan & Billing/i }).click();
    await expect(page.getByText(/Plan & Token Budget \(Razorpay\)/i)).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/signup");
    await expect(page.getByText(/Create your account/i)).toBeVisible();

    await page.goto("/profile");
    await expect(page.getByText("Your Profile")).toBeVisible();

    await page.goto("/settings");
    await expect(page.getByText("Appearance")).toBeVisible();

    await page.goto("/analytics");
    await expect(page.getByText(/Estimated Cost \(INR\)/i)).toBeVisible();
  });

  test("API endpoints expose Gemini-only models and Razorpay status without leaking secrets", async ({ request }) => {
    const healthRes = await request.get("/api/health");
    expect(healthRes.ok()).toBeTruthy();
    expect((await healthRes.json()).status).toBe("ok");

    const modelsRes = await request.get("/api/models");
    expect(modelsRes.ok()).toBeTruthy();
    const modelsJson = await modelsRes.json();
    expect(modelsJson.models.every((m: { provider: string }) => m.provider === "google")).toBe(true);
    expect(JSON.stringify(modelsJson)).not.toContain("AIza");
    expect(JSON.stringify(modelsJson)).not.toContain("AQ.");

    const billingRes = await request.get("/api/billing/status");
    expect(billingRes.ok()).toBeTruthy();
    expect((await billingRes.json()).planTier).toBe("free");
  });
});
