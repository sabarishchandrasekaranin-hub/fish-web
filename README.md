# Fish Web — Lost and Found Management System

> **Lovely Professional University · CSE 326 · Team NDH · Project: LOST & FOUND**
> **Live Website (Vercel Production):** https://fish-web-omega.vercel.app
>
> Centralized, privacy-preserving Campus Lost & Found Management System featuring an interactive 3D scroll-diving ocean hero scene (with underwater mirror reflection), Warp Speed `/browse` experience, AES-256-GCM encrypted verification proofs, automated matching, role-governed staff review & handover workflows, and dual SQLite (local) + Neon PostgreSQL & Vercel Blob (cloud) persistence.

---

## Project Objectives

1. **Centralize lost & found reporting** across campus buildings with photo upload (EXIF metadata stripped server-side via `sharp`), category taxonomy, and location picking.
2. **Protect ownership privacy** by isolating private distinguishing details and claim verification answers in separate AES-256-GCM encrypted tables that are never exposed in public board endpoints.
3. **Accelerate discovery & recovery** via full-text/category/location search, automated similarity match suggestions, an interactive MapLibre GeoJSON campus map, and claim status tracking (`LF-2026-XXXXX`).
4. **Enforce auditable campus governance** with role-based access control (`student`, `staff`, `verifier`, `manager`, `admin`), immutable audit trails, dual-admin unclaimed expiry/disposal approval, and one-time OTP + QR supervised handovers.
5. **Preserve institutional data consent** with DPDP notice consent versioning, minor guardian consent records, self-service 2FA (TOTP), and anonymisation/deletion request workflows.

---

## Core Features

- **3D Scroll-Diving Fish Hero & Ocean Footer**: Shared Three.js WebGL stage with GLB models (`fish.glb`, `jellyfish.glb`), HDR lighting (`environment.hdr`), scrubbed & looping underwater footage, and `prefers-reduced-motion` support.
- **Public Board & Warp Speed Starfield (`/browse`)**: Canvas-based `BrowseWarpBackground` animation paired with keyword, kind (`lost`/`found`), category, building, date preset, and sort filters, grid/list/map views, Quick Preview modal, and Saved Search Alerts.
- **Interactive Campus Map (`/map`)**: Offline-capable MapLibre GL vector campus map with extruded building footprints, density hotspots, and clustered item markers.
- **Lost & Found Intake (`/report/lost`, `/report/found`)**: Multi-step intake with local draft autosave, center 1:1 image crop, EXIF stripping, live Possible Found Match suggestions while typing, and instant QR confirmation.
- **Claim Verification & Tracking (`/items/[id]`, `/track`, `/dashboard`)**: Encrypted ownership challenge submission, tracking code lookup, student active-claim pipeline tracker, notifications, and 2FA/privacy management.
- **Management & Operations Console (`/manage`)**: Role-scoped KPI overview, unified submission inbox with internal notes & tags, side-by-side match review, audit-logged secret unmasking with reason, OTP handover confirmation, CSV/XLSX/PDF exports, retention settings, and catalog management.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router, Standalone Build), React 19, TypeScript |
| UI & Styling | CSS Modules, Tailwind CSS v4, shadcn/ui / Base UI primitives, Lucide Icons |
| 3D & Animations | Three.js (`GLTFLoader`, `RGBELoader`), GSAP, Lenis Smooth Scroll, 2D Canvas (`BrowseWarpBackground`) |
| Mapping & Media | MapLibre GL JS (inline offline GeoJSON style), `sharp` (WebP conversion & EXIF stripping), `qrcode.react` |
| Backend & Security | Next.js Route Handlers, Zod validation, `scrypt` password hashes, AES-256-GCM field encryption, HTTP-only session cookies, TOTP 2FA |
| Database | SQLite via Prisma Client + SQL migrations (`prisma/schema.prisma`) |
| Testing | Vitest unit tests, Node startup/workflow integration tests, Playwright E2E + `@axe-core/playwright` accessibility checks |

---

## Screenshots

