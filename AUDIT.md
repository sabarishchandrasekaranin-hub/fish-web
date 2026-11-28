# Campus Lost & Found — Phase 0 Full Application Audit (`AUDIT.md`)

Generated: 2026-11-28  
Scope: Every route, UI component, API route, and public asset in `/Users/samdavi/Desktop/what the fish man`.

---

## 1. Architecture & Policy Goals

- **One job per page**: Eliminate overlapping or repeated informational sections across routes. Only the global navigation bar, footer, and a small help link repeat across pages.
- **No dead UI / no placeholder state**: Home statistics (`Real reports. Real returns.`) and recent items (`Keep an eye out.`) must pull real seeded records from MongoDB, and every category item without an uploaded photo receives a consistent category illustration rather than an empty grey icon box.
- **Strict role separation**: Public & student surfaces must never expose `'Admin access'` or staff links; only `staff`, `verifier`, `manager`, and `admin` roles access `/manage` (with `/admin` kept temporarily or cleanly gated/redirected).
- **Home bundle isolation**: `three`, `gsap` (`ScrollTrigger`), `lenis`, and hero/footer videos load **exclusively** on `/` via `next/dynamic(..., { ssr: false })`. Inner pages stay under `< 150 KB` gzipped JS.

---

## 2. Route Audit

