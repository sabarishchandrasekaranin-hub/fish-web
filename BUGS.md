# Resolved Bugs & Verification Log (`BUGS.md`)

1. **Privilege Escalation in Self-Registration (`POST /api/auth/register`)**:
   - **Root Cause**: `registerSchema` previously accepted `role: z.enum(["student", "staff"])`, letting unauthenticated callers self-register with staff privileges.
   - **Fix**: Hardened `registerSchema` & `/api/auth/register` to always enforce `role: "student"` and require explicit DPDP consent (`consentAccepted: true`, plus `guardianEmail` for minors). Added test coverage in `tests/unit/campus.test.ts` and `scripts/test-campus-workflows.mjs`.

2. **Duplicate WebGL Contexts & Multi-rAF Loop Contention on `/`**:
   - **Root Cause**: `CampusIntro` (`<PeachScene underwater />`), `CampusHome` (`<PeachScene />`), and `CampusFooter` (`<PeachScene footerScene />`) instantiated three simultaneous WebGL contexts and static footer imports pulled `three.js` and videos into every inner page.
   - **Fix**: Removed the WebGL context from `CampusIntro`, consolidated the 3 glowing jellyfish into the ONE `<PeachScene />` canvas inside dynamically loaded `HomeStage` (`next/dynamic(..., { ssr: false })`), drove `Lenis(autoRaf: false)` + `gsap.ticker` + `ScrollTrigger.update` from one callback (`scene-loop.ts`), fixed the FAQ-to-footer spline continuity bug while preserving idle bob & tail sway, and scoped footer video to `/` only.

3. **Empty / Zeroed Home Feed & Admin Footer Exposure**:
   - **Root Cause**: Fresh instances showed `"No reports yet"` / `0`, and `CampusFooter` rendered a static `'Admin access'` link to unauthenticated users.
   - **Fix**: Server-rendered live DB stats/items on `/` (`src/app/page.tsx`) paired with deterministic 40-item campus seeding (`npm run seed:campus`) and role-gated console navigation visible strictly to `staff`/`verifier`/`manager`/`admin`.