| Home Hero & 3D Fish | Public Browse Board & Warp Speed |
|---|---|
| ![Home Hero](docs/design-references/verify-home-1440.png) | ![Browse Board](docs/design-references/verify-browse-1440.png) |

| Interactive Campus Map | Management Console |
|---|---|
| ![Campus Map](docs/design-references/verify-map-1440.png) | ![Management Console](docs/design-references/verify-manage-1440.png) |

---

## Local Installation & Setup

### Prerequisites
- Node.js `>= 24` (`npm >= 11`)

### Steps
1. **Install dependencies**:
   ```bash
   npm ci
   ```
2. **Create local environment configuration**:
   ```bash
   cp .env.example .env.local
   ```
   Generate local secrets (`openssl rand -hex 32`) for `AUTH_SECRET` and `DATA_ENCRYPTION_KEY`, and set `DATABASE_URL=file:./.data/campus.sqlite`.
3. **Initialize the SQLite database & run synthetic demo seed (optional isolated demo DB)**:
   ```bash
   npm run db:setup
   npm run db:setup -- --demo
   npm run seed:campus
   ```
   To create a local administrator account via environment variables:
   ```bash
   CAMPUS_ADMIN_EMAIL="admin@campus.example" CAMPUS_ADMIN_PASSWORD="<10+chars-with-number>" npm run seed:admin
   ```
4. **Run in development or production mode**:
   ```bash
   npm run dev     # Development server (http://localhost:3000)
   npm run check   # ESLint + tsc --noEmit + next build
   npm run start   # Production server
   ```

---

## Vercel Cloud & Persistent Local Deployment

- **Production Deployment (Vercel Hobby Plan):** Hosted at [https://fish-web-omega.vercel.app](https://fish-web-omega.vercel.app) backed by **Neon PostgreSQL** (`prisma/schema.postgres.prisma`) and **Vercel Blob** WebP storage (`src/lib/server/uploads.ts`), with `vercel.json` keeping schema migrations and demo seeding isolated from ordinary builds.
- **Persistent Docker / Local SQLite Deployment:** Configured with `prisma/schema.prisma`, `Dockerfile`, and `scripts/docker-entrypoint.mjs` for `/data/campus.sqlite` and `/data/uploads` volume mounts (`SEED_DEMO_ON_EMPTY=1`).
- Insecure hardcoded demo passwords and default administrator accounts are automatically disabled in cloud/container deployments (`disableDefaultCredentials`); configure private admin credentials at runtime via `CAMPUS_ADMIN_EMAIL` and `CAMPUS_ADMIN_PASSWORD` if needed.
- `/api/health` verifies active database connectivity (`postgresql` or `sqlite`) and returns HTTP `200` only when the database is initialized.

---

## Verification & Testing

```bash
npm run check           # Lint + TypeScript + Next.js production build
npm test                # Vitest unit tests (RBAC, workflows, matching, exports)
npm run test:startup    # Startup sequence & catalog parser tests
npm run test:workflows  # Isolated end-to-end API, auth, RBAC, and handover tests
```

---

## Asset Attribution & Distribution Notes

- **Open-Source Libraries**: See `package.json` and `LICENSE` (MIT). Includes Three.js (MIT), MapLibre GL JS (BSD-3-Clause), GSAP (Standard No-Charge License), Lenis (MIT), Lucide Icons (ISC), Prisma (Apache-2.0), Next.js (MIT), Zod (MIT), Sharp (Apache-2.0).
- **Typography**: Inter variable webfont (`public/sites/peachweb/fonts/inter-latin.woff2`), licensed under the SIL Open Font License 1.1.
- **Visual & 3D Assets (`public/`)**: Category SVG icons (`public/images/items/*.svg`) are original geometric SVGs authored for this project; `fish.glb`, `jellyfish.glb`, `environment.hdr`, `scene-main-bg.webp`, and local ocean video loops in `public/videos/`, `public/media/`, and `public/Subject_performing_slow_action_*` are bundled strictly for academic demonstration and project evaluation.
