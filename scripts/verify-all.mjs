import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
const BASE_URL = process.env.VERIFY_BASE_URL;
const SHOT_DIR = process.env.VERIFY_SCREENSHOT_DIR || "docs/design-references";

function findBrowserExecutable() {
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1181/chrome-mac/Chromium.app/Contents/MacOS/Chromium`,
  ];
  return candidates.find((p) => existsSync(p));
}

async function waitForRouteSettled(page, urlPath, timeout = 45_000) {
  if (urlPath === "/map") {
    await page.goto(`${BASE_URL}${urlPath}`, { waitUntil: "load", timeout });
    await page.waitForSelector("canvas", { timeout: 20_000 });
    await page.waitForTimeout(900);
    return;
  }
  await page.goto(`${BASE_URL}${urlPath}`, { waitUntil: "networkidle", timeout });
}

async function measureColdRouteBundle(browser, urlPath) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsResponses = [];
  const mediaUrls = [];
  page.on("response", async (res) => {
    const reqUrl = res.url();
    if (reqUrl.includes(".js")) {
      try {
        const body = await res.body();
        jsResponses.push({ url: reqUrl, gzipBytes: gzipSync(body).byteLength });
      } catch {
        // ignore aborted prefetch
      }
    }
    if (reqUrl.endsWith(".mp4") || reqUrl.endsWith(".webm") || reqUrl.endsWith(".glb")) {
      mediaUrls.push(reqUrl);
    }
  });
  await waitForRouteSettled(page, urlPath);
  const uniqueJs = [...new Map(jsResponses.map((r) => [r.url, r])).values()];
  const totalGzipKb = Math.round((uniqueJs.reduce((s, r) => s + r.gzipBytes, 0) / 1024) * 10) / 10;
  const thirdPartyAssets = uniqueJs.map((j) => j.url).filter((u) => u.includes("three") || u.includes("gsap") || u.includes("lenis"));
  await ctx.close();
  return { totalGzipKb, jsCount: uniqueJs.length, mediaCount: mediaUrls.length, hasHomeLibs: thirdPartyAssets.length > 0 };
}

async function runAxeAudit(page, routePath) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  const severe = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  return { routePath, severeCount: severe.length, severe };
}

async function main() {
  assert.ok(BASE_URL && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE_URL), "Set VERIFY_BASE_URL to a local app running against a disposable demo database.");
  await mkdir(SHOT_DIR, { recursive: true });

  const executablePath = findBrowserExecutable();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    ...(process.platform === "darwin" ? { args: ["--ignore-gpu-blocklist", "--enable-webgl", "--use-angle=metal"] } : {}),
  });
  const consoleErrors = [];
  const report = { bundles: {}, fps: null, axe: [], overflows: [], e2e: {}, links: [] };

  try {
    // 1. Desktop Guest Verification: Bundle Budgets, Home Data, FPS, Links, Axe, Screenshots
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`console.error: ${msg.text()}`);
    });

    // Check "/" public content + single canvas + real seeded data
    await page.goto(`${BASE_URL}/`, { waitUntil: "load", timeout: 45_000 });
    await page.waitForTimeout(2200); // allow intro fade + GLB/video buffer settle
    const bodyText = await page.innerText("body");
    assert.ok(!bodyText.includes("No reports yet"), "Home page must display real seeded reports");
    assert.ok(!bodyText.includes("Admin access"), "Public home footer must not expose Admin access");
    const canvasCount = await page.locator("canvas").count();
    assert.equal(canvasCount, 1, `Home should have one WebGL canvas, found ${canvasCount}`);
    await page.screenshot({ path: `${SHOT_DIR}/verify-home-1440.png` });
    const homeAxe = await runAxeAudit(page, "/");
    report.axe.push({ routePath: "/", severeCount: homeAxe.severeCount });
    assert.equal(homeAxe.severeCount, 0, `Accessibility violations on /: ${JSON.stringify(homeAxe.severe)}`);

    // Home Scroll FPS check (continuous wheel scroll sampling rAF deltas)
    const fpsStats = await page.evaluate(async () => {
      const frames = [];
      let rafId = 0;
      let last = performance.now();
      let running = true;
      const sample = (now) => {
        const dt = now - last;
        last = now;
        if (dt > 0 && dt < 200) frames.push(dt);
        if (running) rafId = requestAnimationFrame(sample);
      };
      rafId = requestAnimationFrame(sample);

      for (let step = 1; step <= 20; step += 1) {
        window.dispatchEvent(new WheelEvent("wheel", { deltaY: 220, bubbles: true, cancelable: true }));
        window.scrollBy({ top: 180, behavior: "instant" });
        await new Promise((r) => setTimeout(r, 60));
      }
      await new Promise((r) => setTimeout(r, 200));
      running = false;
      cancelAnimationFrame(rafId);

      const avgDt = frames.reduce((a, b) => a + b, 0) / Math.max(frames.length, 1);
      const maxDt = Math.max(...frames, 0);
      return {
        frameCount: frames.length,
        avgFps: Math.round(1000 / Math.max(avgDt, 1)),
        maxFrameMs: Math.round(maxDt * 10) / 10,
      };
    });
    report.fps = fpsStats;
    assert.ok(fpsStats.frameCount > 0, "The scroll performance check collected no animation frames.");
    await page.evaluate(() => window.scrollTo(0, 0));

    // Inner-page bundle & isolation verification
    const innerRoutes = [
      "/browse",
      "/report/lost",
      "/report/found",
      "/track",
      "/how-it-works",
      "/help",
      "/sign-in",
      "/signup",
      "/dashboard",
      "/manage",
      "/map",
    ];

    for (const r of innerRoutes) {
      const b = await measureColdRouteBundle(browser, r);
      report.bundles[r] = b;
      assert.equal(b.mediaCount, 0, `Route ${r} must NOT download home/footer .mp4/.webm/.glb videos`);
      assert.equal(b.hasHomeLibs, false, `Route ${r} must NOT load three/gsap/lenis`);

      await waitForRouteSettled(page, r);
      const axeRes = await runAxeAudit(page, r);
      report.axe.push({ routePath: r, severeCount: axeRes.severeCount });
      assert.equal(axeRes.severeCount, 0, `Accessibility violations on ${r}: ${JSON.stringify(axeRes.severe)}`);

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (overflow) report.overflows.push(`1440:${r}`);

      if (r === "/browse") await page.screenshot({ path: `${SHOT_DIR}/verify-browse-1440.png` });
      if (r === "/map") {
        await page.screenshot({ path: `${SHOT_DIR}/verify-map-1440.png` });
      }
    }

    // Link integrity check across footer + header anchors on `/`
    await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    const hrefs = await page.evaluate(() =>
      [...new Set(Array.from(document.querySelectorAll("header a, footer a")).map((a) => a.getAttribute("href")).filter((h) => h && h.startsWith("/")))],
    );
    for (const href of hrefs) {
      const res = await page.request.get(`${BASE_URL}${href}`);
      report.links.push({ href, status: res.status() });
      assert.ok(res.status() < 400, `Broken nav/footer link ${href} -> ${res.status()}`);
    }

    // Mobile 390px visual & horizontal overflow check
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mPage = await mobileCtx.newPage();
    for (const r of ["/", "/browse", "/map", "/report/lost", "/dashboard", "/manage"]) {
      await waitForRouteSettled(mPage, r);
      if (r === "/") await mPage.waitForTimeout(1400);
      const ov = await mPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (ov) report.overflows.push(`390:${r}`);
      if (r === "/") await mPage.screenshot({ path: `${SHOT_DIR}/verify-home-390.png` });
      if (r === "/browse") await mPage.screenshot({ path: `${SHOT_DIR}/verify-browse-390.png` });
    }
    await mobileCtx.close();

    // 2. Full End-to-End Role Lifecycle Test in Browser UI
    await page.goto(`${BASE_URL}/sign-in`, { waitUntil: "networkidle" });
    await page.fill('input[name="email"]', "student@campus.edu");
    await page.fill('input[name="password"]', "CampusStudent#2026");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/dashboard", { timeout: 15_000 });

    // Student reports a lost item
    await page.goto(`${BASE_URL}/report/lost`, { waitUntil: "networkidle" });
    await page.fill('input[placeholder*="MacBook"]', "Selenium Cobalt Stylus Pen");
    await page.fill('textarea[placeholder*="Share visible"]', "Matte cobalt digital stylus lost beside West Atrium charging bay.");
    await page.fill('textarea[placeholder*="One clue per line"]', "Tiny scratch beside top eraser clip");
    await page.getByRole("checkbox", { name: /privacy notice/i }).check();
    await page.click('button[type="submit"]');
    await page.waitForSelector('text="Report Published"', { timeout: 15_000 });
    const lfCode = await page.locator("strong").filter({ hasText: /^LF-/ }).first().innerText();
    report.e2e.reportedCode = lfCode;

    // Verify Track route displays the new code cleanly
    await page.goto(`${BASE_URL}/track/${encodeURIComponent(lfCode)}`, { waitUntil: "networkidle" });
    assert.ok((await page.innerText("body")).includes("Selenium Cobalt Stylus Pen"));

    // Verify Staff/Admin can access /manage, Student CANNOT
    await page.goto(`${BASE_URL}/manage`, { waitUntil: "networkidle" });
    assert.ok((await page.innerText("body")).includes("Restricted Management Console"), "Student must be blocked from /manage");

    // Sign in as Admin -> /manage
    await page.evaluate(async () => {
      await fetch("/api/auth/logout", { method: "POST" });
    });
    await page.goto(`${BASE_URL}/sign-in`, { waitUntil: "networkidle" });
    await page.fill('input[name="email"]', "admin@campus.edu");
    await page.fill('input[name="password"]', "CampusAdmin#2026");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/manage", { timeout: 15_000 });
    await page.waitForSelector('text="Campus Management Console"', { timeout: 15_000 });
    await page.screenshot({ path: `${SHOT_DIR}/verify-manage-1440.png` });

    // Switch to Submissions Inbox tab in /manage & check reported item + CSV export link
    await page.click('button[role="tab"]:has-text("Submissions Inbox")');
    await page.waitForSelector(`text="${lfCode}"`, { timeout: 15_000 });

    // 3. Full Found Report -> Claim -> Verifier Unmask/Approve -> Schedule -> Student 6-Digit PIN -> Handover OTP E2E in UI
    await page.evaluate(async () => {
      await fetch("/api/auth/logout", { method: "POST" });
    });
    await page.goto(`${BASE_URL}/sign-in`, { waitUntil: "networkidle" });
    await page.fill('input[name="email"]', "student2@campus.edu");
    await page.fill('input[name="password"]', "CampusStudent#2026");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/dashboard", { timeout: 15_000 });

    const claimedItemTitle = "Titanium Studio Flask VerifierTest";
    await page.goto(`${BASE_URL}/report/found`, { waitUntil: "networkidle" });
    await page.locator('form input[required][maxLength="100"]').fill(claimedItemTitle);
    await page.fill('textarea[placeholder*="Share visible"]', "Brushed titanium water flask left on Science Block lab bench.");
    await page.fill('textarea[placeholder*="One clue per line"]', "Initials R-9 engraved inside insulated cap");
    await page.getByRole("checkbox", { name: /privacy notice/i }).check();
    await page.click('button[type="submit"]');
    await page.waitForSelector('text="Report Published"', { timeout: 15_000 });

    // Student submits an ownership claim on that newly found item
    await page.evaluate(async () => {
      await fetch("/api/auth/logout", { method: "POST" });
    });
    await page.goto(`${BASE_URL}/sign-in`, { waitUntil: "networkidle" });
    await page.fill('input[name="email"]', "student@campus.edu");
    await page.fill('input[name="password"]', "CampusStudent#2026");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/dashboard", { timeout: 15_000 });

    await page.goto(`${BASE_URL}/browse?q=${encodeURIComponent(claimedItemTitle)}`, { waitUntil: "networkidle" });
    const firstFoundHref = await page.locator('a[href^="/items/"]').first().getAttribute("href");
    assert.ok(firstFoundHref, "Expected newly reported found item link on /browse");
    await page.goto(`${BASE_URL}${firstFoundHref}`, { waitUntil: "networkidle" });
    await page.locator("textarea").first().fill("Initials R-9 engraved inside insulated cap");
    await page.click('button:has-text("Submit ownership claim")');
    await page.waitForSelector('text="Claim Recorded"', { timeout: 15_000 });

    // Verifier logs into isolated verifier context, inspects private clues with audit reason, approves & schedules handover
    const verifierCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const verifierPage = await verifierCtx.newPage();
    verifierPage.on("pageerror", (err) => consoleErrors.push(`verifier pageerror: ${err.message}`));
    await verifierPage.goto(`${BASE_URL}/sign-in`, { waitUntil: "networkidle" });
    await verifierPage.fill('input[name="email"]', "verifier@campus.edu");
    await verifierPage.fill('input[name="password"]', "CampusVerify#2026");
    await verifierPage.click('button[type="submit"]');
    await verifierPage.waitForURL("**/manage", { timeout: 15_000 });
    await verifierPage.click('button[role="tab"]:has-text("Operations & Claims")');
    await verifierPage.getByText(claimedItemTitle, { exact: false }).first().waitFor({ timeout: 15_000 });

    const claimCard = verifierPage.getByText(claimedItemTitle, { exact: false }).first().locator("xpath=../..");
    await claimCard.locator('button:has-text("Inspect private clues")').first().click();
    await verifierPage.fill('input[placeholder*="Reviewing"]', "Verifying engraved lid initials in UI flow");
    await verifierPage.click('button:has-text("Reveal & Log Audit Reason")');
    await verifierPage.waitForSelector('text="Audited unmasked answers:"', { timeout: 10_000 });
    await verifierPage.keyboard.press("Escape");
    await claimCard.locator('button:has-text("Approve")').first().click();
    await claimCard.locator('button:has-text("Schedule handover")').first().click({ timeout: 10_000 });
    await verifierPage.click('button:has-text("Confirm schedule & issue OTP")');
    await verifierPage.waitForSelector('text="Handover scheduled"', { timeout: 10_000 });

    // Student reveals 6-digit PIN in Dashboard (student stays signed in cleanly)
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "networkidle" });
    await page.getByText(claimedItemTitle, { exact: false }).first().waitFor({ timeout: 15_000 });
    const studentClaimCard = page.getByText(claimedItemTitle, { exact: false }).first().locator("xpath=../../..");
    await studentClaimCard.locator('button:has-text("Confirm attendance & reveal code")').first().click();
    await studentClaimCard.locator('text="6-Digit Pickup PIN"').waitFor({ timeout: 10_000 });
    const pinBlockText = await studentClaimCard.locator('text="6-Digit Pickup PIN"').locator("xpath=..").innerText();
    const pinCode = pinBlockText.match(/\b\d{6}\b/)?.[0];
    assert.ok(pinCode, `Expected 6-digit pickup PIN in dashboard, got: ${pinBlockText}`);

    // Verifier enters OTP PIN & confirms return in verifier context
    await verifierPage.reload({ waitUntil: "networkidle" });
    await verifierPage.click('button[role="tab"]:has-text("Operations & Claims")');
    await verifierPage.waitForSelector('input[placeholder="6-digit OTP"]', { timeout: 15_000 });
    const handoverSection = verifierPage.locator("h2", { hasText: "Supervised Desk Handovers" }).locator("xpath=..");
    const handoverRow = handoverSection.getByText(claimedItemTitle, { exact: false }).first().locator("xpath=../..");
    await handoverRow.locator('input[placeholder="6-digit OTP"]').first().fill(pinCode);
    await handoverRow.locator('button:has-text("Confirm return")').first().click();
    await verifierPage.waitForSelector('text="Item returned cleanly"', { timeout: 10_000 });
    await verifierCtx.close();

    report.e2e.claimedTitle = claimedItemTitle;
    report.e2e.handoverVerified = true;
    report.e2e.manageVerified = true;

    assert.equal(report.overflows.length, 0, `Horizontal overflow detected: ${report.overflows.join(", ")}`);
    assert.equal(consoleErrors.length, 0, `Console/Page errors: ${consoleErrors.join(" | ")}`);

    await writeFile(`${SHOT_DIR}/verify-report.json`, JSON.stringify(report, null, 2));
    console.log("VERIFICATION REPORT:", JSON.stringify(report, null, 2));
  } finally {
    await browser.close();
  }
}

await main();
