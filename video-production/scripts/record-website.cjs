const { createRequire } = require("node:module");
const { access, mkdir, writeFile } = require("node:fs/promises");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { resolve, join } = require("node:path");
const { performance } = require("node:perf_hooks");
const { randomBytes } = require("node:crypto");

const project = resolve(__dirname, "../..");
const { chromium } = createRequire(join(project, "package.json"))("playwright");
const browserPath = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const origin = process.env.PROMO_SITE || "http://127.0.0.1:3248";
if (new URL(origin).hostname !== "127.0.0.1") throw new Error("Only the isolated loopback site can be recorded");
const output = resolve(__dirname, "../raw");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const viewport = { width: 1920, height: 1080 };
const needs = process.argv.slice(2);
const captures = [];

async function open(page, path, ready) {
  await page.goto(origin + path, { waitUntil: "domcontentloaded" });
  if (ready) await ready.waitFor({ timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(450);
}

async function scroll(page, top, duration) {
  await page.evaluate(({ top, duration }) => new Promise((resolve) => {
    const from = window.scrollY;
    const destination = top < 0 ? document.documentElement.scrollHeight - window.innerHeight + top + 1 : top;
    const start = window.performance.now();
    const step = (at) => {
      const t = Math.min((at - start) / duration, 1);
      const eased = t < 0.5 ? 2 * t ** 2 : 1 - (-2 * t + 2) ** 2 / 2;
      window.scrollTo({ top: from + (destination - from) * eased, behavior: "instant" });
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  }), { top, duration });
}

async function center(page, locator, duration = 500, viewportFraction = 0.49) {
  const rect = await locator.boundingBox();
  if (!rect) throw new Error("Cannot center an invisible element");
  const top = await page.evaluate(() => window.scrollY);
  await scroll(page, Math.max(0, top + rect.y + rect.height / 2 - viewport.height * viewportFraction), duration);
}

async function saveVideo(name, frames, seconds) {
  const target = join(output, name + ".mp4");
  const ffmpeg = spawn("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", "60",
    "-c:v", "mjpeg", "-i", "pipe:0", "-an", "-c:v", "libx264",
    "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", target,
  ], { stdio: ["pipe", "inherit", "inherit"] });
  const finished = once(ffmpeg, "exit");
  let frame = 0;
  for (let i = 0; i < Math.round(seconds * 60); ++i) {
    while (frame + 1 < frames.length && frames[frame + 1].ms <= i / 60 * 1000) frame++;
    if (!ffmpeg.stdin.write(frames[frame].data)) await once(ffmpeg.stdin, "drain");
  }
  ffmpeg.stdin.end();
  const [code] = await finished;
  if (code !== 0) throw new Error("FFmpeg failed for " + name);
}

async function record(page, name, seconds, action = async () => {}) {
  if (needs.length && !needs.includes(name)) return action();
  if (process.env.PROMO_RESUME && await access(join(output, name + ".mp4")).then(() => true, () => false)) return action();
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  let started = performance.now();
  const onFrame = ({ data, sessionId }) => {
    const ms = performance.now() - started;
    frames.push({ ms, data: Buffer.from(data, "base64") });
    void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  };
  cdp.on("Page.screencastFrame", onFrame);
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 91, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  started = performance.now();
  let actionError;
  await Promise.all([delay(seconds * 1000), action().catch(error => { actionError = error; })]);
  await cdp.send("Page.stopScreencast");
  await cdp.detach();
  if (actionError) throw actionError;
  if (!frames.length) throw new Error("Chrome emitted no frames for " + name);
  await saveVideo(name, frames, seconds);
  captures.push({ name, seconds, capturedFrames: frames.length });
  console.log(JSON.stringify(captures.at(-1)));
}

async function session(browser, credentials) {
  const context = await browser.newContext({ viewport, reducedMotion: "no-preference", deviceScaleFactor: 1 });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.protocol === "blob:" || url.protocol === "data:" || url.origin === origin
      ? route.continue() : route.abort("blockedbyclient");
  });
  const identity = credentials ? await credentials(context) : null;
  return { context, page: await context.newPage(), identity };
}