| Route | Purpose | Primary Users | Repeated / Issue Found | Decision | Target / Action |
|---|---|---|---|---|---|
| `/` (`src/app/page.tsx`) | Scroll-driven 3D fish & connected-water campus introduction + live preview stats & recent items | All visitors, students, staff | Multiple rAF loops, 3 simultaneous WebGL contexts (`CampusIntro` + `PeachScene` + footer `PeachScene`), snapping curve between FAQ and footer, shows empty/0 if unseeded | **KEEP (Upgrade)** | Unify to 1 WebGL context, 1 `gsap.ticker` + `Lenis(autoRaf: false)` loop, seeded DB data via SSR/API |
| `/browse` (`src/app/browse/page.tsx`) | Search & filter public lost/found listings (`Sort: Newest/Oldest`) | All visitors, students | `Recently reported` link in footer duplicates browse intent | **KEEP (Upgrade)** | Add highlight search, category chips, presets, grid/list/map toggle, quick preview, saved alerts; remove separate `Recently reported` concept |
| `/map` | Interactive campus lost/found hotspot map & security desk hours | All visitors, students | Missing route | **ADD (New)** | Build MapLibre GL map with building polygons, heat hotspots, clusters, desk open-now drawer |
| `/items/[itemId]` (`src/app/items/[itemId]/page.tsx`) | Public item dossier, status timeline, mini-map, dynamic verification claim submission | Visitors, signed-in students | Missing status timeline, location map, dynamic category challenge, similar items, view-transition morph | **KEEP (Upgrade)** | Add hero morph target, timeline, mini-map, category questions, similar items |
| `/report/lost` (`src/app/report/lost/page.tsx`) | Guided stepped form for reporting a lost item with instant match suggestions | Signed-in students/staff | Single flat form; no live match check, mini-map, draft autosave, DPDP notice, QR/ref receipt | **KEEP (Upgrade)** | Upgrade to stepped wizard with live matches, cropper, mini-map, DPDP consent, `LF-2026-xxxxx` QR receipt |
| `/report/found` (`src/app/report/found/page.tsx`) | Guided found-item intake / drop-off / keeping-safe form | Finders, students, staff | Reuses identical generic form as lost report | **KEEP (Upgrade)** | Customize with 3 handover-mode choice cards, auto-category suggestion, nearest desk finder, camera upload |
| `/track` & `/track/[code]` | Public reference-code status tracker & email subscription | Anyone with `LF-2026-xxxxx` ref | Missing route | **ADD (New)** | Build animated timeline + status subscription by email |
| `/claims` (`src/app/claims/page.tsx`) | User reports, submitted claims, notifications, matches | Signed-in users | Fragmented name; needs unified personal hub + pickup QR pass | **MERGE** | Replace with `/dashboard` (`/claims` redirects permanently/cleanly to `/dashboard`) |
| `/dashboard` | Personal hub: My Reports, Claims stepper, 6-digit pickup QR pass, Notifications drawer, Saved Alerts | Signed-in students/staff | Replaces `/claims` | **ADD (Merged `/claims`)** | Primary personal workspace linked from header/account |
| `/how-it-works` | Canonical explanation of process, verification rules, retention timeline | New visitors, students | Previously split across `/#how-it-works`, `/about`, and `/about#lifecycle` | **ADD (Merge)** | Merge `How it works` + `About the service` + lifecycle timeline into `/how-it-works` |
| `/about` (`src/app/about/page.tsx`) | Service description, lifecycle, privacy, and help teaser | Visitors | Repeated sections belonging to `/how-it-works` and `/help` | **MERGE / DELETE** | Redirect `/about` -> `/how-it-works` (hash `#privacy`/`#help` -> `/help`) and delete duplicated page UI |
| `/help` | Tabbed FAQ (instant filter), DPDP privacy guide, campus safety tips, Help Desk contact form | All visitors & students | Previously scattered on `#privacy`, `/about#privacy`, `/about#help` | **ADD (Merge)** | Single `/help` route with accessible tabs (`FAQ`, `Privacy`, `Safety Tips`, `Contact Desk`) |
| `/sign-in` (`src/app/sign-in/page.tsx`) | Campus sign-in flow | All users | Needs clear role routing, session handling, clean visual pairing | **KEEP (Upgrade)** | Split screen layout + optional 2FA prompt + error recovery |
| `/create-account` (`src/app/create-account/page.tsx`) | Account registration | New campus users | Split between `"Create account"` & `"Join campus"` CTA labels | **MERGE** | Canonicalize to `/signup`; redirect `/create-account` -> `/signup` with single DPDP consent & password strength meter |
| `/signup` | Single unified campus registration flow with DPDP & minor/parental consent notice | New campus users | Replaces `/create-account` | **ADD (Merged `/create-account`)** | Enforces `"student"` self-signup role, DPDP consent logging, password strength |
| `/admin` (`src/app/admin/page.tsx`) | Legacy security/admin console | Security, Admin | Cluttered single scrollable dashboard; lacks Submissions Inbox, role matrix (`verifier`/`manager`/`staff`/`admin`), CSV/XLSX/PDF export, privacy masking prompt | **MERGE** | Replace with `/manage` (role-gated multi-view management console); gate/redirect `/admin` -> `/manage` |
| `/manage` | Role-gated Management Console (`admin`, `manager`, `staff`, `verifier`) | Authorized staff & admins | Replaces `/admin` with Overview, Submissions Inbox, Operations, People, Privacy Controls, Audit Log | **ADD (Replaced `/admin`)** | Full server + client RBAC, reason-logged unmasked viewer, CSV/XLSX/PDF export, retention & deletion queue |

---

## 3. Component Audit

