# What the Fish Man — university launch QA audit

Audit date **28 November 2026 (IST)**. Verdict **hold production launch**. Quality score **49/100**.

## Executive summary

The site builds and the public board supports discovery, search, filtering, tracking and map browsing with synthetic data. Registration establishes a session, and important reporting and claim operations work through that session. A valid returning user gets a server error at sign-in. That blocks normal access for returning students and administrators. The packaged standalone server also returns 200 on its homepage before database initialization while core APIs return 503. Mobile forms are clipped at common phone widths. These are release blockers for university use.

Institutional identity, guardian approval, report consent, access to claim and custody information, and erasure controls also need attention before live data is collected. The 3D scene rendered with the current assets on the tested Chrome and fell back without WebGL. It emitted the reported Three.js deprecation and the homepage transferred more than 13 MB in the normal-motion desktop lab run.

This was an audit-only pass. The report and linked evidence are the changes in the permanent working tree. Any application fix requires the owner's approval.

## Scope and method

- Target was the checkout at `/Users/samdavi/Projects/Fish-Website`, confirmed by its physical path and Git root. The desktop checkout is a separate directory. The permanent checkout's tip was `5426e0e` on `master`, with existing uncommitted work captured by Git status. The audited snapshot included the uncommitted application.
- Recovery checkpoint created before starting the application or authoring the report. The private checkpoint contains a verified Git bundle, the working-tree archive of 229 files, an index patch, a Git status manifest and SHA-256 checksums. Its private local location is `/Users/samdavi/.codex/qa-checkpoints/fish-website-2026-11-28-DAc9Wy30`. Ignored local configuration, database and uploads, generated outputs, and the pre-existing backup directory were outside the archive. Dependencies were copied separately for execution.
- Port 3000 was in use. The audit used isolated loopback development and optimized standalone processes on ports 3217–3219, plus a separate backend suite. The runs used copied source and installed dependencies, disposable SQLite files and uploaded media, synthetic accounts, and disabled outbound mail. No existing server, real database, or university system was used.
- Runtime and tools were Node.js 26.0.0, Next.js 16.4.6, Prisma 6.19.3, Three.js r187, installed Playwright 1.65.1, headless Chrome 158, axe-core, Chrome DevTools Protocol, local SQLite and Docker where applicable. Fixed-size emulation provides browser coverage for the requested dimensions. Hardware, keyboards and browsers are documented under coverage limits.
- Findings marked verified by runtime have an observed result. Verified source findings document behavior directly evident in code or configuration. An unverified consequence or external dependency is marked as such. Severity reflects potential impact during ordinary university use. Critical blocks a core service. High materially affects essential workflows, privacy or release safety. Medium substantially degrades quality or operations. Low is localized.
- Security testing used defensive code review, ordinary role and workflow assertions and vendor audit metadata. The security entries give affected boundaries and acceptance checks. WCAG results combine automated rules and manual keyboard and layout observations. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## Test accounting and quality score

**462 executed.** 357 passed, 105 failed, 15 blocked and 0 skipped out of 477 enumerated cases. A case is one named assertion or grouped scenario. A responsive route/size and an axe page state each count as one case. Repeated defects can fail several cases. The integration runner counts as one aggregate fail-fast case. Setup attempts, superseded assertions, individual timing samples and unaudited coverage areas are outside these totals.

| Suite | Passed | Failed | Blocked | Skipped |
| --- | ---: | ---: | ---: | ---: |
| Supplemental API and database | 113 | 22 | 0 | 0 |
| Browser interactions | 40 | 10 | 1 | 0 |
| Development responsiveness | 155 | 27 | 13 | 0 |
| Optimized item responsiveness | 12 | 1 | 0 | 0 |
| Browser accessibility scans | 2 | 33 | 1 | 0 |
| Repository tooling and existing integration | 21 | 1 | 0 | 0 |
| Standalone startup and authentication | 5 | 4 | 0 | 0 |
| 3D and motion | 6 | 3 | 0 | 0 |
| Security and packaging | 1 | 4 | 0 | 0 |
| Synthetic recovery | 2 | 0 | 0 | 0 |

The 15 blocked cases comprise 13 development item layouts, one development item accessibility scan and one browser claim scenario. The optimized item checks supplied separate comparison evidence. A temporary admin role assignment was made only in the isolated browser/backend test SQLite fixtures to reach privileged actions after the login failure. Role-specific handler checks and reruns used those normal signup sessions. [Counting ledger](docs/university-qa-evidence/test-accounting.json) · [API case and handler ledger](docs/university-qa-evidence/api-db-results.json) · [Release checks](docs/university-qa-evidence/release-checks.json)

### Scoring rubric

Add the earned points below. Each criterion earns full points when its release checks pass, partial points for restricted or incomplete coverage with demonstrable value, and zero when missing, unverified or blocked by a release defect. The total is a release-readiness score rather than a count of passing automated assertions.

- **Core workflows, 15/25.** Signup and logout 4/4, returning sign-in 0/6, discovery and basic navigation 4/4, report and claim through handover 6/7 for API success with browser or normal-login limitations, and profile and notifications 1/4.
- **Data integrity, 8/15.** Migration and synthetic recovery 3/3, domain and encrypted-detail persistence 3/3, coordinated writes 0/3, duplicate prevention 1/3 for sequential claims, and validation and retry 1/3.
- **Security and privacy, 7/20.** Passwords and baseline sessions 3/3, server permissions 3/4, institutional identity and MFA 0/4, privacy and consent 0/5, dependency and deployment hardening 1/4 for the packaged dependency boundary.
- **Accessibility and mobile, 6/15.** Reflow 2/5, keyboard and focus 1/4, naming, semantics and targets 1/4, and observable reduced-motion behavior 2/2.
- **Performance and graphics, 9/15.** Interior route lab responsiveness 4/5, homepage cost 1/5, visible graphics and fallback 3/3, and measured small-fixture data performance 1/2.
- **Operations, 4/10.** Lint, type check and build 3/3, clean deployment readiness 0/3, documentation and CI 1/2, and full operating recovery and monitoring 0/2.

