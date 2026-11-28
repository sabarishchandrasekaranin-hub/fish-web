# PeachWeb homepage reverse-engineering brief

## Route map and ownership

| Source | Local | Scope |
| --- | --- | --- |
| `https://peachweb.io/` | `/` | Homepage, responsive navigation, hero, all content sections, support panel, and footer |

The homepage is the only local route in scope. Navigation links for pricing, feature pages, gallery items, the builder, tutorials, booking, and social destinations keep their source destinations. The implementation lives in `src/components/sites/peachweb/`; source assets and their original URLs are indexed in `public/sites/peachweb/asset-manifest.json`.

## Observed page structure

1. **Hero and navigation** — full viewport pastel dunes, animated fish, floating glass bubbles, and a reflective waterline. At 1440×900 the waterline is around y=620, the headline begins near x=85/y=588, and the scroll prompt sits around x=1195/y=695. The header has a dark PeachWeb logo, translucent centered navigation, login/booking actions, and an Awwwards tab. At 390×844, the dune ridge crosses near y=310 and the waterline near y=520; the hero headline appears below the first screen.
2. **Builder** — “No-Code 3D Website Builder.” with a builder video, “Tell us About Yourself,” “Pick Your Theme,” and “Edit & Launch.” The source desktop hero ends near document y=1440; the mobile hero ends around y=1468.
3. **Awards and gallery** — three recognition cards followed by six project examples. Gallery projects use source posters and hover video previews.
4. **Use cases** — “Launch your Visually Stunning Interactive 3D Website.” with Book a Call and Browse 3D Websites actions, then Ecommerce, Tech, Creative, and Storytelling cards. Desktop uses three cards per row; mobile uses a single full-width card column and the Browse Gallery label.
5. **Builder CTA** — “Unlocking Award Winning Websites in Minutes.” with source device artwork and a builder link.
6. **Expert CTA** — “Get your 3D Website with our Experts.” with booking/pricing links, three steps, and a moving keyword marquee.
7. **Footer** — underwater scene with animated fish and jellyfish, “Start building magic today.”, booking/start actions, navigation groups, social links, and “Peach Worlds Ltd © 2025”. Product lists Features; Resources lists Marketplace, Tutorials, Discord, and Contact Sales.

## Observed interactions

- Product opens a grouped menu for Features, Become an Expert, and four use-case categories. Use Cases opens Gallery and the four categories. Resources opens Marketplace, Tutorials, Discord, Blog, Contact Sales, and Hire an Expert. Pricing and header actions navigate to source destinations.
- The mobile menu opens as a full-height overlay; Product, Use Cases, and Resources reveal nested link lists with Back and close actions.
- The fish scene animates continuously and the hero changes with scroll. The source uses richer custom water shading than a static image.
- Gallery posters play their matching source videos on hover and keyboard focus.
- The help panel contains Chat, FAQs, and Contact tabs. FAQ prompts expand with source copy; Contact links to `lucas@peachweb.io` and Calendly.

## Asset map

- `scene-main-bg.webp`: extracted hero dunes.
- `fish.glb`, `jellyfish.glb`, `environment.hdr`: animated models and environment lighting.
- `brand-logo.svg`, `brand-logo-dark.png`, and `menu-logo.png`: source PeachWeb marks.
- `builder-loop.mp4`, `builder-ui.webp`, and `step-*.webp`: builder demo and steps.
- `award-w.svg` and `muzli.svg`: award/press marks.
- `gallery-*.webp` and `gallery-video-*.mp4`: six project posters and previews.
- `scene-*.webp`: source use-case and CTA artwork.
- `fonts/inter-latin.woff2`: locally hosted Inter font used by the source.

## Comparison notes

The local `/` route was reviewed at 1440×900 and 390×844. It uses the source hero backdrop and models, aligns the headline/waterline/bubbles and responsive header to the observed positions, and implements the menu, gallery previews, help panel, CTAs, and footer links. The live source uses a richer underwater environment and more detailed water shader and scroll timing than the local reconstruction, so the animated scenes remain close visual matches rather than pixel-identical copies.
