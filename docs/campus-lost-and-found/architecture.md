# Campus Lost & Found Management System

## Local development

Requirements: Node.js 24+, Docker Desktop, and the packages in `package-lock.json`.

```bash
cp .env.example .env.local
# Replace AUTH_SECRET and DATA_ENCRYPTION_KEY with two different outputs from:
openssl rand -hex 32
docker compose up -d mongodb
npm install
npm run dev
```

Open `http://localhost:3000`. Docker Compose publishes MongoDB only on `127.0.0.1:27017`; no external MongoDB credentials are needed for local development. `npm run dev` reads `.env.local`. The app stores sanitized WebP uploads outside `public/` in `data/uploads/`; `.gitignore` excludes that data. Docker development can run with `docker compose up dev mongodb --build` at `http://localhost:3001`.

### First system administrator

The public registration API only accepts `student` or `staff`. Seed the first system administrator explicitly:

```bash
CAMPUS_ADMIN_EMAIL=you@campus.edu CAMPUS_ADMIN_PASSWORD='a-long-password-with-a-number' npm run seed:admin
```

Use the selected password to sign in, then assign the `security` and `campus_admin` roles to approved staff accounts from **Admin → User & role management**. The seed script has no default credentials and never prints the password.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Local MongoDB or managed MongoDB connection URI |
| `AUTH_SECRET` | At least 32 characters; keyed fingerprint for one-time handover codes |
| `DATA_ENCRYPTION_KEY` | Exactly 64 hex characters; AES-256-GCM key for private item clues, claim answers and stored claimant OTPs |
| `UPLOAD_DIR` | Private filesystem path for re-encoded public report photos; default `data/uploads` |
| `DEFAULT_RETENTION_DAYS` | Initial retention period if no database setting has been saved; default 180 days |
| `PORT`, `DEV_PORT`, `MONGO_PORT` | Optional local port overrides |

Keep `.env.local` private and back up `DATA_ENCRYPTION_KEY` separately from MongoDB. Losing that key makes encrypted verification clues and active claimant codes unreadable. Never add real production secrets to `.env.example` or source control.

## Data and API boundaries

- MongoDB collections: `users`, `sessions`, `items`, `item_private_details`, `claims`, `claim_private_details`, `match_suggestions`, `images`, `notifications`, `handovers`, `custody_records`, `disposal_records`, `categories`, `campus_locations`, `retention_config`, `audit_entries`, and `rate_limit_buckets`.
- Public item JSON comes from an explicit allow-list in `src/lib/server/items.ts`. It includes title, category, kind, general campus area, approximate date, public description and public image URL only.
- Private item clues and claimant answers are encrypted in separate collections and are read only by server code to calculate a similarity score. Public APIs, claimant claim histories and match suggestions never return those values or the verification score. Only authorized claim reviewers receive the score.
- Image uploads are limited to 5 MB JPEG/PNG/WebP, checked by file signature, decoded and re-encoded as WebP with orientation applied and metadata stripped. Files live outside `public/`; an image route serves them only when a live public item references the public asset. Photos themselves are public, so reporters must crop out identifying clues they intend to keep private.
- Session tokens are random, stored as SHA-256 hashes, and sent in `HttpOnly`, `SameSite=Lax` cookies; production cookies are `Secure`. Passwords use Node `scrypt`. Login, registration, reports, claims, verification and handover checks use database-backed rate-limit buckets. Unsafe requests reject a supplied cross-origin `Origin` header.
- Every review, role, retention, catalog, custody, disposal and handover operation performs server-side role checks and writes an audit record. Public signup cannot assign security or administrator roles.
- Matching uses MongoDB text search to select candidates and scores public item words, category, area and report date. Suggestions are explicitly unconfirmed; private details are not used for search.
- Disposal is a staff queue. Items age into it after the configured retention interval; two distinct campus administrators must approve before completion. No scheduled job automatically deletes or disposes items.

## Workflows implemented

1. Student/staff account registration and sign-in.
2. Lost/found reporting with optional sanitized photo and required private owner clue.
3. Public search/filter/sort/pagination with redacted cards and item pages.
4. Candidate pairing and safe match explanations.
5. Claim submission and server-side private answer scoring; claimant cannot read expected answers or scores.
6. Security review, campus administrator ownership approval, claimant notification, supervised scheduling and short-lived OTP confirmation.
7. Atomic conditional item state checks, custody records, handover timestamp and return notification.
8. Retention setting, ageing queue, two-person disposal approval and archive record.
9. Category/location management, role management, audit review and database-derived analytics.

## Limits and production deployment

- This local build uses in-app notifications. Email/SMS delivery, institutional SSO, campus identity verification, live help desk destinations, and externally managed object storage are not configured.
- Campus locations are an editable starter catalog. A production deployment should load the institution's approved location names and retention policy.
- Similarity scoring is a review aid, not a machine-learning ownership decision. Image similarity is not implemented.
- The handover workflow uses conditional MongoDB writes and an audit trail. For high-availability production deployment, use a replica set and wrap approval/handover/disposal multi-document writes in MongoDB transactions, then add operational monitoring, backup/restore drills, email delivery, storage lifecycle policies, and privacy review.
- The original cloned `PeachScene` had no custom water shader source. It used the extracted background image, CSS water ripples and a mirrored animated fish clone. That implementation is retained; no shader file is claimed as existing.
- There are no fabricated items or analytics. Empty database screens show empty states and zero totals.

## Checks

```bash
npm run lint
npm run typecheck
npm run build
npm run check
npm run test:workflows
```

`npm run check` runs lint, typecheck and the optimized production build. `npm run test:workflows` starts an isolated MongoDB and Next.js instance and exercises the registration, redaction, claim, handover and custody paths without changing the local database. Deployment requires a managed, access-controlled MongoDB and strong externally stored secrets.