| Component Path | Purpose | Issues / Notes | Decision |
|---|---|---|---|
| `src/components/sites/peachweb/PeachScene.tsx` | 3D fish hero + scroll animation canvas | Currently also handles `footerScene`, `underwater` intro mode, sets own `scene-loop` instead of unified GSAP ticker, has snapping/flat FAQ->footer transition | **KEEP (Refactor)** |
| `src/components/sites/peachweb/PeachWebHome.tsx` & `.module.css` | Unused PeachWeb source clone landing page (pulls `builder-loop.mp4`, gallery assets) | Dead code never mounted in app | **DELETE** |
| `src/components/sites/peachweb/PeachFooter.tsx` | Unused PeachWeb source footer | Dead code never mounted in app | **DELETE** |
| `src/components/sites/peachweb/PeachFooter.module.css` | Footer visual layout styles (ocean wave, links, CTA) | Actively used by `CampusFooter` | **KEEP** |
| `src/components/sites/campus-lost-found/MarineDividerBand.tsx` | Unused intermediate video band component | Not rendered by `CampusHome.tsx`; orphan dead component | **DELETE** |
| `src/components/sites/campus-lost-found/CampusIntro.tsx` & `.module.css` | Initial loader overlay on `/` | Mounts `<PeachScene underwater />` creating a duplicate WebGL context at launch | **KEEP (Fix)** |
| `src/components/sites/campus-lost-found/ConnectedWaterBackdrop.tsx` | Fullscreen scrub + dual crossfading water video backdrop | Needs unified `gsap.ticker` subscription, `video.seeking` guard, max 2 decoding videos | **KEEP (Upgrade)** |
| `src/components/sites/campus-lost-found/FooterVideoBackdrop.tsx` | Footer ocean backdrop video on `/` | Currently renders inside `CampusFooter` on ALL pages (violates `/` video split rule) | **KEEP (Scope to `/`)** |
| `src/components/sites/campus-lost-found/CampusFooter.tsx` | Global site footer | Statically imports `PeachScene` & `FooterVideoBackdrop` on inner pages; exposes `'Admin access'` link publicly; links to `/about`, `/create-account`, `/browse?sort=newest` | **KEEP (Refactor)** |
| `src/components/sites/campus-lost-found/CampusFrame.tsx` | Top nav shell + layout wrapper | Needs `Cmd/Ctrl+K` command palette, `?` shortcut modal, route progress bar, Reduce Motion toggle, role-filtered nav, `/` vs inner-page backdrop split | **KEEP (Upgrade)** |
| `src/components/sites/campus-lost-found/CampusHome.tsx` & `CampusExperience.module.css` | Home page `/` sections | Wire to real DB seed; dynamically load interactive scene/videos (`ssr: false`); hide admin affordances; integrate Lenis + GSAP ticker | **KEEP (Upgrade)** |
| `src/components/sites/campus-lost-found/BrowseItems.tsx` | Public item catalog | Missing highlight matches, presets, grid/list/map toggle, hover quick preview, FLIP/VT reorder, saved alerts | **KEEP (Upgrade)** |
| `src/components/sites/campus-lost-found/ItemCard.tsx` | Public item card | Empty `PackageSearch` icon fallback box instead of category illustration; add view-transition morph name & subtle 3D tilt | **KEEP (Upgrade)** |
| `src/components/sites/campus-lost-found/ItemDetail.tsx` | Item detail & claim form | Expand with status timeline, location mini-map, dynamic category questions, similar items, view-transition hero | **KEEP (Upgrade)** |
| `src/components/sites/campus-lost-found/ReportForm.tsx` | Report lost & found forms | Split/enhance for rich `/report/lost` wizard + `/report/found` 3-mode intake + live possible matches + cropper + DPDP consent | **KEEP (Upgrade)** |
| `src/components/sites/campus-lost-found/ClaimsCenter.tsx` | Legacy claims center | Replace with comprehensive `/dashboard` component | **DELETE -> Replaced by Dashboard** |
| `src/components/sites/campus-lost-found/AuthForm.tsx` | Login & register UI | Upgrade with split design, password strength meter, DPDP & minor consent notice, `/signup` canonical flow | **KEEP (Upgrade)** |
| `src/components/sites/campus-lost-found/AdminDashboard.tsx` | Legacy admin console | Replace with modular `/manage` role-gated console (`Overview`, `SubmissionsInbox`, `Operations`, `People`, `Privacy`, `Audit`) | **DELETE -> Replaced by ManageConsole** |

---

## 4. API Audit