A critical failure in ordinary user access independently prevents release.

## Route and feature inventory

The snapshot contains 18 page routes and 51 API route files with 67 exported handlers. The API methods are 37 GET, 20 POST, 8 PATCH, 1 PUT and 1 DELETE. Custom error and not-found UI also exist.

- Public and account pages are `/`, `/browse`, `/items/[itemId]`, `/map`, `/report/lost`, `/report/found`, `/track`, `/track/[code]`, `/sign-in`, `/signup`, `/dashboard`, `/manage`, `/help` and `/how-it-works`. Compatibility routes are `/about` → `/how-it-works`, `/admin` → `/manage`, `/claims` → `/dashboard` and `/create-account` → `/signup`.
- Public API families are items, images, catalogs, map, tracking and public stats. Account families are auth, my items, my privacy, alerts, matches, notifications, help and claims. The handover endpoint family handles staff confirmation.
- The `/api/manage` family contains overview, submissions, operations, people, audit, privacy, unmask and export. The `/api/admin` family contains users, security users, items, claims and reviews, custody, handovers, matches, analytics, dashboard, audit, ageing, disposals, retention and catalogs. Some UI actions use the newer management endpoints alongside those administrator endpoints.
- Shared UI reviewed includes the frame, mobile navigation, footer, route transitions, intro, dialogs, toasts and form primitives. The homepage mounts a single Three.js canvas with hero fish, fish reflection, footer jellyfish, and a separate staged water-video background. The map is a separate MapLibre WebGL view.

## Findings

### QA-01 — Returning students and administrators cannot sign in

**Critical · verified by runtime.** Reproduce in a fresh migrated synthetic database. Register, sign out, then sign in with the same valid credentials. Expect a session and successful navigation. The existing end-to-end workflow stopped at the first valid login with HTTP 500. The supplemental matrix reproduced it for students, verifiers, managers and administrators. A separate production check returned 500 without a session cookie. Incorrect credentials returned the intended 401. New registration works because its audit event contains populated metadata.

`src/app/api/auth/login/route.ts:16–39` writes its audit event before issuing a session. `src/lib/server/security.ts:103–125` defaults the event metadata to an empty object. `src/lib/server/models.ts:411–421` and `src/lib/server/sqlite-store.ts:272–280` pass that value through the legacy model serialization. Prisma then reports required argument `metadata` missing for the field at `prisma/schema.prisma:173–182`. The serialization path is the likely cause. [Production account checks](docs/university-qa-evidence/production-auth-checks.json)

Preserve valid JSON across the adapter and add a sign-up, sign-out and valid sign-in regression case for every enabled role.

### QA-02 — Fresh standalone release starts without the database schema

**High · verified by runtime and configuration.** Start the tested standalone build with a fresh disposable database path and no initialization step. Expect readiness to stay false until database-backed routes work. The homepage returned 200 and `/api/catalogs`, `/api/items` and `/api/public/stats` returned 503. All three returned 200 with a migrated copy. The static homepage can mask initialization failure.

`Dockerfile:92–117` launches `node server.js` directly. `package.json` uses a prestart hook for migration when started via npm. `docker-compose.yml:25–43` still depends on MongoDB, persists only uploads and probes the homepage. `src/lib/server/sqlite-url.mjs:3–8` defaults to a separate SQLite path. Provision a writable persistent database path, apply an approved migration step before readiness, and probe a dependency-aware readiness endpoint. Validate first startup and data durability after restart. The smoke test used the standalone entry point on the host. A full deployed Compose or Vercel rollout remains unverified.

### QA-03 — Some mutations persist before the UI receives a failure

**High · verified by runtime.** With a synthetic session, update profile settings, save an alert or submit a deletion request. Catalog administration and match-review writes returned the same error in the supplemental audit. Expect success only when the whole operation commits, and either rollback or an explicit recovery state on failure. These operations returned 500 after records changed. The audit metadata failure from QA-01 also occurs after the writes in these routes.

See `src/app/api/auth/me/route.ts:19–34`, `src/app/api/my/privacy/route.ts:54–65`, `src/app/api/alerts/route.ts:25–58`, `src/app/api/admin/catalogs/route.ts:34`, `src/app/api/admin/catalogs/[type]/[catalogId]/route.ts:19`, `src/app/api/admin/matches/[matchId]/route.ts:21` and `src/lib/server/security.ts:103–125`. Fix metadata conversion and commit the domain update with its required audit action or a reliable transactional outbox. Test both committed and failed paths, including retry. [Browser profile error](docs/university-qa-evidence/profile-update-failed-message.png)

### QA-04 — Institutional identity and guardian approval are unverified

**High · verified source and synthetic registration.** Account enrollment accepts any syntactically valid email and immediately grants a student session. The minor branch records guardian consent and marks approval from self-supplied data, without a guardian verification or invitation step. The synthetic guardian check corroborated the stored approval. Sign-up copy presents the account as a campus account.

See `src/lib/campus/validation.ts:5–16` and `src/app/api/auth/register/route.ts:13–58`. Use the institution's approved identity proof and membership policy. Keep guardian approval pending until the authorized party verifies it under the institution's policy.

### QA-05 — MFA enrollment and enforcement do not share a consistent state

**High · verified source.** The self-service setup route replaces the secret and clears the enabled flag. Disable relies on the existing session. Operations staff can set the flag without enrolling a secret, while login requires both flag and secret before challenging. Sensitive factor changes should require recent reauthentication or the existing factor, and an enabled account must always challenge or enter a recovery flow.