async function click(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const rect = await locator.boundingBox();
  if (!rect) throw new Error("Cannot click a hidden element");
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2, { steps: 9 });
  await delay(100);
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
}

async function publicScenes(browser) {
  const { context, page } = await session(browser);
  try {
    await open(page, "/", page.locator("#campus-hero-title"));
    await page.locator(".peach-webgl canvas").waitFor({ timeout: 15000 });
    await page.locator('[aria-label="Preparing your campus experience"]').waitFor({ state: "hidden" });
    await page.waitForTimeout(750);
    await page.mouse.move(1850, 1000);
    await record(page, "01-home-hero", 7.5);
    await record(page, "02-fish-dive", 10, async () => {
      await delay(1000);
      await scroll(page, 2600, 6500);
      await delay(900);
    });
    const footerEnd = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    await scroll(page, Math.max(0, footerEnd - 850), 600);
    await delay(650);
    await record(page, "19-animated-footer", 8, async () => {
      await delay(700);
      await scroll(page, -1, 3700);
    });
    await open(page, "/browse", page.getByRole("heading", { name: /Search lost.*found/i }));
    const search = page.getByRole("searchbox", { name: /Search campus/i });
    await page.locator("canvas[data-browse-warp]").waitFor();
    await record(page, "03-browse-warp", 7, async () => {
      await delay(450);
      await page.mouse.move(8, 300);
      await page.mouse.down();
      await delay(2300);
      await page.mouse.up();
      await delay(950);
      await scroll(page, 220, 1400);
    });
    await scroll(page, 0, 280);
    await record(page, "04-search-filters", 10, async () => {
      await delay(550);
      await click(page, search);
      await search.pressSequentially("wallet", { delay: 130 });
      await delay(1050);
      await click(page, page.getByRole("button", { name: "Wallets", exact: true }).first());
      await delay(1200);
      await click(page, page.getByRole("button", { name: /Filters \+/ }).first());
      await delay(1000);
      await click(page, page.getByRole("button", { name: "List", exact: true }).first());
    });
  } finally {
    await context.close();
  }
}


async function register(context, name) {
  const email = name.toLowerCase().replaceAll(" ", ".") + "." + randomBytes(3).toString("hex") + "@example.test";
  const res = await context.request.post(origin + "/api/auth/register", {
    data: { name, email, password: randomBytes(16).toString("hex") + "9", consentAccepted: true },
  });
  if (res.status() !== 201) throw new Error("Synthetic registration failed: " + res.status());
  return (await res.json()).user;
}

async function api(context, path, method = "GET", data) {
  const response = await context.request.fetch(origin + path, { method, data });
  if (!response.ok()) throw new Error(method + " " + path + " returned " + response.status());
  return response.json();
}

