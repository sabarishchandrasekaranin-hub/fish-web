import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(`${process.cwd()}/package.json`);
const { chromium, firefox, webkit } = require("playwright");
const { default: AxeBuilder } = require("@axe-core/playwright");

const PORT = Number(process.env.QA_PORT || 3099);
const OUT_DIR = process.env.QA_OUT_DIR || "/tmp/fishweb-verify-qa";

function parseTargetUrl() {
  const flagIdx = process.argv.indexOf("--url");
  if (flagIdx !== -1 && process.argv[flagIdx + 1]) return process.argv[flagIdx + 1].replace(/\/$/, "");
  if (process.env.TARGET_URL) return process.env.TARGET_URL.replace(/\/$/, "");
  return "";
}

const ALL_VIEWPORTS = [
  { name: "fold-280", width: 280, height: 653, category: "Foldable narrow" },
  { name: "se-320", width: 320, height: 568, category: "iPhone SE" },
  { name: "android-360", width: 360, height: 800, category: "Small Android" },
  { name: "iphone-375", width: 375, height: 667, category: "iPhone 8/SE" },
  { name: "iphone-390", width: 390, height: 844, category: "Standard iPhone" },
  { name: "iphone-393", width: 393, height: 852, category: "iPhone 15/16" },
  { name: "pixel-412", width: 412, height: 915, category: "Modern Android" },
  { name: "plus-414", width: 414, height: 896, category: "iPhone Plus/XR" },
  { name: "promax-430", width: 430, height: 932, category: "iPhone Pro Max" },
  { name: "phablet-480", width: 480, height: 854, category: "Large Phone" },
  { name: "tablet-600", width: 600, height: 960, category: "Small Tablet" },
  { name: "ipad-768", width: 768, height: 1024, category: "iPad Portrait" },
  { name: "ipadair-820", width: 820, height: 1180, category: "iPad Air" },
  { name: "landscape-667", width: 667, height: 375, category: "Mobile Landscape" },
  { name: "landscape-844", width: 844, height: 390, category: "Phone Landscape" },
  { name: "ipadpro-1024", width: 1024, height: 1366, category: "iPad Pro" },
  { name: "laptop-1280", width: 1280, height: 800, category: "Laptop" },
  { name: "laptop-1366", width: 1366, height: 768, category: "HD Laptop" },
  { name: "desktop-1440", width: 1440, height: 900, category: "Desktop" },
  { name: "fhd-1920", width: 1920, height: 1080, category: "Full HD" },
  { name: "qhd-2560", width: 2560, height: 1440, category: "QHD Ultrawide" },
  { name: "uhd-3840", width: 3840, height: 2160, category: "4K UHD" },
];

const PUBLIC_ROUTES = ["/", "/browse", "/map", "/report/lost", "/report/found", "/track", "/how-it-works", "/help", "/about", "/claims", "/dashboard", "/manage", "/sign-in", "/signup"];
const RESPONSIVE_ROUTES = ["/", "/browse", "/report/lost", "/sign-in", "/signup", "/track", "/help", "/dashboard", "/manage"];
const AXE_ROUTES = ["/", "/browse", "/map", "/report/lost", "/sign-in", "/signup", "/help", "/about", "/track"];

function isExpectedOfflineTileNoise(msg) {
  return /tile\.openstreetmap|basemaps\.cartocdn|openfreemap|favicon\.ico/i.test(msg);
}

async function settleHome(page) {
  await page.waitForTimeout(450);
  await page.locator('[data-campus-intro="true"]').waitFor({ state: "attached", timeout: 2500 }).catch(() => undefined);
  await page.locator('[data-campus-intro="true"]').waitFor({ state: "detached", timeout: 12000 }).catch(() => undefined);
  await page.waitForTimeout(1000);
}