See `src/app/api/my/privacy/route.ts:47–52,68–95`, `src/app/api/manage/people/route.ts:159–166` and `src/app/api/auth/login/route.ts:21–30`. Use pending enrollment, verify the new factor before activation and design a distinct, monitored recovery path.

### QA-06 — Consent and deletion controls do not match their stated scope

**High · verified source, with runtime report-consent and deletion checks.** The browser requires report consent, while the API only validates it when supplied. A synthetic report with the field omitted returned 201. The deletion UI/API offers different scopes. A synthetic full deletion was marked completed while the anonymized account row and original consent record remained. The handler also does not iterate related report, claim, image and audit records. Consent withdrawal leaves the session active and its retry behavior needs review.

See `src/app/api/items/route.ts:45–51`, `src/components/sites/campus-lost-found/ReportForm.tsx:192–195`, `src/lib/campus/validation.ts:100–103`, `src/app/api/manage/privacy/route.ts:36–54,109–139` and `src/app/api/my/privacy/route.ts:54–65`. Require explicit versioned consent on the server and design an institution-approved erasure process with data-specific deletion, pseudonymization or retained-record exceptions.

### QA-07 — Public visibility rules differ across tracking, list and detail

**High · verified source.** The anonymous tracking route looks up claim references and returns handover progress. It also returns the stored custody location for item tracking without using the visibility predicate from the public item detail route. The public list accepts an arbitrary status value while public detail excludes only disposed and archived. A consistent approved public visibility policy should apply to every public representation. Claimant-specific details should require authorization.

See `src/app/api/track/[code]/route.ts:12–44`, `src/lib/server/items.ts:11–14`, `src/lib/server/public-item-query.ts:12–22` and `src/app/api/items/[itemId]/route.ts:12–16`. Gate claimant records and use an explicit common allowlist for report fields and states. Review rate limits for tracking reads.

### QA-08 — Report photos and free text publish before a privacy review

**High · verified source.** Reports enter a public state during creation. The upload pipeline checks format, strips metadata by re-encoding and stores the resulting image outside the public directory. Its public representation can still show identifying text in the pixels or public description. A found campus ID is a concrete example that requires handling before publication. No first-party approval queue for ordinary submissions or public flag-and-takedown workflow was found.

See `src/app/api/items/route.ts:98–125`, `src/lib/server/uploads.ts:20–40` and `src/lib/server/items.ts:30–52`. Provide pre-publication review or photo redaction for sensitive categories, reporter guidance, and a takedown path staffed by the institution.

### QA-09 — Multi-record state can become inconsistent

**High · verified source, with runtime partial writes in QA-03.** The handover completion route changes handover and item state before finishing claim, custody, notification and audit writes. Related data spans distinct creates and updates in report and claim submission as well. A synthetic migrated schema contained 22 application tables and zero declared foreign keys. The claim duplicate lookup and creation are separate operations, and the index does not enforce unique open claims. The concurrency consequence for simultaneous claims is a risk inferred from the implementation.

See `src/app/api/handovers/[handoverId]/confirm/route.ts:35–89`, `src/app/api/claims/route.ts:95–132`, `src/app/api/items/route.ts:103–172`, `prisma/schema.prisma:95–113` and `src/lib/server/sqlite-store.ts:48–53`. Define transaction boundaries, stable uniqueness rules, foreign keys and safe reconciliation. Test interruption, concurrent claims and retry against the real storage adapter.

### QA-10 — SQLite data, images and restore backups enter Docker's build context

**High · verified by a synthetic Docker build.** A local probe with the repository's ignore rules and synthetic markers included `.data/`, `data/uploads/` and `.restore-backups/` in the build context. The synthetic local env file was excluded. The actual build stage uses `COPY . .`. This demonstrates exposure to that builder and its caches if local data exists. The probe used synthetic markers exclusively and did not establish presence in the final runner image.

See `.dockerignore:17–20,38–51` and `Dockerfile:43–47`. Exclude all writable data and backups from the build context and verify the context and final image against a synthetic fixture.

### QA-11 — Key actions and fields are clipped on narrow screens

**High · verified in the browser.** At 320 px, the header menu runs beyond the viewport. Both report forms have clipped content through 430 px. Signup clips through 390 px. The document can report no horizontal overflow because the container hides it while controls extend past the viewport. Inspect the forms and header in portrait and try to reach every control. Expect usable reflow at 320 CSS px, including when focused.

See `Campus.module.css:20–49,91–105,129–139,2102–2141`, `ReportForm.tsx:297–305,614` and `AuthForm.tsx:107,129–165,237` under `src/components/sites/campus-lost-found/`. The menu control measured x=300–329 at a 320 px width. Found and lost form elements extended as far as x=448, and signup x=403. Adopt shrinkable grid tracks and constrain input widths while retaining the design. [320 px header](docs/university-qa-evidence/responsive-home-320x568.png) · [390 px found form](docs/university-qa-evidence/clipped-report-found-390x844.png) · [390 px lost form](docs/university-qa-evidence/clipped-report-lost-390x844.png) · [390 px signup form](docs/university-qa-evidence/clipped-signup-390x844.png) · [Production item layout](docs/university-qa-evidence/production-item-clipped-320x568.png)

### QA-12 — Photo selection and mobile navigation have keyboard barriers

**High · verified in the browser.** On a report page, Tab through the photo section. The file input has `display: none` and its label has no keyboard focus, so the picker cannot be opened in keyboard order. On small landscape screens the open menu extends below the viewport without its own scrolling. At 844×390, Quick Search was at y=482–536. On a 390×844 screen, Escape left the menu open and Tab moved to obscured main content. Expect all menu links to be reachable, Escape to dismiss, and keyboard focus to remain visible and return to the trigger.