async function workflowScenes(browser) {
  const { DatabaseSync } = require("node:sqlite");
  const dbPath = process.env.PROMO_DB || "/tmp/fish-promo-capture/promo.sqlite";
  if (!dbPath.startsWith("/tmp/")) throw new Error("Expected the disposable promo database in /tmp");
  const db = new DatabaseSync(dbPath);
  const student = await session(browser, context => register(context, "Riley Demo"));
  const finder = await session(browser, context => register(context, "Alex Demo"));
  const admin = await session(browser, context => register(context, "Morgan Demo"));
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(admin.identity.id);
  db.close();

  const report = async (actor, kind) => {
    const { page } = actor;
    const title = page.getByLabel("Item title", { exact: true });
    const building = page.locator("form select").first();
    await open(page, "/report/" + kind, page.locator("main h1"));
    await page.getByRole("button", { name: "Submit " + kind + " report" }).waitFor();
    const label = kind === "lost" ? "05-report-lost" : "06-report-found";
    const name = "Navy Zip Wallet";
    await record(page, label, 7.2, async () => {
      await delay(450);
      await title.pressSequentially(name, { delay: 61 });
      await click(page, page.getByRole("button", { name: "Wallets", exact: true }).first());
      await center(page, building, 730, 0.53);
      await delay(280);
      await building.focus();
      await building.selectOption("Main Library");
      await page.getByLabel(/Exact spot/).fill("Second-floor reading area");
      await delay(550);
    });
    await page.getByLabel(/Public description/).fill("Navy zip wallet with a rounded corner, near a reading desk at the Main Library.");
    await page.getByLabel(/Private ownership details/).fill("Tiny green crescent inside the coin pocket\nSilver x stitching under the lining");
    await page.locator('input[type="checkbox"]').check();
    if (kind === "found") {
      const upload = page.getByText(/Click to attach or drag photo/);
      await center(page, upload, 550, 0.46);
      await record(page, "07-photo-location", 7.0, async () => {
        await delay(650);
        await page.locator('input[type=file]').setInputFiles(join(output, "synthetic-wallet.jpg"));
        await page.getByAltText("Upload preview").waitFor();
        await delay(1300);
        await click(page, page.getByRole("button", { name: "Crop 1:1" }));
        await delay(600);
      });
    }
    const publish = page.getByRole("button", { name: "Submit " + kind + " report" });
    await center(page, publish, 480, 0.68);
    let item;
    const submit = async () => {
      await delay(340);
      const result = page.waitForResponse(response => response.url().endsWith("/api/items") && response.request().method() === "POST");
      await click(page, publish);
      const response = await result;
      if (response.status() !== 201) throw new Error(kind + " report " + response.status() + " " + (await response.json()).error);
      item = (await response.json()).item;
      await page.getByText("Report Published", { exact: true }).waitFor({ timeout: 6000 });
    };
    if (kind === "found") await record(page, "08-report-published", 6.2, submit);
    else await submit();
    return item;
  };

  try {
    await report(student, "lost");
    const found = await report(finder, "found");
    const page = student.page;
    await open(page, "/dashboard", page.getByRole("heading", { name: "Welcome back, Riley." }));
    const matches = page.getByRole("heading", { name: "Possible Matches for Your Reports" });
    if (!(await matches.count())) throw new Error("No verified matches appeared for the recorded pair");
    await center(page, matches, 500, 0.34);
    await record(page, "09-matches", 6.1);

    await open(page, "/items/" + found.id, page.getByRole("heading", { name: "Navy Zip Wallet", exact: true, level: 1 }));
    const claimForm = page.getByRole("heading", { name: "Claim this found item" });
    await center(page, claimForm, 480, 0.42);
    let claimId;
    let claimRef;
    await record(page, "10-claim-verification", 8, async () => {
      await delay(500);
      const inputs = page.locator("form textarea, form input[type=text], form input:not([type])");
      await inputs.first().fill("Tiny green crescent inside the coin pocket");
      if (await inputs.count() > 1) await inputs.nth(1).fill("Silver x stitching under the lining");
      await delay(1100);
      const result = page.waitForResponse(response => response.url().endsWith("/api/claims") && response.request().method() === "POST");
      await click(page, page.getByRole("button", { name: "Submit ownership claim" }));
      const response = await result;
      if (response.status() !== 201) throw new Error("Claim returned " + response.status());
      const { claim } = await response.json();
      claimId = claim.id;
      claimRef = claim.referenceCode;
      await page.getByText("Claim Recorded", { exact: true }).waitFor();
    });

    const manage = admin.page;
    await open(manage, "/manage", manage.getByRole("heading", { name: "Campus Management Console" }));
    await manage.getByText("Pending Claims", { exact: true }).waitFor();
    await record(manage, "14-management-overview", 6.0, async () => {
      await delay(1100);
      await scroll(manage, 205, 2600);
    });
    await scroll(manage, 0, 400);
    const inbox = manage.getByRole("tab", { name: /Submissions Inbox/ });
    await record(manage, "15-management-inbox", 6.5, async () => {
      await delay(450);
      await click(manage, inbox);
      await manage.getByText("Navy Zip Wallet", { exact: true }).first().waitFor();
      await delay(450);
      await scroll(manage, 180, 1200);
    });
    await click(manage, manage.getByRole("tab", { name: /Operations & Claims/ }));
    const claimHeading = manage.getByRole("heading", { name: /Claims Verification & Handover Scheduling/ });
    await claimHeading.waitFor();
    await scroll(manage, 185, 540);
    const approve = manage.getByRole("button", { name: "Approve", exact: true }).first();
    await record(manage, "16-staff-verification", 7.2, async () => {
      await delay(550);
      await approve.waitFor();
      const row = manage.getByText(claimRef, { exact: false }).first();
      await center(manage, row, 620, 0.52);
      await delay(500);
      const verified = await api(admin.context, "/api/admin/claims/" + claimId + "/review", "POST", { decision: "approve", note: "Synthetic ownership verified for the film." });
      if (verified.status && verified.status !== "approved") throw new Error("Unexpected approval status");
      await delay(700);
      await manage.reload({ waitUntil: "domcontentloaded" });
      await manage.getByRole("tab", { name: /Operations & Claims/ }).click();
      await claimHeading.waitFor();
    });

  } finally {
    await Promise.all([student.context.close(), finder.context.close(), admin.context.close()]);
  }
}