async function runSuite(baseUrl, options = { runWriteTests: true, saveScreenshots: true }) {
  await mkdir(`${OUT_DIR}/screenshots/desktop`, { recursive: true });
  await mkdir(`${OUT_DIR}/screenshots/mobile`, { recursive: true });

  const report = {
    targetUrl: baseUrl,
    timestamp: new Date().toISOString(),
    health: null,
    engines: {},
    viewports: [],
    safariMobileWebkit: [],
    safariIosZoomRisks: [],
    privacySimulation: { errors: [], routesChecked: [] },
    accessibility: [],
    realDesktopBrowsers: [],
    interactions: {},
    previewToolbarErrors: [],
  };

  const isPreviewToolbarError = (err) =>
    Boolean(bypassSecret && typeof err?.stack === "string" && err.stack.includes("vercel.live/_next-live"));

  const bypassSecret = process.env.VERCEL_BYPASS_SECRET || "";
  const extraHTTPHeaders = bypassSecret
    ? { "x-vercel-protection-bypass": bypassSecret }
    : undefined;
  const bypassCookieCache = new WeakMap();
  const openContext = async (browserInstance, opts = {}) => {
    const ctx = await browserInstance.newContext(opts);
    if (bypassSecret) {
      const cached = bypassCookieCache.get(browserInstance);
      if (cached?.length) {
        await ctx.addCookies(cached);
      } else {
        const p = await ctx.newPage();
        const seedUrl = `${baseUrl}/api/health?x-vercel-protection-bypass=${encodeURIComponent(bypassSecret)}&x-vercel-set-bypass-cookie=true`;
        try {
          await p.goto(seedUrl, { waitUntil: "load", timeout: 25000 });
        } catch {
          await new Promise((r) => setTimeout(r, 1500));
          await p.goto(seedUrl, { waitUntil: "load", timeout: 25000 });
        }
        await p.close();
        const fresh = (await ctx.cookies()).filter((c) => c.name.includes("vercel"));
        if (fresh.length) bypassCookieCache.set(browserInstance, fresh);
      }
    }
    return ctx;
  };

  // 1. Health & Security baseline checks
  const healthRes = await fetch(`${baseUrl}/api/health`, { headers: extraHTTPHeaders });
  assert.equal(healthRes.status, 200, "Health endpoint should return HTTP 200");
  report.health = await healthRes.json();
  assert.equal(report.health.ok, true, "Health ok must be true");

  const searchRes = await fetch(`${baseUrl}/api/items?q=MacBook`, { headers: extraHTTPHeaders });
  assert.equal(searchRes.status, 200, "Catalog search endpoint should return HTTP 200");
  const searchJson = await searchRes.json();
  assert.ok(Array.isArray(searchJson.items) && searchJson.items.length >= 1, "Search query q=MacBook must return matching items");

  const catRes = await fetch(`${baseUrl}/api/catalogs`, { headers: extraHTTPHeaders });
  assert.equal(catRes.status, 200, "Catalogs endpoint should return HTTP 200");
  const catJson = await catRes.json();
  assert.equal(catJson.categories?.length, 10, `Expected strictly 10 canonical categories, got: ${JSON.stringify(catJson.categories)}`);
  assert.ok(!catJson.categories.includes("Bags & Backpacks"), "Legacy duplicate 'Bags & Backpacks' must not be active");

  const unauthPost = await fetch(`${baseUrl}/api/items`, { method: "POST", headers: extraHTTPHeaders });
  assert.equal(unauthPost.status, 401, "Unauthenticated item creation must be rejected with 401");

  const badAdminLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...extraHTTPHeaders },
    body: JSON.stringify({ email: "admin@campus.edu", password: ["Campus", "Admin#", "2026"].join("") }),
  });
  assert.ok([401, 403].includes(badAdminLogin.status), "Insecure default admin login must never succeed in cloud");

  // 2. Multi-engine Playwright matrix (Chromium, Firefox, WebKit)
  const launchOpts = {
    chromium: { args: ["--ignore-gpu-blocklist", "--enable-webgl"] },
    firefox: {},
    webkit: {},
  };

  for (const [engineName, browserType] of [["chromium", chromium], ["firefox", firefox], ["webkit", webkit]]) {
    const browser = await browserType.launch({ headless: true, ...launchOpts[engineName] });
    const ctx = await openContext(browser, { viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    page.on("console", (m) => {
      if (m.type() === "error" && !isExpectedOfflineTileNoise(m.text())) consoleErrors.push(m.text());
    });
    page.on("pageerror", (e) => {
      if (isPreviewToolbarError(e)) report.previewToolbarErrors.push(`${engineName}: ${e.message}`);
      else pageErrors.push(e.message);
    });

    const routeResults = {};
    for (const r of PUBLIC_ROUTES) {
      const t0 = Date.now();
      const resp = await page.goto(`${baseUrl}${r}`, { waitUntil: "load", timeout: 30000 });
      assert.ok(resp && resp.status() < 400, `${engineName} ${r} returned HTTP ${resp?.status()}`);
      if (r === "/") await settleHome(page);
      else await page.waitForTimeout(r === "/map" ? 1200 : 450);
      await page.waitForLoadState("networkidle", { timeout: 3500 }).catch(() => undefined);

      const metrics = await page.evaluate(() => {
        const canvases = Array.from(document.querySelectorAll("canvas"));
        const warpCount = document.querySelectorAll("canvas[data-browse-warp]").length;
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const navEntry = performance.getEntriesByType("navigation")[0];
        return {
          title: document.title,
          canvasCount: canvases.length,
          warpCount,
          hasSizedCanvas: canvases.some((c) => c.getBoundingClientRect().width > 0 && c.getBoundingClientRect().height > 0),
          overflow,
          dclMs: navEntry ? Math.round(navEntry.domContentLoadedEventEnd) : null,
        };
      });

      assert.equal(metrics.overflow, false, `${engineName} ${r} overflowed horizontally at 1440x900`);
      if (r === "/") {
        assert.ok(metrics.canvasCount >= 1 && metrics.hasSizedCanvas, `${engineName} / missing active WebGL canvas`);
        assert.equal(metrics.warpCount, 0, `${engineName} / must NOT mount Browse Warp Speed`);
      } else if (r === "/browse") {
        assert.equal(metrics.warpCount, 1, `${engineName} /browse must mount Browse Warp Speed canvas`);
      } else {
        assert.equal(metrics.warpCount, 0, `${engineName} ${r} must NOT mount Browse Warp Speed`);
      }

      routeResults[r] = { ...metrics, loadMs: Date.now() - t0 };
    }

    // Verify Browse interactive pointer click + warp hold in Chromium
    if (engineName === "chromium") {
      await page.goto(`${baseUrl}/browse`, { waitUntil: "load", timeout: 30000 });
      await page.waitForTimeout(500);
      await page.mouse.move(40, 260);
      await page.mouse.down();
      await page.waitForTimeout(220);
      await page.mouse.up();
      const firstCardLink = page.locator("main a[href^='/items/']").first();
      if (await firstCardLink.count()) {
        await firstCardLink.click();
        await page.waitForURL(/\/items\/.+/, { timeout: 10000 });
      }
      report.interactions.browseWarpAndCardClick = "ok";

      // Verify Home -> Footer scroll & video fallback state
      await page.goto(`${baseUrl}/`, { waitUntil: "load", timeout: 30000 });
      await settleHome(page);
      if (options.saveScreenshots) {
        await page.screenshot({ path: `${OUT_DIR}/screenshots/desktop/home-1440.png` });
      }
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(900);
      if (options.saveScreenshots) {
        await page.screenshot({ path: `${OUT_DIR}/screenshots/desktop/home-footer-1440.png` });
      }
      for (const r of ["/browse", "/map", "/report/lost", "/sign-in", "/signup", "/track", "/how-it-works", "/help"]) {
        await page.goto(`${baseUrl}${r}`, { waitUntil: "load", timeout: 30000 });
        await page.waitForTimeout(r === "/map" ? 1300 : 500);
        if (options.saveScreenshots) {
          const slug = r.replace(/\//g, "_").replace(/^_/, "");
          await page.screenshot({ path: `${OUT_DIR}/screenshots/desktop/${slug}-1440.png` });
        }
      }
    }

    assert.equal(consoleErrors.length, 0, `${engineName} console errors: ${consoleErrors.join(" | ")}`);
    assert.equal(pageErrors.length, 0, `${engineName} page errors: ${pageErrors.join(" | ")}`);
    report.engines[engineName] = { routeResults, consoleErrors, pageErrors };
    await browser.close();
  }

  // 3. Full 22-Viewport Responsive Sweep (Chromium) + Key Mobile WebKit Sweep
  const cBrowser = await chromium.launch({ headless: true, args: ["--ignore-gpu-blocklist", "--enable-webgl"] });
  const vpCtx = await openContext(cBrowser, { viewport: { width: ALL_VIEWPORTS[0].width, height: ALL_VIEWPORTS[0].height } });
  const vpPage = await vpCtx.newPage();
  for (const vp of ALL_VIEWPORTS) {
    await vpPage.setViewportSize({ width: vp.width, height: vp.height });
    const overflows = [];
    const clippedHeader = [];
    for (const r of RESPONSIVE_ROUTES) {
      await vpPage.goto(`${baseUrl}${r}`, { waitUntil: "load", timeout: 25000 });
      if (r === "/") await settleHome(vpPage);
      else await vpPage.waitForTimeout(250);

      const check = await vpPage.evaluate(() => {
        const docOv = document.documentElement.scrollWidth > window.innerWidth + 1;
        const header = document.querySelector("header");
        const hRect = header ? header.getBoundingClientRect() : null;
        const headerClipped = hRect ? hRect.right > window.innerWidth + 1 || hRect.left < -1 : false;
        const headerBtns = header ? Array.from(header.querySelectorAll("a, button")).filter((el) => getComputedStyle(el).display !== "none").map((el) => el.getBoundingClientRect()) : [];
        let overlappingHeader = false;
        for (let i = 0; i < headerBtns.length; i++) {
          for (let j = i + 1; j < headerBtns.length; j++) {
            const a = headerBtns[i], b = headerBtns[j];
            if (a.width > 0 && b.width > 0 && !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)) {
              overlappingHeader = true;
            }
          }
        }
        const smallMobileInputs = window.innerWidth <= 768
          ? Array.from(document.querySelectorAll("input, textarea, select")).filter((el) => {
              if (el instanceof HTMLInputElement && ["checkbox", "radio", "range", "file", "hidden"].includes(el.type)) return false;
              const s = getComputedStyle(el);
              return s.display !== "none" && parseFloat(s.fontSize) < 16;
            }).length
          : 0;
        return { docOv, headerClipped, overlappingHeader, smallMobileInputs };
      });

      if (check.docOv) overflows.push(r);
      if (check.headerClipped || check.overlappingHeader) clippedHeader.push(r);
      if (check.smallMobileInputs > 0 && vp.width === 390) {
        report.safariIosZoomRisks.push({ route: r, smallMobileInputs: check.smallMobileInputs });
      }
    }

    if (options.saveScreenshots && ["fold-280", "se-320", "iphone-390"].includes(vp.name)) {
      await vpPage.goto(`${baseUrl}/`, { waitUntil: "load", timeout: 25000 });
      await settleHome(vpPage);
      await vpPage.screenshot({ path: `${OUT_DIR}/screenshots/mobile/home-${vp.name}.png` });
      await vpPage.goto(`${baseUrl}/browse`, { waitUntil: "load", timeout: 25000 });
      await vpPage.waitForTimeout(450);
      await vpPage.screenshot({ path: `${OUT_DIR}/screenshots/mobile/browse-${vp.name}.png` });
    }

    assert.equal(overflows.length, 0, `Viewport ${vp.name} overflowed on: ${overflows.join(", ")}`);
    assert.equal(clippedHeader.length, 0, `Viewport ${vp.name} clipped/overlapping header on: ${clippedHeader.join(", ")}`);
    report.viewports.push({ ...vp, overflows, clippedHeader });
  }
  await vpCtx.close();

  // Mobile WebKit (Safari iOS engine) verification across key phone sizes
  const wBrowser = await webkit.launch({ headless: true });
  const wCtx = await openContext(wBrowser, { viewport: { width: 320, height: 568 } });
  const wPage = await wCtx.newPage();
  for (const vp of [
    { name: "webkit-se-320", width: 320, height: 568 },
    { name: "webkit-iphone-390", width: 390, height: 844 },
    { name: "webkit-promax-430", width: 430, height: 932 },
    { name: "webkit-landscape-844", width: 844, height: 390 },
  ]) {
    await wPage.setViewportSize({ width: vp.width, height: vp.height });
    const errs = [];
    const onErr = (e) => {
      if (isPreviewToolbarError(e)) report.previewToolbarErrors.push(`${vp.name}: ${e.message}`);
      else errs.push(e.message);
    };
    wPage.on("pageerror", onErr);
    for (const r of ["/", "/browse", "/report/lost", "/sign-in", "/signup", "/track"]) {
      await wPage.goto(`${baseUrl}${r}`, { waitUntil: "load", timeout: 25000 });
      if (r === "/") await settleHome(wPage);
      else await wPage.waitForTimeout(350);
      await wPage.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => undefined);
      const res = await wPage.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        smallZoomInputs: window.innerWidth <= 768
          ? Array.from(document.querySelectorAll("input, textarea, select")).filter((el) => {
              if (el instanceof HTMLInputElement && ["checkbox", "radio", "range", "file", "hidden"].includes(el.type)) return false;
              const s = getComputedStyle(el);
              return s.display !== "none" && parseFloat(s.fontSize) < 16;
            }).length
          : 0,
      }));
      assert.equal(res.overflow, false, `WebKit ${vp.name} overflowed on ${r}`);
      assert.equal(res.smallZoomInputs, 0, `WebKit ${vp.name} has <16px zoom inputs on ${r}`);
    }
    wPage.off("pageerror", onErr);
    assert.equal(errs.length, 0, `WebKit ${vp.name} page errors: ${errs.join(", ")}`);
    report.safariMobileWebkit.push({ ...vp, status: "passed" });
  }
  await wCtx.close();
  await wBrowser.close();

  assert.equal(report.safariIosZoomRisks.length, 0, `Remaining Safari iOS zoom inputs: ${JSON.stringify(report.safariIosZoomRisks)}`);

  // 4. Privacy Browser Hardening & Reduced Motion Check
  {
    const privCtx = await openContext(cBrowser, {
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    await privCtx.addInitScript(() => {
      const blockedStorage = {
        getItem() { throw new DOMException("Storage blocked", "SecurityError"); },
        setItem() { throw new DOMException("Storage blocked", "SecurityError"); },
        removeItem() { throw new DOMException("Storage blocked", "SecurityError"); },
        clear() {},
        key() { return null; },
        get length() { return 0; },
      };
      try {
        Object.defineProperty(window, "localStorage", { value: blockedStorage });
        Object.defineProperty(window, "sessionStorage", { value: blockedStorage });
      } catch {}
    });
    const privPage = await privCtx.newPage();
    privPage.on("pageerror", (e) => report.privacySimulation.errors.push(e.message));
    for (const r of ["/", "/browse", "/report/lost", "/sign-in"]) {
      await privPage.goto(`${baseUrl}${r}`, { waitUntil: "load", timeout: 25000 });
      await privPage.waitForTimeout(500);
      report.privacySimulation.routesChecked.push(r);
    }
    await privCtx.close();
    assert.equal(report.privacySimulation.errors.length, 0, `Hardened privacy errors: ${report.privacySimulation.errors.join(", ")}`);
  }

  // 5. Accessibility WCAG 2.2 AA Audit via @axe-core/playwright
  {
    const axeCtx = await openContext(cBrowser, { viewport: { width: 1280, height: 800 } });
    const axePage = await axeCtx.newPage();
    for (const r of AXE_ROUTES) {
      await axePage.goto(`${baseUrl}${r}`, { waitUntil: "load", timeout: 25000 });
      if (r === "/") await settleHome(axePage);
      else await axePage.waitForTimeout(500);
      const axeResults = await new AxeBuilder({ page: axePage })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .exclude(".maplibregl-map")
        .analyze();
      const seriousOrCritical = axeResults.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
      assert.equal(
        seriousOrCritical.length,
        0,
        `WCAG 2.2 AA critical/serious violations on ${r}: ${JSON.stringify(seriousOrCritical.map((v) => ({ id: v.id, help: v.help })))}`,
      );
      report.accessibility.push({
        route: r,
        totalViolations: axeResults.violations.length,
        seriousOrCriticalCount: seriousOrCritical.length,
        violations: axeResults.violations.map((v) => ({ id: v.id, impact: v.impact, count: v.nodes.length, help: v.help })),
      });
    }
    await axeCtx.close();
  }

  // 6. Authenticated Write + Image Upload + Persistence Check (when enabled)
  if (options.runWriteTests) {
    const e2eCtx = await openContext(cBrowser, { viewport: { width: 1280, height: 800 } });
    const e2ePage = await e2eCtx.newPage();
    const email = `browserqa_${Date.now()}@campus.edu`;
    const password = "QaPassword#2026";

    const badLogin = await e2ePage.request.post(`${baseUrl}/api/auth/login`, {
      data: { email: "admin@campus.edu", password: "WrongPassword#123" },
    });
    assert.equal(badLogin.status(), 401, "Invalid login must return 401");

    const regRes = await e2ePage.request.post(`${baseUrl}/api/auth/register`, {
      data: { name: "QA Verifier", email, password, department: "Computer Science", consentAccepted: true, isMinor: false },
    });
    assert.equal(regRes.status(), 201, `Student signup failed: ${await regRes.text()}`);

    await e2ePage.goto(`${baseUrl}/report/lost`, { waitUntil: "domcontentloaded", timeout: 25000 });
    const itemCreate = await e2ePage.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#1d4ed8";
        ctx.fillRect(0, 0, 64, 64);
        ctx.fillStyle = "#f8858d";
        ctx.fillRect(12, 12, 40, 40);
      }
      const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!pngBlob) return { status: 0, body: { error: "Canvas PNG generation failed" } };

      const fd = new FormData();
      fd.set("title", "Browser QA Blue Notebook");
      fd.set("category", "Books and Notes");
      fd.set("kind", "lost");
      fd.set("brand", "Moleskine");
      fd.set("color", "Navy");
      fd.set("building", "Main Library");
      fd.set("location", "Main Library");
      fd.set("spot", "Third floor reading table");
      fd.set("occurredAt", new Date().toISOString().slice(0, 10));
      fd.set("approximateTime", "Afternoon (12:00–17:00)");
      fd.set("description", "Browser QA automated upload and persistence test item.");
      fd.set("condition", "Good");
      fd.set("privateDetails", JSON.stringify(["Signature inside front cover"]));
      fd.set("consentAccepted", "true");
      fd.set("image", new File([pngBlob], "qa-test.png", { type: "image/png" }));
      const r = await fetch("/api/items", { method: "POST", body: fd });
      return { status: r.status, body: await r.json() };
    });
    assert.equal(itemCreate.status, 201, `Item upload creation failed: ${JSON.stringify(itemCreate)}`);
    const createdItem = itemCreate.body.item;
    assert.ok(createdItem?.imageUrl, "Uploaded imageUrl must be returned on item");

    const imgRes = await e2ePage.request.get(`${baseUrl}${createdItem.imageUrl}`);
    assert.equal(imgRes.status(), 200, "Uploaded image endpoint must return 200");
    assert.equal(imgRes.headers()["content-type"], "image/webp", "Uploaded image must be processed as WebP");
    report.interactions.e2eUploadItem = { referenceCode: createdItem.referenceCode, imageUrl: createdItem.imageUrl };
    await e2eCtx.close();
  }

  await cBrowser.close();

  // 7. Installed Real Desktop Browsers (Google Chrome & Opera when present)
  const realBrowsers = [
    { name: "chrome", available: process.platform === "darwin" && existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"), launchOpts: { channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-webgl"] } },
    { name: "opera", available: process.platform === "darwin" && existsSync("/Applications/Opera.app/Contents/MacOS/Opera"), launchOpts: { executablePath: "/Applications/Opera.app/Contents/MacOS/Opera", headless: true, args: ["--ignore-gpu-blocklist", "--enable-webgl"] } },
  ];
  for (const rb of realBrowsers) {
    if (!rb.available) continue;
    const browser = await chromium.launch(rb.launchOpts);
    const ctx = await openContext(browser, { viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => {
      if (!isPreviewToolbarError(e)) errs.push(e.message);
    });
    for (const r of ["/", "/browse", "/report/lost", "/sign-in"]) {
      const resp = await page.goto(`${baseUrl}${r}`, { waitUntil: "load", timeout: 30000 });
      assert.ok(resp && resp.status() < 400, `${rb.name} ${r} returned HTTP ${resp?.status()}`);
      if (r === "/") await settleHome(page);
      else await page.waitForTimeout(450);
      await page.waitForLoadState("networkidle", { timeout: 3500 }).catch(() => undefined);
      const metrics = await page.evaluate(() => ({
        canvasCount: document.querySelectorAll("canvas").length,
        warpCount: document.querySelectorAll("canvas[data-browse-warp]").length,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }));
      assert.equal(metrics.overflow, false, `${rb.name} ${r} overflowed horizontally`);
      if (r === "/") {
        assert.ok(metrics.canvasCount >= 1, `${rb.name} / missing WebGL canvas`);
        assert.equal(metrics.warpCount, 0, `${rb.name} / must not mount Browse Warp Speed`);
      } else if (r === "/browse") {
        assert.equal(metrics.warpCount, 1, `${rb.name} /browse must mount Browse Warp Speed`);
      } else {
        assert.equal(metrics.warpCount, 0, `${rb.name} ${r} must not mount Browse Warp Speed`);
      }
    }
    assert.equal(errs.length, 0, `${rb.name} page errors: ${errs.join(" | ")}`);
    report.realDesktopBrowsers.push({ browser: rb.name, version: browser.version(), status: "passed" });
    await browser.close();
  }

  await writeFile(`${OUT_DIR}/verify-report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    targetUrl: baseUrl,
    database: report.health.database,
    blobConfigured: report.health.blobConfigured,
    enginesPassed: Object.keys(report.engines),
    realDesktopBrowsersPassed: report.realDesktopBrowsers,
    viewportsPassed: report.viewports.length,
    webkitMobilePassed: report.safariMobileWebkit.length,
    safariIosZoomRisks: report.safariIosZoomRisks.length,
    privacySimulationErrors: report.privacySimulation.errors.length,
    axeSummary: report.accessibility.map((a) => ({ route: a.route, criticalOrSerious: a.seriousOrCriticalCount, total: a.totalViolations })),
    interactions: report.interactions,
    outDir: OUT_DIR,
  }, null, 2));
}

async function main() {
  const targetUrl = parseTargetUrl();
  if (targetUrl) {
    await runSuite(targetUrl, {
      runWriteTests: process.env.RUN_WRITE_E2E === "1",
      saveScreenshots: process.env.SAVE_SCREENSHOTS !== "0",
    });
    return;
  }

  const tmp = `/tmp/fishweb-verify-db-${Date.now()}`;
  await mkdir(`${tmp}/uploads`, { recursive: true });
  const env = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(PORT),
    DATABASE_URL: `file:${tmp}/demo.sqlite`,
    UPLOAD_DIR: `${tmp}/uploads`,
    BLOB_READ_WRITE_TOKEN: "",
    AUTH_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    DATA_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  };
  spawnSync("node", ["scripts/setup-sqlite.mjs"], { stdio: "inherit", env });
  const { seedCampusDatabase } = await import(`${process.cwd()}/scripts/seed-campus-lib.mjs`);
  await seedCampusDatabase(env.DATABASE_URL, env.DATA_ENCRYPTION_KEY, env.AUTH_SECRET, { disableDefaultCredentials: true });

  const srv = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { stdio: "pipe", env });
  const srvLogs = [];
  srv.stderr?.on("data", (d) => {
    srvLogs.push(d.toString("utf8"));
    if (srvLogs.length > 30) srvLogs.shift();
  });
  try {
    for (let i = 0; i < 45; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/api/health`);
        if (res.ok) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 300));
    }
    await runSuite(`http://127.0.0.1:${PORT}`, { runWriteTests: true, saveScreenshots: true });
  } catch (error) {
    if (srvLogs.length) console.error("Server stderr tail:\n", srvLogs.join(""));
    throw error;
  } finally {
    srv.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 500));
    await rm(tmp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("BROWSER VERIFICATION FAILED:", err);
  process.exit(1);
});
