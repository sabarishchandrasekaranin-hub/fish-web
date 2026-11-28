import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { cp, copyFile, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";

const repoRoot = process.cwd();
const isolatedRoot = await mkdtemp(join(repoRoot, ".campus-workflow-test-"));
for (const entry of ["src", "public"]) await cp(join(repoRoot, entry), join(isolatedRoot, entry), { recursive: true });
for (const entry of ["next.config.ts", "tsconfig.json", "postcss.config.mjs", "package.json", "eslint.config.mjs"]) {
  await copyFile(join(repoRoot, entry), join(isolatedRoot, entry));
}
const testPort = await freePort();
const baseUrl = `http://127.0.0.1:${testPort}`;
const databaseUrl = `file:${join(isolatedRoot, "campus.sqlite")}`;
const setup = spawnSync(process.execPath, [join(repoRoot, "scripts/setup-sqlite.mjs")], {
  cwd: repoRoot,
  env: { ...process.env, DATABASE_URL: databaseUrl },
  stdio: "inherit",
});
if (setup.status !== 0) {
  await rm(isolatedRoot, { recursive: true, force: true });
  throw setup.error ?? new Error("Could not initialize isolated SQLite test database.");
}
const database = new PrismaClient({ datasourceUrl: databaseUrl });
const childOutput = [];
const nextProcess = spawn(process.execPath, [join(repoRoot, "node_modules/next/dist/bin/next"), "dev", "--webpack", "--hostname", "127.0.0.1", "--port", String(testPort)], {
  cwd: isolatedRoot,
  env: {
    ...process.env,
    NODE_ENV: "development",
    NEXT_TELEMETRY_DISABLED: "1",
    CAMPUS_TEST_VERBOSE_ERRORS: "1",
    DATABASE_URL: databaseUrl,
    CAMPUS_MAIL_WEBHOOK_URL: "",
    AUTH_SECRET: randomBytes(32).toString("hex"),
    DATA_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
    UPLOAD_DIR: `${isolatedRoot}/data/uploads`,
    DEFAULT_RETENTION_DAYS: "30",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
nextProcess.stdout.setEncoding("utf8").on("data", (chunk) => keepOutput(chunk));
nextProcess.stderr.setEncoding("utf8").on("data", (chunk) => keepOutput(chunk));

function keepOutput(chunk) {
  childOutput.push(chunk);
  if (childOutput.length > 100) childOutput.shift();
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not find a free local port.");
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function waitForApp() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (nextProcess.exitCode !== null) throw new Error("Next.js exited before becoming ready.");
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch { /* wait */ }
    await delay(500);
  }
  throw new Error("Next.js did not become ready within two minutes.");
}

function account(email, name) {
  return { email, name, password: "Campus-test-2026", consentAccepted: true };
}

function cookieJar(response) {
  const value = response.headers.getSetCookie?.()[0] ?? response.headers.get("set-cookie");
  assert.ok(value, "Expected the authentication endpoint to set a session cookie");
  return value.split(";", 1)[0];
}

async function api(path, { method = "GET", cookie, json, form, rawHeaders = {} } = {}) {
  const headers = { ...rawHeaders };
  if (cookie) headers.Cookie = cookie;
  if (json !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: json !== undefined ? JSON.stringify(json) : form,
  });
  const contentType = response.headers.get("content-type") ?? "";
  const data = contentType.includes("application/json") ? await response.json() : await response.text();
  return { response, data };
}

async function register(user) {
  const { response, data } = await api("/api/auth/register", { method: "POST", json: user });
  assert.equal(response.status, 201, `Registration failed: ${JSON.stringify(data)}`);
  return { cookie: cookieJar(response), id: data.user.id };
}

async function report(cookie, { title, kind, privateFact, description }) {
  const form = new FormData();
  form.set("title", title);
  form.set("category", "Accessories");
  form.set("kind", kind);
  form.set("description", description);
  form.set("occurredAt", new Date(Date.now() - 86_400_000).toISOString());
  form.set("approximateTime", "Between 10 and 11 in the morning");
  form.set("location", "Main Library");
  form.set("building", "Main Library");
  form.set("condition", "Good condition");
  form.set("custodyLocation", kind === "found" ? "Main Library" : "");
  form.set("privateDetails", JSON.stringify([privateFact]));
  const { response, data } = await api("/api/items", { method: "POST", cookie, form });
  assert.equal(response.status, 201, `Item report failed: ${JSON.stringify(data)}`);
  return data.item;
}

async function main() {
  await waitForApp();
  const crossOrigin = await api("/api/auth/register", {
    method: "POST",
    json: account("forbidden@campus.example", "Forbidden Origin"),
    rawHeaders: { Origin: "https://attacker.example" },
  });
  assert.equal(crossOrigin.response.status, 403, "Cross-origin mutations must be rejected");

  const claimant = await register(account("claimant@campus.example", "Casey Claimant"));
  const reporter = await register(account("reporter@campus.example", "Riley Reporter"));
  const verifier = await register(account("verifier@campus.example", "Rajesh Verifier"));
  await register(account("staff@campus.example", "Sam Staff"));
  await register(account("admin@campus.example", "Alex Admin"));

  await Promise.all([
    database.user.update({ where: { email: "verifier@campus.example" }, data: { role: "verifier" } }),
    database.user.update({ where: { email: "staff@campus.example" }, data: { role: "staff" } }),
    database.user.update({ where: { email: "admin@campus.example" }, data: { role: "admin" } }),
  ]);

  const adminLogin = await api("/api/auth/login", { method: "POST", json: { email: "admin@campus.example", password: "Campus-test-2026" } });
  assert.equal(adminLogin.response.status, 200);
  const adminCookie = cookieJar(adminLogin.response);

  const staffLogin = await api("/api/auth/login", { method: "POST", json: { email: "staff@campus.example", password: "Campus-test-2026" } });
  const staffCookie = cookieJar(staffLogin.response);

  const unauthManage = await api("/api/manage/overview");
  assert.equal(unauthManage.response.status, 401);
  const studentManage = await api("/api/manage/overview", { cookie: claimant.cookie });
  assert.equal(studentManage.response.status, 403);

  const lost = await report(claimant.cookie, {
    title: "Blue library umbrella",
    kind: "lost",
    description: "Compact blue umbrella with a wooden handle and silver bands.",
    privateFact: "Red star stitched inside the sleeve beside initials TQ",
  });
  const found = await report(reporter.cookie, {
    title: "Blue umbrella found by the library",
    kind: "found",
    description: "A compact blue umbrella with a wooden handle and silver bands.",
    privateFact: "A tiny red star is stitched inside the sleeve by initials TQ",
  });
  assert.ok(lost.referenceCode.startsWith("LF-"));

  const publicItems = await api(`/api/items?q=${encodeURIComponent("blue umbrella")}`);
  assert.equal(publicItems.response.status, 200);
  assert.ok(publicItems.data.items.some((item) => item.id === found.id), "Public search should include the matching found report");
  const publicText = JSON.stringify(publicItems.data);
  assert.ok(!publicText.includes("TQ") && !publicText.includes("stitched inside"), "Private facts must stay redacted");

  const claim = await api("/api/claims", {
    method: "POST",
    cookie: claimant.cookie,
    json: { itemId: found.id, answers: ["Red star stitched inside the sleeve beside initials TQ"] },
  });
  assert.equal(claim.response.status, 201);

  // Staff cannot unmask private verification clues
  const staffUnmask = await api("/api/manage/unmask", {
    method: "POST",
    cookie: staffCookie,
    json: { targetType: "claim", targetId: claim.data.claim.id, reason: "Trying to view secrets without permission" },
  });
  assert.equal(staffUnmask.response.status, 403);

  // Verifier CAN unmask after entering valid audit reason
  const verifierUnmask = await api("/api/manage/unmask", {
    method: "POST",
    cookie: verifier.cookie,
    json: { targetType: "claim", targetId: claim.data.claim.id, reason: "Comparing claimant proof against vault description" },
  });
  assert.equal(verifierUnmask.response.status, 200);
  assert.ok(JSON.stringify(verifierUnmask.data).includes("TQ"));

  const approval = await api(`/api/admin/claims/${claim.data.claim.id}/review`, {
    method: "POST",
    cookie: verifier.cookie,
    json: { decision: "approve", note: "Verified cleanly." },
  });
  assert.equal(approval.response.status, 200);

  const handoverSchedule = await api(`/api/claims/${claim.data.claim.id}/handover`, {
    method: "POST",
    cookie: verifier.cookie,
    json: { scheduledAt: new Date(Date.now() + 5 * 60_000).toISOString(), custodyLocation: "Main Library", securityId: verifier.id },
  });
  assert.equal(handoverSchedule.response.status, 201);

  await api(`/api/claims/${claim.data.claim.id}/handover/acknowledge`, { method: "POST", cookie: claimant.cookie });
  const codeRes = await api(`/api/claims/${claim.data.claim.id}/handover`, { cookie: claimant.cookie });
  assert.match(codeRes.data.handover.code, /^\d{6}$/);

  const confirm = await api(`/api/handovers/${handoverSchedule.data.handover.id}/confirm`, {
    method: "POST",
    cookie: verifier.cookie,
    json: { otp: codeRes.data.handover.code },
  });
  assert.equal(confirm.response.status, 200);
  assert.equal(confirm.data.handover.itemStatus, "collected");

  const csvExport = await api("/api/manage/export?scope=submissions&format=csv", { cookie: adminCookie });
  assert.equal(csvExport.response.status, 200);
  const auditRes = await api("/api/manage/audit", { cookie: adminCookie });
  assert.ok(auditRes.data.entries.some((e) => e.action === "private_detail.unmasked"));

  console.log("Passed full workflow, RBAC masking, unmask audit, and export checks.");
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Workflow checks failed.");
  console.error("Recent output:\n" + childOutput.join(""));
  process.exitCode = 1;
} finally {
  nextProcess.kill("SIGTERM");
  await new Promise((resolve) => {
    if (nextProcess.exitCode !== null || nextProcess.signalCode !== null) resolve();
    else {
      nextProcess.once("exit", resolve);
      setTimeout(() => { nextProcess.kill("SIGKILL"); resolve(); }, 5000).unref();
    }
  });
  await database.$disconnect();
  await rm(isolatedRoot, { recursive: true, force: true });
}