async function searchScene(browser) {
  const { context, page } = await session(browser);
  try {
    await open(page, "/browse", page.getByRole("heading", { name: /Search lost.*found/i }));
    await page.getByRole("button", { name: "Quick preview" }).first().waitFor();
    await page.evaluate(() => {
      const pointer = document.createElement("div");
      Object.assign(pointer.style, {
        position: "fixed", pointerEvents: "none", zIndex: "9999", width: "22px", height: "22px",
        border: "2px solid rgb(204 240 255 / 85%)", borderRadius: "50%", opacity: "0",
        marginLeft: "-11px", marginTop: "-11px", boxShadow: "0 0 12px rgb(64 194 236 / 65%)",
      });
      document.body.append(pointer);
      window.addEventListener("mousemove", event => {
        pointer.style.left = event.clientX + "px";
        pointer.style.top = event.clientY + "px";
        pointer.style.opacity = "1";
      });
      window.addEventListener("pointerdown", () => pointer.animate(
        [{ transform: "scale(1)" }, { transform: "scale(1.8)" }, { transform: "scale(1)" }],
        { duration: 330, easing: "ease-out" },
      ));
    });
    const search = page.getByRole("searchbox", { name: /Search campus/i });
    await record(page, "04-search-focused", 10, async () => {
      await delay(240);
      await click(page, search);
      await search.pressSequentially("navy zip wallet", { delay: 73 });
      const wallet = page.getByRole("heading", { name: "Navy Zip Wallet", exact: true });
      await wallet.first().waitFor({ timeout: 4500 });
      await delay(850);
      await click(page, page.getByRole("button", { name: "Wallets", exact: true }).first());
      await delay(1100);
      await click(page, page.getByRole("button", { name: /Filters \+/ }).first());
      await delay(1100);
      await click(page, page.getByRole("button", { name: "List", exact: true }).first());
    });
  } finally {
    await context.close();
  }
}