See `src/components/sites/campus-lost-found/ReportForm.tsx:479–529`, `CampusFrame.tsx:47–64,177–249` and `Campus.module.css:142–167` in the same component directory. Use a keyboard-operable file trigger and named file input. Constrain menu height, allow scrolling, handle Escape and manage focus. [Photo picker](docs/university-qa-evidence/report-photo-picker-no-keyboard.png) · [Landscape menu](docs/university-qa-evidence/mobile-landscape-menu-844x390.png) · [Focus behind menu](docs/university-qa-evidence/mobile-menu-focus-behind.png)

### QA-13 — Staff notes on help tickets, reports and claims fail to save

**Medium · verified by runtime.** Create a synthetic help ticket and use an authorized synthetic staff session to append an ordinary internal note. Expect 200 and a persisted note. The update returned HTTP 500 with a stack overflow in the SQLite adapter's JSON conversion.

The same failure occurred for normal notes on a report and a claim. Updating help status without a note succeeded. See `src/app/api/manage/submissions/route.ts:117–125,136–166` and `src/lib/server/sqlite-store.ts:65–70,231–239`. Convert embedded model values to plain data before writing JSON and add a staff-note save regression case.

### QA-14 — Five category illustrations are invalid and a collected photo can return 404

**Medium · verified by browser, source and API.** Browse seeded records with no photo. Some category thumbnails returned HTTP 200 and could not be decoded. All five listed files contain an undefined XML entity. Separately, collecting a synthetic photo-backed item yielded an image URL whose image endpoint returned 404.

The affected files are `public/images/items/{bags,books,gear,ids,keys}.svg:1`. The category references are at `src/lib/campus/categories.ts:28,39,50,94,116` and `ItemCard.tsx:19–33` under the campus components. The collected-image discrepancy is between `src/lib/server/items.ts:30–53` and `src/app/api/images/[imageId]/route.ts:14–21`. Repair the entity and add asset-decode tests. Use the same image visibility and fallback policy when serializing and serving an item. [Broken illustrations on Browse](docs/university-qa-evidence/responsive-browse-768x1024.png)

### QA-15 — Development item detail shows an abort error despite a valid record

**Medium · verified in development.** Open a known seeded item in dev. Its JSON API returns a valid record with 200. The rendered page shows “Report unavailable” and an abort message. The same item rendered in production. The development effect cleanup aborts the earlier request, and its catch and finally can publish state after a successor request.

See `src/components/sites/campus-lost-found/ItemDetail.tsx:33–52`. Treat cancellation as a non-result and guard every state update against stale requests. [Development failure](docs/university-qa-evidence/item-detail-unavailable-despite-200.png) · [Production comparison](docs/university-qa-evidence/production-item-detail-ok.png)

### QA-16 — Duplicate report retries create multiple public records

**Medium · verified by runtime.** Resubmit the same synthetic report as the same account. Both requests returned 201 and two records persisted. A student retrying after a connection problem can publish the same report twice. The separate sequential duplicate-claim check returned 409 as expected.

See `src/app/api/items/route.ts:98–147`. Add a stable request idempotency key for retries and distinguish repeat delivery of the same request from a different student making a legitimate related report.

### QA-17 — Malformed registration requests become internal errors

**Medium · verified by runtime.** A synthetic form request containing invalid JSON got HTTP 500 instead of a client validation result. `request.json()` in `src/app/api/auth/register/route.ts:13` can throw before schema validation. Similar direct parses should be checked. Return a consistent 400 response for malformed bodies before domain work. See `src/lib/server/security.ts:16–27`.

### QA-18 — Accessibility defects recur across the shared UI

**Medium · verified by browser and axe.**

- The header brand text is “Campus Lost & Found”. Its computed name is “Campus Lost and Found home”. Axe marked a label-in-name issue on the scanned page states, affecting voice interaction. Include the rendered label in the accessible name. `CampusFrame.tsx:133–135`. WCAG 2.5.3, Level A.
- Sign-in and signup password reveal targets are 17×17 CSS px and fail the tested target-size rule. Increase the available target and spacing at `AuthForm.tsx:167–173`. WCAG 2.5.8, Level AA.
- Help category tabs are all in sequential tab order and ArrowRight does not move among tabs. Use the expected roving focus/keyboard behavior for the role, or use semantics that fit the existing controls. `HelpCenterClient.tsx:83–103`.
- The Browse command palette can be announced as “Item Quick Preview”. Multiple dialogs share a label ID. Give each instance a unique accessible-name reference and ensure only the active dialog owns focus. `src/components/ui/CampusUI.tsx:344–356`, `BrowseItems.tsx:454` and `CommandPalette.tsx:57,120` in the campus component directory. WCAG 4.1.2, Level A.

- The invitation-role select has no accessible name. Give it a visible associated label at `ManageGovernanceTabs.tsx:90`. Axe also flagged an unfocusable scroll region in management overview at `ManageConsole.tsx:224`. Make the region keyboard reachable and give it a descriptive name. WCAG 2.1.1 and 4.1.2, Level A.

