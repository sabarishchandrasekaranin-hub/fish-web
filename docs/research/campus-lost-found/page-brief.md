# Campus Lost & Found visual and route brief

## Phase 0: repository findings

- The pre-transformation app had one local route: `/`, a PeachWeb homepage, with the reconstruction in `src/components/sites/peachweb/PeachWebHome.tsx` and its CSS module.
- The extracted visual assets are under `public/sites/peachweb/`: `scene-main-bg.webp`, `fish.glb`, `jellyfish.glb`, `environment.hdr`, and `fonts/inter-latin.woff2`.
- `PeachScene.tsx` loads the GLB files with `GLTFLoader` and `MeshoptDecoder`; `AnimationMixer` plays their embedded animations. The hero reflection is a mirrored clone of the fish model. Footer scenes add two animated jellyfish and underwater lighting. Bubble meshes and scene rotation provide subtle movement.
- There is no custom `ShaderMaterial` or standalone water-shader source in this repository. The extracted background carries the dunes and water image; CSS adds the waterline/ripple treatment, while Three.js draws the animated fish and its reflected clone. The transformation keeps those existing effects and does not describe them as a custom shader.
- Peach Inter is loaded from the extracted local WOFF2. The old layout uses a floating translucent nav, oversized rounded type, section labels, dark ink panels, pastel coral/lilac actions, responsive cards and an animated underwater footer.
- The original source brief `docs/research/peachweb/page-brief.md` records 1440×900 desktop and 390×844 mobile geometry, source navigation states, section order and asset mapping. The live source was reopened at 390px width during transformation; its pastel dunes, glassy bubble, central animated fish, waterline/reflection, PeachWeb wordmark and floating help widget were observed.

## Visual mapping

| Original PeachWeb system | Campus implementation |
| --- | --- |
| `/` hero with dune and water image | `/` hero with the same `scene-main-bg.webp`, fish GLB, translucent nav, glass CTA and waterline ripple overlay |
| Three.js clownfish scene and reflection | Reused `PeachScene`; retained GLB animation, lighting, reflection, asset paths and lifecycle cleanup |
| PeachWeb footer CTA and ocean scene | Campus help CTA with the existing animated fish/jellyfish footer scene and footer CSS |
| Peach Inter, navy/coral/lilac palette, glass nav and cards | Retained locally hosted font, palette and translucent/glass language across every route |
| Mobile menu, source page scroll, animated details | Responsive campus navigation, card/form layouts, native FAQ disclosure, reduced-motion-aware Three.js scene |

## Route map

| Local route | Purpose |
| --- | --- |
| `/` | Landing page, how it works, recent public reports, matching, verification, database statistics and FAQs |
| `/browse` | Search, lost/found, category, campus area, date and sort filters with pagination |
| `/items/[itemId]` | Public redacted item details and private claim submission for found reports |
| `/report/lost` | Authenticated lost item form |
| `/report/found` | Authenticated found item and initial custody form |
| `/sign-in`, `/create-account` | Secure local password authentication; public roles are student or staff |
| `/claims` | Claim history, review notifications, own matching suggestions, requested details and claimant-only handover code |
| `/about` | Service guide and privacy explanation |
| `/admin` | Server-role-protected claim/match review, scheduling, handover, custody, ageing/disposal, catalogs, analytics, audit and user access controls |

## Visual and functional comparison status

The landing page and common routes reuse the actual local PeachWeb art, font and Three.js models rather than substitute fish drawings. New pages use the same dark ink, pastel glow, translucent card and rounded navigation system. At wide widths the top navigation is a centered glass pill; below 1220px it collapses to the existing product's full-screen style of mobile navigation. At 600px and below forms, item cards and dashboard panels become single-column while the home steps stay in a compact two-column grid.

The transformed copy and content necessarily differ from PeachWeb because the brief requires the lost-and-found workflow. The local page uses an app navigation and task-focused cards instead of the source's builder menus, gallery videos and business CTAs. The original source's richer water rendering is not present in the pre-transformation code; the local reconstruction retains the extracted scene background, ripples, mirrored fish reflection, bubbles, GLB animation and underwater lights. Compare representative browser views after running the app; the complete source-to-local measurements remain in the original PeachWeb brief.