async function endingScenes(browser) {
  const { DatabaseSync } = require("node:sqlite");
  const path = process.env.PROMO_DB || "/tmp/fish-promo-capture/promo.sqlite";
  if (!path.startsWith("/tmp/")) throw new Error("Expected disposable fixture path");
  const db = new DatabaseSync(path);
  const claim = db.prepare(
    "SELECT c.id, c.referenceCode, c.claimantId FROM claims c JOIN items i ON i.id = c.itemId WHERE i.title = ? AND c.status IN ('approved','handover_scheduled') ORDER BY c.createdAt DESC LIMIT 1"
  ).get("Navy Zip Wallet");
  if (!claim) throw new Error("Run the workflow recording through claim approval first.");
  const student = await session(browser, async context => {
    const user = await register(context, "Student Demo Session");
    db.prepare("UPDATE sessions SET userId = ? WHERE userId = ?").run(claim.claimantId, user.id);
    return user;
  });
  const admin = await session(browser, async context => {
    const user = await register(context, "Casey Demo");
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
    return user;
  });
  db.close();
  const tracking = (page) => page.getByRole("heading", { name: "Navy Zip Wallet", exact: true, level: 2 });

  try {
    const page = student.page;
    await open(page, "/track/" + claim.referenceCode, tracking(page));
    await record(page, "11-tracking-timeline", 6.2, async () => {
      await delay(650);
      await scroll(page, 155, 2100);
    });

    await open(page, "/dashboard", page.getByRole("heading", { name: "Welcome back, Riley." }));
    await record(page, "12-student-dashboard", 6.2, async () => {
      await delay(700);
      await scroll(page, 216, 1800);
    });
    await scroll(page, 0, 350);
    const notifications = page.getByRole("button", { name: /^Notifications/ });
    await record(page, "13-notifications", 6.5, async () => {
      await delay(430);
      await click(page, notifications);
      await page.getByRole("heading", { name: "Notifications Inbox" }).waitFor({ timeout: 5000 });
      await page.getByText(/ownership claim has been approved/i).first().waitFor({ timeout: 5000 });
    });

    const manage = admin.page;
    await open(manage, "/manage", manage.getByRole("heading", { name: "Campus Management Console" }));
    await manage.getByText("Pending Claims", { exact: true }).waitFor({ timeout: 6000 });
    const operations = manage.getByRole("tab", { name: /Operations & Claims/ });
    await operations.click();
    await manage.getByRole("heading", { name: /Claims Verification & Handover Scheduling/ }).waitFor({ timeout: 12000 });
    const row = manage.locator("div").filter({ has: manage.getByText(claim.referenceCode, { exact: true }) })
      .filter({ has: manage.getByRole("button", { name: /Schedule handover/i }) }).last();
    const schedule = row.getByRole("button", { name: /Schedule handover/i });
    await schedule.scrollIntoViewIfNeeded({ timeout: 7000 });
    await record(manage, "17-handover-scheduling", 6.7, async () => {
      await delay(440);
      await click(manage, schedule);
      const dialog = manage.getByRole("dialog").filter({ has: manage.getByRole("heading", { name: /Schedule Supervised Campus Handover/ }) });
      await dialog.waitFor({ timeout: 6500 });
      await delay(550);
      await dialog.locator("select").first().selectOption("Main Library");
      await delay(1150);
      const scheduling = manage.waitForResponse(response => response.url().endsWith("/handover") && response.request().method() === "POST", { timeout: 6500 });
      await click(manage, dialog.getByRole("button", { name: /Confirm schedule/ }));
      const scheduled = await scheduling;
      if (!scheduled.ok()) throw new Error("Handover returned " + scheduled.status());
      await manage.getByText("Handover scheduled", { exact: true }).first().waitFor({ timeout: 5500 });
    });
  } finally {
    await student.context.close();
    await admin.context.close();
  }
}

async function main() {
  await mkdir(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: browserPath, headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  try {
    if (needs.includes("ending")) {
      needs.length = 0;
      await endingScenes(browser);
      await writeFile(join(output, "capture-ending.json"), JSON.stringify(captures, null, 2) + "\n");
    } else if (needs.includes("search")) {
      needs.length = 0;
      await searchScene(browser);
      await writeFile(join(output, "capture-search.json"), JSON.stringify(captures, null, 2) + "\n");
    } else if (needs.includes("workflow")) {
      needs.length = 0;
      await workflowScenes(browser);
      await writeFile(join(output, "capture-workflow.json"), JSON.stringify(captures, null, 2) + "\n");
    } else {
      await publicScenes(browser);
      await writeFile(join(output, "capture-public.json"), JSON.stringify(captures, null, 2) + "\n");
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