[Password target and labels](docs/university-qa-evidence/axe-mobile-signup.png) · [Browse dialog name](docs/university-qa-evidence/browse-quick-palette-wrong-dialog-name.png) · [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

### QA-19 — Privacy and operations data need narrower role boundaries

**Medium · verified source.** `/api/manage/privacy` grants read access through a general audit permission and includes minor, guardian and deletion fields. Operations can return claimant email. Analytics uses overview authorization where a distinct analytics permission is present. The alternate administrator user patch also lacks the equivalent self-demotion check in the management endpoint.

See `src/app/api/manage/privacy/route.ts:9–55`, `src/app/api/manage/operations/route.ts:7–48`, `src/app/api/admin/analytics/route.ts:6–8`, `src/lib/campus/permissions.ts:43–79`, `src/app/api/admin/users/[userId]/route.ts:17–26` and `src/app/api/manage/people/route.ts:138–143`. Align these endpoints to a common institution-approved role and field matrix. Retest reads and writes with every campus role.

### QA-20 — Notification delivery and account activation leave incomplete workflows

**Medium · verified source.** Tracking subscriptions accept an unverified destination and report subscription success even when outbound mail is unavailable. Claim reference subscriptions are accepted, while reviewed mail events use item references. A Track unsubscribe flow was not found. Staff invites expose a reusable temporary password in the issuing interface and lack a first-party password-change or reset flow.

See `src/app/api/track/[code]/route.ts:50–76`, `src/lib/server/mailer.ts:20–36`, `src/app/api/admin/claims/[claimId]/review/route.ts:75–84`, `src/app/api/claims/[claimId]/handover/route.ts:89–96`, `src/app/api/handovers/[handoverId]/confirm/route.ts:73–80`, `src/app/api/manage/people/route.ts:75–111` and `ManageGovernanceTabs.tsx:43–50`. Verify ownership, expose delivery state and unsubscribe, and replace temporary passwords with expiring setup tokens.

### QA-21 — Runtime edge protections need deployment validation

**Medium · verified baseline and source.** Local dev and standalone version served `/`, `/api/catalogs` and `/api/auth/me` without the six checked headers, including CSP, frame protection, content type protection and referrer policy. TLS enforcement and HSTS are edge responsibilities in many deployments. Neither was verified in this loopback audit. Session cookies have HttpOnly and SameSite=Lax, and the Secure attribute depends on proxy headers or an explicit option. Rate limiting and same-origin logic also read forwarded headers.

See `next.config.ts:3–6`, `src/lib/server/auth.ts:83–111` and `src/lib/server/security.ts:30–90`. Deploy behind a trusted proxy that sets the authoritative TLS and client identity headers. Configure and verify suitable security headers for the target deployment and verify redaction of sensitive error data. [Security evidence](docs/university-qa-evidence/security-and-recovery.json)

### QA-22 — Search and map aggregation have scale and completeness limits

**Medium · verified source and synthetic query plans.** Typical SQLite substring search scanned the items table, then feeds IDs into further queries. The public text query expands into seven search fields and list retrieval also asks for a count. A combined status/kind example used the composite index and a temporary sort. Map totals are calculated from at most 200 sorted rows and can undercount a larger active board. The map response shows no qualifier for that cap.

See `src/lib/server/public-item-query.ts:45–55`, `src/lib/server/sqlite-store.ts:178–195`, `src/app/api/items/route.ts:17–26` and `src/app/api/map/route.ts:11–33`. Evaluate SQLite FTS or another indexed search design with university-size test data. Calculate map counts with database aggregates and retain a cap only for per-building previews. Saved alerts also scan at most 200 active subscriptions per report at `src/lib/server/items.ts:151–172`. The unified staff inbox and exports load eight collections before in-memory filtering at `src/lib/server/submissions.ts:8–19,196–215`. Move matching and report queries to bounded indexed operations with paging or queued delivery.

### QA-23 — Intro and decorative assets delay access and consume bandwidth

**Medium · verified in the browser.** The full-screen intro stayed mounted for 1.36 seconds on the normal-motion production desktop in a separate trace. A reduced-motion run spent 1.37 seconds under the intro. Normal and reduced-motion desktop samples each completed about 13.48 MB of encoded transfers within the measurement window. The scrub MP4 alone accounted for 11.02 MB of a completed range response. The reduced-motion WebGL scene drew no continuous idle frames in the sampled window and background videos stayed paused while browsing the scene. Downloads still occurred.

See `src/components/sites/campus-lost-found/CampusIntro.tsx:26–41`, `CampusFrame.tsx:249–258` and `ConnectedWaterBackdrop.tsx:365–403`. Make primary navigation available sooner, defer high-cost decorative media until needed, and honor reduced motion or data saving before requesting full assets. Preserve the intended visual experience for normal motion.

### QA-24 — Three.js deprecation and development reload warning

**Low · verified in console and source.** The iridescence thickness warning occurred in dev and production. The existing values are assigned using the deprecated range in `src/components/sites/peachweb/PeachScene.tsx:288,337`. Use the replacement minimum and maximum properties with the current values.

The dev server also logged one full Fast Refresh reload on early navigation. The subsequent focused browser pass recorded no Fast Refresh reload. The triggering module or event was not established. The three production client-navigation cycles each produced zero additional document responses. Follow up with focused development instrumentation of refresh boundaries before attributing the reload to the Three.js warning. [Next.js Fast Refresh diagnostic](https://nextjs.org/docs/messages/fast-refresh-reload)

### QA-25 — Build tooling and the lockfile include four high advisory entries

**Medium for launch triage · verified by two dependency scans.** `npm audit` and `npm audit --omit=dev` each reported four high package entries. Two underlying advisories affect `deepmerge-ts@7.1.5` and `effect@3.21.0`, reached through `@prisma/config@6.19.3` and `prisma@6.19.3`. The production npm tree includes the chain through the optional peer of `@prisma/client`, as recorded in `package-lock.json:2088–2117`. The actual audited standalone artifact includes Prisma Client and its generated engine but excludes all four affected packages. HTTP exposure was unverified. Review separately for any deployment that ships a full production dependency tree.

Treat the major version suggested by npm as a separate compatibility decision. Validate supported version options and rerun storage and build tests before changing the lockfile. [Deepmerge advisory](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) · [Effect advisory](https://github.com/advisories/GHSA-7589-6fvf-x4pw) · [Audit evidence](docs/university-qa-evidence/security-and-recovery.json)

### QA-26 — Operations documentation and CI lag the active application

**Medium · verified source.** README, environment example and architecture guide still direct operators to MongoDB. Live storage uses Prisma with SQLite. The first-run demo seeder requires a separate SQLite file and assumes the demo migrations have already run. On a fresh demo file the seed command failed because the users table was absent, and succeeded when initialization with the demo flag preceded it. CI runs lint, type checking and build without the existing integration tests, browser workflow checks or dependency audit. The published security policy points to the template maintainer and excludes generated sites.

See `README.md:17–39`, `.env.example`, `docs/campus-lost-and-found/architecture.md:5–16,69–83`, `scripts/seed-campus.mjs:5–14`, `scripts/setup-sqlite.mjs:7–13`, `.github/workflows/ci.yml:26–36` and `SECURITY.md:14–19,43–45`. Provide an SQLite deployment and restore runbook, configure institution-owned reporting and incident contacts, and run release gates on a disposable database. The Vitest config emits a future config loader warning under Node 26. Node 26 also emits a module.register deprecation from the development toolchain. These warnings did not fail the current run. The pre-existing working-tree diff includes a trailing blank-line warning at `.gitignore:54`.

### QA-27 — Unsent report drafts are shared across accounts on the same browser

**High · verified in the browser.** The synthetic probe signed in as one account, entered an unsent title and description and signed out. A different synthetic account in that browser reopened the same report form and saw those values. The private clue field was blank. The draft key is scoped to report type, and sign-out does not clear it.

See `src/components/sites/campus-lost-found/ReportForm.tsx:66,82–118` and `CampusFrame.tsx:102–106`. Use session- or account-scoped drafts and clear sensitive draft data on logout. Provide an explicit resume mechanism for shared devices. [Synthetic shared-browser evidence](docs/university-qa-evidence/shared-browser-synthetic-report-draft.png)

### QA-28 — Dynamic catalog locations are missing from the campus map

**Medium · verified by runtime.** With a synthetic admin, add a catalog location and submit a report there. The report accepts the location and appears in the map API total. The map builds its available locations from a static list and has no location entry or marker for the report. See `src/app/api/map/route.ts:18–33` and `src/app/api/items/route.ts:94–96`. Use the approved catalog as the location source and let staff supply valid coordinates or indicate an unmappable location explicitly.

### QA-29 — Offline report feedback is a raw transport error

**Low · verified in the browser.** An offline submit displayed “Failed to fetch”. The form retained input and permitted a successful retry after reconnecting. Present an actionable message explaining that the report has yet to be confirmed and can be retried. Associate it with the submit state so assistive technology announces it, and pair retry with idempotency. See `src/components/sites/campus-lost-found/ReportForm.tsx:221–236`. [Offline report evidence](docs/university-qa-evidence/report-offline-error-retained-draft.png)

## University workflow coverage

- **New student registration and returning user.** Required fields and password controls were exercised in the browser. Valid signup opened a real synthetic student session. Duplicate account registration and invalid credentials were rejected. The dashboard and notification inbox were reachable from the signup session. Valid sign-in failed for every tested role in development and failed again in production. Logout cleared the registered production session and the browser returned to the signed-out dashboard state.
- **Wallet search and report discovery.** The browser exercised search, categories, type, building, timeframe, sorting, pagination, reset, no-results state, list and card views, preview dialog, tracking and map selection. API assertions additionally verified a synthetically reported wallet matched search. The development detail error blocked the full browser ownership claim. The detail and claim UI rendered in the production comparison.
- **Lost and found reports, including a synthetic ID card.** API cases published both kinds with encrypted private details. The browser selected, cropped, removed and reattached a synthetic image, received HTTP 201 and displayed the successful publication state. A browser check decoded the published WebP. A larger API upload was resized to 1600 px and converted to WebP. The published listing link encountered the separate development item detail failure.
- **Interrupted and duplicate submission.** Browser offline mode reproduced the error and retained the whole visible form and upload state. Restoring connectivity allowed the same form to submit with 201. Independent API resubmission of an identical payload created a duplicate. Three concurrent synthetic reports returned 201 in 62, 85 and 90 ms, with three distinct report rows and corresponding private detail records. Those are single local scenario latencies under concurrent requests.
- **Claims and notifications.** The API exercised claim submission, sequential duplicate prevention, reviewer access, private-proof visibility, request for more information, claimant response, approval, scheduling, acknowledgment, a six-digit pickup code and confirmed handover. The corresponding in-app notifications and status transitions were checked. The existing fail-fast workflow stopped before these stages. Supplemental cases used sessions issued by signup and isolated role fixtures.
- **Administrator work.** The browser used a synthetic account with a role assigned only in the disposable database. It loaded six management tabs, opened a seeded report drawer and obtained a CSV. The API covered role-aware reads, review, catalog changes, custody, ageing, two-person disposition and audited unmasking. Staff notes, several post-write audit steps, and the dynamic catalog location in the map failed. The successful management checks used the fixture session because ordinary admin sign-in failed.
- **Slow connection and reduced device capability.** Chrome emulated a 390×844 touch phone with 4× CPU slowdown and approximately 1.6 Mbps download, 0.75 Mbps upload and 150 ms latency. Content rendered, search and filters responded and nonessential homepage resources were still loading at capture. Software and device limitations are listed below.

## Responsive and accessibility results

The development matrix covered 15 route states at each of 13 viewport/orientation pairs. It checked main content, document overflow, out-of-viewport controls, text clipping and decoded images in the rendered viewport. QA-15 blocked the 13 development item cases. A separate optimized-build matrix restored item layout coverage at all 13 sizes. Counts below reflect complete grouped checks, including recurring cross-page defects. [Responsive matrix](docs/university-qa-evidence/responsive-results.json) · [Production item matrix](docs/university-qa-evidence/production-item-responsive.json)

| Viewport | Passed | Failed | Blocked |
| --- | ---: | ---: | ---: |
| 320×568 | 0 | 14 | 1 |
| 375×667 | 11 | 3 | 1 |
| 390×844 | 11 | 3 | 1 |
| 430×932 | 12 | 2 | 1 |
| 768×1024 | 13 | 1 | 1 |
| 1024×768 | 13 | 1 | 1 |
| 1280×800 | 13 | 1 | 1 |
| 1440×900 | 13 | 1 | 1 |
| 1920×1080 | 13 | 1 | 1 |
| 2560×1440 | 14 | 0 | 1 |
| 667×375 landscape | 14 | 0 | 1 |
| 844×390 landscape | 14 | 0 | 1 |
| 932×430 landscape | 14 | 0 | 1 |

The landscape geometry checks tested closed navigation. Opening the 844×390 overlay exposes QA-12. Touch navigation worked in the tested portrait interaction. Physical mobile keyboard and safe-area behavior still need device checks.

The WCAG 2.2 AA review found reflow, keyboard, focus handling, accessible naming and touch target issues. Some focus indicators, toast announcements, modal keyboard return, dashboard notification naming and motion handling passed the checked interactions. Axe reported review-needed nodes, including contrast cases over visual backgrounds. Manual contrast measurements, assistive technology announcements and a full WCAG conformance determination remain unverified. [Axe results](docs/university-qa-evidence/browser-axe-summary.json) · [Browser interaction ledger](docs/university-qa-evidence/browser-interactions.json)

## Performance and graphics measurements

These are local lab observations on headless Chrome, Apple M5 with ANGLE Metal, and a small synthetic catalogue. Each row is one cold-browser run against the optimized build. Browser caches were disabled, and unrelated external requests were blocked. Completed bytes include HTTP framing as captured by Chrome DevTools Protocol. Open or aborted requests are outside that total. LCP is the last observed candidate in the scripted window. CLS uses the maximum observed session window. The measured interaction sample is a maximum Event Timing entry for the scripted browse search and filter interaction. Field INP and real-device Core Web Vitals remain unmeasured. [Core Web Vitals definitions](https://web.dev/articles/defining-core-web-vitals-thresholds) · [Raw browser measurements](docs/university-qa-evidence/performance.json)

| Variant | LCP | CLS | Sample interaction | JS completed | All completed | Longest task |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop home | 2,000 ms | 0.0164 | — | 437 kB | 13.48 MB | 1,432 ms |
| Desktop Browse | 592 ms | 0.0078 | 48 ms | 190 kB | 304 kB | No entry |
| Desktop map | 76 ms | 0.0283 | — | 506 kB | 620 kB | 472 ms |
| Throttled mobile home | 1,672 ms | 0.00005 | — | 437 kB | 803 kB, five responses pending | 62 ms |
| Throttled mobile Browse | 1,716 ms | 0.0093 | 48 ms | 190 kB | 293 kB | 57 ms |
| Desktop reduced-motion home | 76 ms | 0.0193 | — | 437 kB | 13.48 MB | 179 ms |

- The optimized static chunk directory was 3.1 MiB on disk. Homepage script transfer was about 437 kB and its media dominated transfer. Browse did not request hero media. Item cards use fixed layout dimensions and lazy loading, then bypass Next's image variants at `ItemCard.tsx:25–33`. Uploads use WebP at `src/lib/server/uploads.ts:30–40`. Evaluate responsive photo derivatives and reduce eager video transfer.
- Twelve warmed optimized local requests per endpoint returned 200 and were timed through completion of body reads. The median and nearest-rank p95 in ms were items **3.4/5.2**, wallet query **3.2/4.3**, catalogs **1.9/3.6**, map **3.9/7.5**, and public stats **1.9/6.6**. At twelve samples the reported p95 is the maximum. The API ledger contains separate dev timings for five public and authenticated routes, using eight requests per endpoint. Production load, database tail latency and capacity remain unverified. [API lab timings](docs/university-qa-evidence/scene-and-api-timings.json)
- The homepage fetched both GLBs and the HDR successfully. The fish GLB has three embedded WebP textures and one swimming clip. The jellyfish has five embedded WebP textures and one movement clip. Both use Meshopt compression. The material and reflection shaders rendered under the tested Chrome configuration. No GLTFLoader texture failure appeared in the normal desktop-to-footer or dev sample. Media requests sometimes aborted after successful range responses, while completion and playback remained observable. Those events are distinct from GLTF texture decode failures.
- The dedicated 1440×900 scroll trace measured roughly **60 fps top, 60 fps middle, 54 fps footer**. Sampled p95 frame intervals were approximately 16.7–16.8 ms. At most two videos played simultaneously in that trace. Reduced-motion samples held videos paused across all three sections and showed zero idle WebGL draw calls in the sampled window. Browser frame ticks alone do not establish active GPU work. GPU utilization percentage and GPU memory were unavailable. [Footer screenshot](docs/university-qa-evidence/scene-footer.png)
- Disabling WebGL on startup preserved the homepage heading and a working Browse CTA. The campus map provided explanatory fallback copy and building controls. The expected renderer initialization warning appeared in this test. [Homepage fallback](docs/university-qa-evidence/scene-no-webgl-home.png) · [Map fallback](docs/university-qa-evidence/map-no-webgl.png)
- Across three same-document home/Browse cycles, the homepage canvas count returned to one and Browse removed it. Post-GC JS heap on home went from **12.58 MB to 13.67 MB**. Browse was **8.43, 8.93 and 9.28 MB**. This short trend is a follow-up signal. Retained code, textures or navigational caches may contribute. The source has explicit disposal of renderer, observers, scene resources and animation subscriptions at `PeachScene.tsx:1604–1621`. Longer heap and GPU traces are needed to determine retention.

## Security and recovery observations

- Passwords use scrypt with salt and constant-time verification. Stored sessions use random tokens and token hashes. Session lookup enforces expiry, an idle limit and disabled-account checks. Role checks live on the server, and synthetic basic denial, privileged action and logout cases were separately exercised. Origin checks and data-backed throttling exist for selected operations. See `src/lib/server/crypto.ts`, `auth.ts:37–111` and `security.ts:30–90`. Expanded proxy and rate-limit behavior at production traffic levels remains unverified.
- Upload tests observed file-type validation, resizing and WebP re-encoding and exercised missing and existing image responses in isolation. Private clues and claims are handled separately from the public item payload. The API matrix exercised approved staff review and audit behavior.
- SQLite migrations ran twice without duplicating the migration record. A synthetic online copy restored with `PRAGMA integrity_check = ok` and preserved fixture row counts. A paired synthetic upload checksum also matched. Institutional production runbooks, off-site retention and restores of application keys, files and database as a unit remain unverified. Stored upload paths are absolute, so a restore drill should cover relocation. See `src/lib/server/uploads.ts:25–40` and `src/app/api/images/[imageId]/route.ts:20–24`. [Recovery evidence](docs/university-qa-evidence/security-and-recovery.json)
- Git and Docker rules excluded the tested local env files. Production error responses were generic for unexpected failures. Dev logs include caught exception objects and can contain request or record context. Keep verbose logs restricted and add structured, redacted error and audit monitoring. No application-specific alerting, production log review or institution-operated vulnerability intake was verified.
- Fit the data inventory, guardian process, disclosure, retention, erasure and monitoring to the university's policy before enrolling real users. Have the university's privacy owner confirm local obligations and applicability. [Official DPDP Rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf) · [Official commencement notification](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf)

## Missing capabilities and coverage limits

| Area | Audit status |
| --- | --- |
| Institution enrollment | Institutional SSO or email ownership proof and guardian verification were not implemented in the reviewed signup flow. |
| Account recovery | First-party password reset and replacement are not present. MFA lifecycle is partial. Profile edits exist and return a misleading failure. |
| Moderation | Ordinary report moderation, sensitive photo policy enforcement and a public flag-and-takedown flow were not found. |
| Notifications | In-app flows exist. Provider settings, email or SMS delivery and real addresses were outside scope. Tracking subscription verification, delivery status and unsubscribe are incomplete. |
| Browser coverage | Chromium covered the requested dimensions. Safari, Firefox, physical iOS/Android keyboards, actual screen readers, 400% browser zoom, text-only zoom and every UI state/action combination were not exercised. |
| Hosting and recovery | Local optimized artifact, synthetic Docker context and SQLite backup tested. Actual Vercel/production Compose deployment, university SSO/provider integration and complete keys-plus-uploads recovery remain unverified. |
| Scale and fault tolerance | Three concurrent writes and one offline retry tested. Large-volume soak, race behavior around claim approval and fault injection during database commits remain unverified. |
| Graphics and field metrics | Startup WebGL fallback, models and desktop scroll pass checked. Context loss after successful initialization, independent GPU utilization/VRAM, physical low-end device traces and field INP are unmeasured. |
| App error fallback | Custom 404 was rendered. The nearest application error boundary at `src/app/error.tsx` was reviewed. A deliberate boundary-triggering infrastructure failure was not run. |

## Prioritized roadmap and repeatable release gates

1. **P0 · Restore normal access and deployability.** Fix empty-metadata serialization and the resulting auth, profile, alert and administrative write behaviors. Run the existing fail-fast workflow through completion with normal credentials, then verify every role's sign-in and protected redirects in both development and production. Bootstrap database migrations before readiness and demonstrate writable persistence after restart from the packaged artifact.
2. **P0 · Protect people and records.** Add appropriate campus and guardian verification, require consent at the API boundary, enforce consistent public visibility, scope drafts to the user, keep ID-card information out of public results, and resolve administration and deletion boundaries. Require dedicated permissions, reproducible recovery and security header policy at the launch edge.
3. **P1 · Make the core flow usable for everyone.** Fix 320 px reflow, menu focus, accessible names, touch targets and the keyboard photo picker. Keep the existing visual identity. Verify native keyboards and screen readers on representative physical and desktop devices across the complete student and administrator workflows.
4. **P1 · Tighten data integrity.** Add transactional transitions, FK constraints and appropriate uniqueness. Review catalogue integration, duplicate retries, staff notes, image visibility and report offline feedback. Restore a complete synthetic application including an encrypted claim, its audit trail and its photo after a clean restart.
5. **P2 · Reduce bandwidth and prepare for campus load.** Defer decorative video and model work, preserve the reduced-motion fallback, confirm frame and memory behavior, index search, move management filtering into the database and remove silent aggregation/subscription caps. Establish field monitoring and run a controlled staging load test.
6. **Automation for CI.** Use the installed Vitest and Playwright packages with isolated temporary files. Keep the existing startup and unit tests and run the existing integration runner on every change. Add checked-in browser tests after approval for signup → logout → login, found ID report → photo → claim → review → handover, status and permission consistency, narrow-screen keyboard navigation, offline retry, invalid/missing inputs and clean standalone bootstrap. Run an axe smoke subset and full plus runtime-only audit. Remain on the locked dependencies until an approved upgrade is tested.

## Launch decision

**Hold production launch.** Reconsider after ordinary student and staff sign-in succeeds on the release artifact, dependency-aware startup and restore are proven, privacy approvals are in place, and the core workflows pass the university's accessibility and mobile release checks.