| Endpoint Group | Purpose | Security / Upgrade Needed | Decision |
|---|---|---|---|
| `POST /api/auth/register` | Create campus account | **FIX CRITICAL BUG**: currently trusts caller-supplied `role: "staff"`; force `"student"`, capture DPDP consent record & minor/parental fields | **KEEP (Hardened)** |
| `POST /api/auth/login`, `/logout`, `/me` | Cookie session lifecycle | Add session inactivity timeout check, optional 2FA challenge verification, role & preferences (`reduceMotion`) | **KEEP (Upgrade)** |
| `GET/POST /api/items`, `GET /api/items/[itemId]` | Public board search & report intake | Add `referenceCode` (`LF-2026-xxxxx`), `brand`, `color`, `tags`, `building`, `spot`, `finderMode`, category illustration fallback, live match suggestions, workflow status | **KEEP (Upgrade)** |
| `GET/POST /api/claims`, `/verify`, `/handover`, `/acknowledge`, `/api/handovers/[id]/confirm` | Claims & supervised pickup | Support 6-digit pickup pass / QR, SLA tracking (`slaDueAt`), confetti/return completion, verifier separation | **KEEP (Upgrade)** |
| `GET /api/matches`, `/api/my/items`, `/api/notifications`, `/api/catalogs`, `/api/public/stats`, `/api/images/[imageId]` | Supporting campus APIs | Wire stats & map hotspots, mark notifications read, support category/building metadata | **KEEP (Upgrade)** |
| `GET/POST /api/track/[code]`, `/api/alerts`, `/api/help` | Public tracking, saved search alerts, help messages | Needed for Phase 2 features & Phase 3 unified Submissions Inbox | **ADD (New)** |
| `/api/manage/*` (`/api/admin/*`) | Role-gated management APIs (`overview`, `submissions`, `export` CSV/XLSX/PDF, `compare`, `people`, `privacy`, `unmask`, `retention`, `deletions`, `audit`, `weekly-summary`) | Strict RBAC per role (`admin`, `manager`, `staff`, `verifier`), mandatory reason prompt & audit logging on viewing private details, keep compatibility aliases where needed | **MERGE & EXPAND (`/api/manage/*`)** |

---

## 5. Public Asset Audit

| Asset Path | Current Usage | Size | Decision |
|---|---|---|---|
| `public/sites/peachweb/fish.glb` | 3D fish mesh on `/` | ~609 KB | **KEEP** |
| `public/sites/peachweb/jellyfish.glb` | 3D footer jellyfish mesh on `/` | ~1.43 MB | **KEEP** |
| `public/sites/peachweb/environment.hdr` | PBR lighting map for 3D scene on `/` | ~26 KB | **KEEP** |
| `public/sites/peachweb/fonts/inter-latin.woff2` | Self-hosted Peach Inter variable font | — | **KEEP** |
| `public/videos/connected-water-scrub.*` | Hero scrub dive video (`1280x720`, 24fps, all-intra MP4) & poster | ~8.2 MB MP4 / 212 KB JPG | **KEEP (MP4 all-intra + remove redundant heavy WebM if unused or verify codec)** |
| `public/videos/connected-water-background.*` | Middle underwater crossfade loop & poster | ~1.4 MB MP4 / 1.27 MB WebM | **KEEP** |
| `public/Subject_performing_slow_action_*` | Footer ambient underwater video & poster | ~976 KB MP4 / 691 KB WebM | **KEEP** |
| `public/jellyfish_starfish_*` | Orphaned assets only used by deleted `MarineDividerBand.tsx` | ~3.6 MB total | **DELETE** |
| `public/sites/peachweb/builder-loop.mp4`, `gallery-*`, `scene-*`, `step-*`, `brand-*`, `muzli.svg`, `menu-logo.png`, `award-w.svg`, `social-*`, `asset-manifest.json` | Dead PeachWeb showcase media (~15 MB) never used by Campus Lost & Found | ~15 MB | **DELETE** |
| `public/images/items/*.svg` / `.webp` | Illustrated category item visuals (Electronics, Bags, Keys, Wallets, ID Cards, Outerwear, Accessories, Books) | Small (~5–20 KB each) | **ADD (Consistent seeded artwork)** |
