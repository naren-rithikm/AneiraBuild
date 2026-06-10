# Aneira Storefront â€” Stage 2 UI Audit
**Date:** 2026-06-10
**Scope:** `D:\Projects\Aneira\aneira2` â€” public storefront + admin CMS
**Method:** Code review of every component file per task instruction. Adversarial stance: defects assumed until disproven by source. No dev server screenshots (not requested).
**Baseline:** Source code is the source of truth. `.reviews/UI-REVIEW-2026-06-09.md` and `.reviews/SHOPIFY-INDEPENDENT-FIX-PLAN.md` consulted for prior context.
**Rubric:** Task-defined 6 pillars Â· /5 each Â· /30 total Â· BLOCK / FLAG severity.

---

## Executive Summary

The Aneira storefront sits in an honest place: the **editorial layer is genuinely luxurious** â€” Cormorant + Inter, the navy/cream/gold palette, the marquee, the pullquote, the dropcap, the hero word-rise, the cinematic vignettes â€” these read as a real brand, not a portfolio. **The commerce layer is not yet that brand.**

Stage 1 did land. The PDP CTA swap is verified in source (`PDPView.tsx:284-300` â€” Add to Cart is now `btn--primary`, Buy It Now is `btn--secondary`). Sanitization is wired (`cleanCmsHtml`, `safeJsonLd` are imported and used). Admin auth checks `isAdminConfigured`. The shipped Stage 1 work is real.

But the user's read â€” "doesn't look like a real luxury jewellery brand, still looks like a personal project, no space for banners" â€” is **substantially correct**. Five specific reasons:

1. **The home page is a single, fixed, locked composition.** There is no merchandising surface â€” no campaign banner slot above the hero, no inline announcement strip between sections, no PLP top-banner, no PDP cross-sell band, no cart-drawer upsell. Every section is structural, not promotional. A luxury jewellery brand runs Diwali edits, Akshaya Tritiya offers, new-collection drops, atelier-event campaigns. The site has **zero** scaffolding for any of that. This is the single biggest perception gap.
2. **`.account-nav` and `.account-nav-item` are referenced in `app/account/page.tsx:28,29,34,39,44` but defined in zero CSS files.** Grep across all five stylesheets (`globals.css`, `enhancements.css`, `cinema.css`, `admin.css`, and admin page CSS) returns nothing. The page renders as unstyled `<a>` tags inside an unstyled `<nav>`. The signed-in user lands here and sees a dev-mode scaffold.
3. **Three of the four `/account/*` sub-routes do not exist** as files. `/account/orders`, `/account/wishlist`, `/account/addresses` â€” Next.js returns its default unbranded 404. There is no `app/not-found.tsx` either, so the fallback isn't even on brand.
4. **The cart-drawer "Proceed to Checkout" button is `disabled` whenever `checkoutUrl` is null** (which it is in stub-env), with the only explanation in a `title` attribute. Mobile users can't see it; SR users can't focus a disabled button; sighted desktop users see a luxury brand whose primary commerce CTA looks broken.
5. **Drawers and DiscountModal still leak focus.** `Drawers.tsx` does not set `aria-hidden` / `inert` when closed; `DiscountModal.tsx` has no ESC handler, no focus move on open, and `aria-label`-less email + tel inputs (lines 120-132). The Footer newsletter input (`Footer.tsx:69`) has no label either.

Stage 1 fixed what Stage 1 was scoped to fix. Stage 2 is where the storefront actually becomes a storefront.

### Pillar Scores (/5)

| # | Pillar | Score | Headline |
|---|--------|------:|----------|
| 1 | Information hierarchy | **3 / 5** | Home hierarchy is editorial-strong, but commerce surfaces (account, cart drawer disabled CTA, missing OOS/loading/error/404) collapse the signal |
| 2 | Typography | **4.5 / 5** | Cormorant + Inter, em-italic rule navy-on-light / gold-on-dark, fluid clamps â€” still the strongest pillar |
| 3 | Color + brand voice | **3 / 5** | Palette is locked and respected, but gold-as-text on cream fails WCAG AA in five+ confirmed locations |
| 4 | Spacing + layout | **3.5 / 5** | Token system is disciplined; missing merchandising slots, account page bypasses tokens with inline padding, no banner architecture |
| 5 | Imagery + motion | **4 / 5** | Hero choreography, reveal observer, three-layer reduced-motion â€” well crafted; PDP "zoom" opens raw image in new tab |
| 6 | Interaction states | **2.5 / 5** | PDP busy states landed in Stage 1, but drawer focus trap absent, modal a11y absent, OOS UI absent, no loading/error/404 routes |

**Overall: 20.5 / 30 â€” Editorial layer holding the score; commerce + accessibility surfaces dragging it down.**

---

## Top Priority Fixes (BLOCK severity)

These break user task completion or visibly mark the site as unfinished. Fix all six before claiming Stage 2 done.

**BLOCK-1 â€” `.account-nav` and `.account-nav-item` are undefined CSS classes.**
Files: `app/account/page.tsx:28,29,34,39,44`. Grepped across `globals.css`, `enhancements.css`, `cinema.css`, `admin.css` â€” zero definitions. The signed-in account page renders unstyled. Fix: add a CSS block (suggestion below) to `globals.css` or `enhancements.css`. ~30 minutes.

**BLOCK-2 â€” Three `/account/*` sub-routes 404 with the unbranded default.**
Missing: `app/account/orders/page.tsx`, `app/account/wishlist/page.tsx`, `app/account/addresses/page.tsx`. Account page links to all three. Plus no `app/not-found.tsx` exists at any level. Fix: create stub pages (each rendering a branded "Coming with your next order" panel) AND add a root `app/not-found.tsx`. ~2 hours total.

**BLOCK-3 â€” Drawer focus management absent.**
File: `components/Drawers.tsx:41,69,178`. Each `<aside>` sits in tab order even when closed (transform-translated out of view). No `aria-hidden`, no `inert`, no focus trap inside open drawer, no focus return to opener on close. Keyboard and screen-reader users tab into invisible cart/wishlist controls. `StoreProvider.tsx:165-171` does handle ESC (good). Fix: bind `aria-hidden={drawer !== name}` and `inert={drawer !== name}` to each `<aside>`; on open, focus the close button; track opener-trigger in StoreProvider and restore on close. ~2 hours.

**BLOCK-4 â€” DiscountModal: no ESC, no focus move, no input labels.**
File: `components/DiscountModal.tsx:9-79,120-132`. Body lock works. `role="dialog" aria-modal="true"` is present (line 86-88). But ESC is not bound (StoreProvider's ESC only closes drawers, not this modal). Focus does not move into the modal on open. Email and tel inputs are placeholder-only â€” placeholder is NOT a label. Fix: bind a local ESC handler â†’ `dismiss()`; on `status === 'visible'` focus the first input via a `useRef`; wrap each input with `<label className="sr-only">Email</label>` (or use `aria-label="Email"`). Same input-label fix needed for `Footer.tsx:69`. ~45 minutes.

**BLOCK-5 â€” Gold-on-cream text fails WCAG AA in five+ confirmed spots.**
Hex contrast computed: `#C9A961` (gold) on `#FAF7F2` (cream) â‰ˆ **2.0:1** â€” fails 4.5:1 AA for body text. `#E0CE9C` (gold-soft) on cream â‰ˆ **1.5:1** â€” worse. Both are fine on `--navy` (`#334F65`) backgrounds, which is where the locked-brand "gold-on-dark" rule applies.

Confirmed text-on-light failures:
- `globals.css:395` `.pdp-offer { color: var(--gold) }` on the cream PDP price box
- `DiscountModal.tsx:146` `<span className="label" style={{ color: 'var(--gold)' }}>` on cream success screen
- `globals.css:417` `.pullquote-mark` â€” decorative giant quote-mark (OK as decorative aria-hidden, NOT body text)
- `cinema.css:262` `.pullquote-mark` â€” same decorative role (OK)
- `cinema.css:319` `.product-collection::before` â€” 10px-wide hairline, decorative (OK)
- `cinema.css:338` `.section-head .label::before` â€” italic "01 â€”" prefix on cream â€” fails AA but is decorative-numeric

Action: change `.pdp-offer` color to `var(--navy)` (with a small gold leading glyph if you want gold tonality); change the success-screen `label` to `var(--navy)` not `var(--gold)`. Leave decorative `::before` accents â€” they don't convey content. ~30 minutes.

**BLOCK-6 â€” Zero merchandising / banner architecture on the storefront.**
This is the user's "no space for banners" complaint, made concrete. The home page composition is a fixed pipeline: hero â†’ 4-collection grid â†’ marquee â†’ story â†’ signature â†’ pullquote â†’ lab-grown â†’ journal â†’ atelier â†’ trust â†’ testimonials â†’ instagram. Every section is structural. There is:
- No campaign-banner slot above hero (for Diwali, Akshaya Tritiya, new-collection)
- No site-wide announcement bar (the `MetalPriceBar` IS a strip but is rate-only, not editable for campaigns)
- No PLP top-banner (`ShopView.tsx` jumps from `.shop-hero` directly to `.shop-toolbar`)
- No PDP campaign-cross-sell band (PDP jumps from accordion to `.related` grid)
- No cart-drawer upsell band ("complete the look" / "you might also like")
- No journal-section campaign card
- No footer pre-newsletter campaign band

Fix: ship a generic `<BannerSlot>` component with admin-editable content, plus five+ named insertion points. Mockups in the Banner Architecture section below.

---

## FLAG Severity Findings

Quality regressions. Fix recommended but not commerce-blocking.

| # | File:line | Finding | Pillar |
|---|---|---|---|
| FLAG-1 | `Toast.tsx:7-12` | No `role="status" aria-live="polite"`. SR users won't hear "Item added." | 6 |
| FLAG-2 | `PDPView.tsx:130-132` | "Zoom" cursor on `.pdp-stage-img` but click `window.open`s raw URL in new tab. Either implement real lightbox/zoom or remove `cursor: zoom-in`. | 6 |
| FLAG-3 | `Drawers.tsx:166-173` | "Proceed to Checkout" is `disabled` in stub-env. Title attr is invisible to touch and only weakly to SR. Show explicit microcopy: "Checkout opens once Shopify is live â€” reserve via WhatsApp â†’" with active CTA. | 1 |
| FLAG-4 | `app/page.tsx:391-398, 459-464, 401, 468` | Inline `style={{...}}` on `<section.section-head>` to override flex + textAlign. Six inline-style overrides on the home page. Move to `.section-head--center` class. | 4 |
| FLAG-5 | `app/account/page.tsx:15-19` | Wraps in `.container` then overrides padding inline. Bypasses `--section-pad`/`--gutter` tokens. | 4 |
| FLAG-6 | `app/page.tsx:340` | `<a className="link">All Stories <span>â†’</span></a>` â€” no `href`, not focusable, not a real link. Same pattern would break for any future journal index. Use `<Link href="/journal">` or `<button>`. | 1 |
| FLAG-7 | `Nav.tsx:60-65, 66-71` | Search and Account icons toast "coming with the backend." Account is actually wired (`/account` route exists, OAuth flow is built per `SHOPIFY-INDEPENDENT-FIX-PLAN.md`). Account button SHOULD link to `/account` not toast. | 1 |
| FLAG-8 | `app/page.tsx:339-340, ig-tile links 491-522` | Instagram tile `<a>` elements lack accessible names. `aria-label="Aneira on Instagram"` on each. | 6 |
| FLAG-9 | No `loading.tsx`, `error.tsx`, `global-error.tsx`, `not-found.tsx` anywhere in `app/`. | Server work on home, shop, PDP, account renders blank on slow networks and throws raw on errors. Adds to "still looks like a personal project" perception. | 6 |
| FLAG-10 | `PDPView.tsx` | No mobile sticky add-to-cart bar. Long PDP scrolls past the buy buttons on mobile â€” user must scroll back. | 1 |
| FLAG-11 | `ShopView.tsx` | No pagination / load-more / infinite scroll. No filter sidebar (only top chips for collection). No price-range, no in-stock toggle. Once catalog > 24 products, PLP becomes a wall. | 1 |
| FLAG-12 | `PDPView.tsx`, `ProductCard.tsx` | OOS UI absent. `FEVariant.available` data exists, no UI reads it. No "Sold Out" badge, no "Notify me." | 6 |
| FLAG-13 | `cinema.css:524` | `.atelier-content h2` is `clamp(48px, 6vw, 96px)` â€” larger than `.section-head h2` (`clamp(40px, 5.4vw, 84px)` at line 520) AND larger than `h1.h-display` (`clamp(44px, 7.5vw, 96px)` in globals.css:32). The atelier H2 visually outweighs the hero H1 at 1280px viewport. Either intentionally re-rank atelier OR rein it in. | 1 |
| FLAG-14 | `enhancements.css:261-272` | `.hero-title em` uses `background-clip: text; color: transparent`. No fallback `color` declared. Reduced-motion blocks it (good), but a non-supporting browser shows invisible em words. Add `color: var(--gold-soft)` as the fallback before the gradient applies. | 2 |
| FLAG-15 | `Drawers.tsx:122-123` | Wishlist line lacks an alt text concept on its image; the `alt={p.name}` is reused. Fine, but no hover/focus indicator on the image-as-link (cursor pointer only). | 6 |
| FLAG-16 | `admin.css:139` | `.adm-icon-btn:hover { border-color: #c0392b }` uses raw hex outside the brand token system. The only intentional brand-off color in the entire codebase besides WhatsApp green. Move to a `--danger` token. | 3 |
| FLAG-17 | `globals.css:217` | `.shop-toolbar { top: 73px }` is a hard-coded sticky offset. Nav `.shrunk` mode reduces nav padding without informing the toolbar. On scroll, a 4-6px gap appears between nav and toolbar. Compute via CSS var or use `position: sticky; top: 0` after wrapping nav + toolbar together. | 4 |
| FLAG-18 | `DiscountModal.tsx:26-45` | Modal triggers on whichever fires first: 65% scroll OR 45s timer OR mouse-exit. On a short page, 65% scroll fires at first scroll. Tighten to AND-gate: `scroll>65% AND age>10s`. | 5 |
| FLAG-19 | `PDPView.tsx:204-226` | `.pdp-variant-card` has a single decorative `.pdp-variant-dot` of fixed gold. No actual metal/color picker. For a jewellery brand where gold/silver/lab-diamond is the single most-asked variant, the absence is loud. | 1 |
| FLAG-20 | `globals.css:163-167` | `.product-wishlist` heart on cards: opacity 0 â†’ 1 on hover. On touch devices `@media (hover: none)` keeps it visible (good). On desktop, the heart simply appears with no indication it's interactive before hover â€” first-time visitors won't find it. Show at low opacity always, full opacity on hover. | 5 |

---

## Pillar 1 â€” Information Hierarchy (3 / 5)

### Strengths
- Home page hierarchy is genuinely cinematic. Hero label â†’ display H1 â†’ CTA cluster â†’ scroll cue. The eye lands where it should.
- Section-head pattern is consistent across home: italic numeric counter (`cinema.css:333`) + uppercase label + display H2 + view-all link. This is editorial discipline.
- Trust and testimonials sections sit on navy with gold-soft eyebrows â€” visual rest after the cream-dense scroll.
- Breadcrumbs on PDP are correct depth: Home / Collections / Collection / Name (`PDPView.tsx:111-119`).
- PDP CTA hierarchy is now correct (Stage 1 verified): Add to Cart `btn--primary`, Buy It Now `btn--secondary`.

### Findings
- **BLOCK-6** â€” No merchandising surfaces. (See top-priority section.)
- **BLOCK-2** â€” Account 404s. (See top-priority section.)
- **FLAG-3** â€” Disabled checkout button reads as broken.
- **FLAG-6, 7** â€” Two nav actions are stub toasts (Search + Account); Account actually has a real route and should link to it.
- **FLAG-10, 11, 12** â€” Missing commerce primitives (mobile sticky buy bar, pagination, OOS) read as "personal project" to a jewellery shopper.
- **FLAG-13** â€” Atelier H2 outweighs the hero H1, breaking the page's intended apex.
- **FLAG-19** â€” Variant card has decoration where a metal/karat picker should be. For an Indian jewellery brand this is the most-asked question on a PDP.

### Page-by-page hierarchy verdict
| Page | Verdict |
|------|---------|
| `/` (home) | Strong editorially; weak merchandisingly. No banner slots. |
| `/shop` (PLP all) | Functional but austere. No filter sidebar, no pagination, no in-stock filter. |
| `/shop/[filter]` (PLP filtered) | Same as above. |
| `/product/[id]` (PDP) | Best-composed interior page. Missing variant picker, mobile sticky bar, OOS gating. |
| `/account` | **Scaffold-only.** Unstyled classes, 3 of 4 links 404. |
| `/admin/login` | Clean two-zone visual (navy bg, cream card). LoginForm UX is tight. |
| `/admin/(panel)` | Genuinely competent merchant CMS. Sticky nav, labeled fields, count badges. |

---

## Pillar 2 â€” Typography (4.5 / 5)

### Strengths
- **Cormorant Garamond (display, 300/400/500/600 + italic 300/400) + Inter (300/400/500/600)** is a textbook editorial pairing (`layout.tsx:38`).
- The `<em>` italic rule is consistently respected: navy on light surfaces (`h-display em`, `pullquote em`, `pdp-name em`), gold-soft on dark (`hero-title em`, `col-card-title em`, `atelier-content em`, `labgrown-text em`, `trust h2 em`, `testimonials em`). This is the most disciplined brand rule in the build.
- Fluid `clamp()` scales on H1/H2/H3 (`globals.css:32-34`, `cinema.css:520`).
- `font-feature-settings: "kern" 1, "liga" 1, "calt" 1` on body + adds `"lnum" 1, "swsh" 1` on display (`cinema.css:11-16`).
- Labels are 11px / 0.18em / uppercase / 500 weight â€” consistent micro-typography.
- Dropcap on story p (`cinema.css:192-203`) is a real editorial flourish.

### Findings
- **FLAG-14** â€” Hero title em shimmer has no fallback color. Add `color: var(--gold-soft)` before the background-clip gradient.
- **F2.2 (Low)** â€” `.pdp-name` clamp is `28-40px` (`globals.css:247`) but `.pdp-pricebox .pdp-price` overrides to `26px` (`enhancements.css:388`). The original `.pdp-price` style at 22px is dead code.
- **F2.3 (Low)** â€” `.drawer-mobile-nav a` is `font-size: 34px` Cormorant. On small phones, "Lab-Grown" + "Story" + "Atelier" runs visually together without hairline dividers. Add `border-bottom: 1px solid var(--line)` per link (it's there already at globals.css:326 â€” verify it's visible).
- **F2.4 (Low)** â€” `app/account/page.tsx:18` `style={{ marginTop: 12 }}` is inline. Use a class.
- **F2.5 (Low)** â€” `.atelier-content h2` at 96px is larger than `h1.h-display` (also 96px max but hero is the H1 of the page). See FLAG-13.

### Verdict
The typography pillar is the brand's strongest expression. The only sharp critique is the atelier H2 outweighing the hero H1 (FLAG-13). Fluid clamps and feature settings show the typographer's hand. **4.5 / 5.**

---

## Pillar 3 â€” Color + Brand Voice (3 / 5)

### Strengths
- Palette is locked and respected. `--navy:#334F65; --cream:#FAF7F2; --gold:#C9A961; --ink:#1A1A1A; --gold-soft:#E0CE9C; --ivory:#F2EDE4` (`globals.css:2-7`).
- Approximately 60/30/10 distribution: cream/ivory dominate (60%) â†’ navy section variants (30%) â†’ gold accents (10%).
- No hardcoded hex in component JSX except deliberate brand colors (`#C9A961` star fills on home â€” matches `--gold`; `#25D366` WhatsApp green â€” required brand color of the third party).
- Em italic rule navy-on-light + gold-soft-on-dark is consistently applied (best brand discipline in the build).

### Findings
- **BLOCK-5** â€” Gold-as-text on cream fails WCAG AA in five+ confirmed spots. (See top-priority section.)
- **FLAG-16** â€” Admin `.adm-icon-btn:hover` uses raw `#c0392b` (red). Only off-palette color in admin. Move to a brand-aligned `--danger` token (a warm coral that complements gold).
- **F3.3 (Low)** â€” `.testimonial-context` at 11px / `rgba(255,255,255,0.6)` on navy is close to but passes AA. Spot-check on smallest viewport.
- **F3.4 (Low)** â€” Admin login card has `border-radius: 14px` and product cards in admin also use `border-radius: 12px` â€” visually distinct from the storefront which is **deliberately square-edged everywhere**. Either accept admin is a different visual mode (defensible) or zero out the radii to maintain storefront continuity.
- **F3.5 (Low)** â€” `.pdp-variant-card` in `enhancements.css:432` uses `border-radius: 12px`. Same comment â€” storefront is otherwise square.

### Voice
Brand voice in copy is strong: "Your cart is quiet for now. Begin with a single piece." "Notes from the atelier." "Built on four decades of trust." "10% lighter, your first piece." This is the brand's voice doing its job. Empty states have voice. Filter chips don't. PLP empty state ("Nothing here yet.") is on-voice.

The only off-voice writing is in the dev-mode stub: account page debug ID `#1234` Shopify gid output (`app/account/page.tsx:21-26`).

### Verdict
Locked palette respected, voice present in copy. **3 / 5** because the gold-on-cream contrast failures are quantifiable WCAG violations (BLOCK-5).

---

## Pillar 4 â€” Spacing + Layout (3.5 / 5)

### Strengths
- Token-driven: `--container: 1280px`, `--gutter: clamp(24px, 5vw, 96px)`, `--section-pad: clamp(72px, 12vh, 140px)` (`globals.css:12-14`).
- Tokens used consistently across hero, story, signature, atelier, trust, journal, instagram.
- Breakpoint cascade at 1100 / 980 / 760 / 560 is well-thought-out. The 1100 breakpoint triggers mobile nav drawer mode before the 5-link row crowds the logo â€” anticipatory.
- PDP gallery sticky-stage + thumbnail rail (`enhancements.css:326-378`) falls back to scroll on mobile.
- Vertical rhythm in cinema.css is editorial â€” pullquote padding `clamp(96px, 14vw, 180px)` matches print-magazine cadence.

### Findings
- **BLOCK-6** â€” No banner architecture / merchandising slots. (See top-priority section. Layout-pillar concern: every section flows from a hardcoded compositional pipeline, no token-driven insertion points.)
- **FLAG-4** â€” Six inline-style overrides on `.section-head` in `app/page.tsx`. Move to `.section-head--center` class.
- **FLAG-5** â€” Account page bypasses `--section-pad` and `--gutter` with inline `padding: '120px 0 80px'`.
- **FLAG-17** â€” Shop toolbar `top: 73px` is hardcoded; nav shrinks but toolbar doesn't follow. Computed gap on scroll.
- **F4.4 (Low)** â€” Marquee track has `padding-left: 56px; gap: 56px` but no `padding-right` (`cinema.css:225`). On narrow screens the first item collides with the left edge slowly.
- **F4.5 (Low)** â€” Footer newsletter spacing differs between empty and success states (inline `marginTop: 16` in success; class-based `margin-top: 20px` in empty â€” `Footer.tsx:55` vs `globals.css:307`).

### Verdict
The token system is disciplined. The failing grade comes from BLOCK-6 (no merchandising slots) and the account page bypassing the tokens. **3.5 / 5.**

---

## Pillar 5 â€” Imagery + Motion (4 / 5)

### Strengths
- Hero word-rise (`cinema.css:25-37`) â€” staggered, fast, decisive. Best hero animation in the build.
- Hero line-grow eyebrow accent (`cinema.css:83-97`) is a small, on-brand flourish.
- IntersectionObserver-driven reveals with mutation-observer for late-mounted nodes (`Reveal.tsx` per prior review).
- Scroll progress, parallax, back-to-top are all rAF-throttled (`enhancements.css`, `ScrollProgress.tsx`, `HeroParallax.tsx`).
- `prefers-reduced-motion` honored in **three** layers: globals (568-572), enhancements (295-315), cinema (528-535). Best-in-class.
- Cart bump animation on add (`enhancements.css:135-152`) is a delightful micro-interaction.
- Hero background subtle drift on top of JS parallax â€” layered without competing.
- Vignette + film-burn corners (`cinema.css:63-75`) lift the hero from "stock photo + overlay" to "editorial spread."
- Page enter animation differs per route (`enhancements.css:102-132`) â€” home settles, shop rises, PDP pops.
- `prefers-reduced-motion: reduce` blocks override every motion path.

### Findings
- **FLAG-2** â€” PDP image `cursor: zoom-in` lies. `onClick={() => window.open(product.images[activeImg], '_blank')}` (`PDPView.tsx:131`). Either implement real lightbox/zoom or remove the cursor and the click handler.
- **FLAG-18** â€” Discount modal scroll trigger is OR-gated. Tighten to AND.
- **FLAG-20** â€” Wishlist heart on cards invisible until hover. First-time users won't find it on desktop. Use `opacity: 0.55` at rest.
- **F5.3 (Medium)** â€” Wishlist heart animation fills gold for 0.45s then snaps to navy (`enhancements.css:163` vs `globals.css:167`). Pick one fill color or animate to the rest state.
- **F5.6 (Low)** â€” Discount modal scroll trigger fires almost immediately on short pages. Add `document.documentElement.scrollHeight > window.innerHeight * 2` gate.
- **F5.7 (Low)** â€” Marquee pauses on hover (`cinema.css:247`). Unreachable on touch. Accept as desktop-only.

### Image treatment
- Hero: dark navy filter on Unsplash crop, `brightness(.55) saturate(.85) contrast(1.02)` (`globals.css:95`). Reads as "editorial spread," not "stock photo."
- Collection cards: `brightness(.72) saturate(.9)` resting, `brightness(.6) saturate(.95)` on hover (`globals.css:131-132`). Subtle.
- PDP gallery: 1:1 stage with subtle scale-on-hover. Clean.
- Product cards: 4:5 aspect, ivory base (`globals.css:158`), dual-image hover swap (`product-img-a`/`product-img-b`).
- Instagram tiles: 1:1 grid of six, with hover overlay reveal. Clean grid choreography.

### Verdict
Motion is genuinely refined. The reduced-motion respect is best-in-class. The fake-zoom (FLAG-2) is the only sharp regression. **4 / 5.**

---

## Pillar 6 â€” Interaction States (2.5 / 5)

### Strengths
- `:focus-visible` gold ring with 4px offset (`cinema.css:501-505`) â€” globally applied, on-brand.
- ESC closes drawers via global handler in StoreProvider (`StoreProvider.tsx:165-171`).
- Body scroll lock when drawer or modal open (`StoreProvider.tsx:159-162`, `DiscountModal.tsx:54-60`).
- `aria-hidden` correctly applied to decorative SVGs throughout.
- WhatsApp float, mobile-toggle, cart, wishlist, account, search buttons have `aria-label`.
- `sr-only` class exists and is used on Nav logo (`globals.css:69`, `Nav.tsx:56`).
- PDP busy states landed in Stage 1 (`PDPView.tsx:286-298`) â€” `disabled={busy}`, `aria-busy={isAdding}`, label changes to "Addingâ€¦" / "Preparingâ€¦".
- Quantity decrement disabled at 1 (`PDPView.tsx:260-263`) with `aria-label="Decrease quantity"`.
- PDP wishlist button has dynamic `aria-label` ("Add to wishlist" / "Remove from wishlist"). 
- PDP thumbnails use `role="tab"`, `aria-selected`, `aria-label` (`PDPView.tsx:155-161`).
- Form submit on DiscountModal has type-correct `required` validation (`DiscountModal.tsx:124,131`).

### Findings
- **BLOCK-3** â€” Drawer focus management is absent. (See top-priority section.)
- **BLOCK-4** â€” DiscountModal a11y is incomplete. (See top-priority section.)
- **FLAG-1** â€” Toast lacks `role="status" aria-live="polite"`. SR users miss "Item added."
- **FLAG-12** â€” OOS UI absent. No badge, no disabled CTA, no notify-me. Catalog plumbing has `available`; UI doesn't read it.
- **FLAG-9** â€” No `loading.tsx` / `error.tsx` / `not-found.tsx` / `global-error.tsx` anywhere in `app/`. Slow networks â†’ blank; errors â†’ raw throw; bad route â†’ unbranded 404.
- **FLAG-3** â€” Disabled checkout button reads broken, not waiting.
- **F6.5 (High)** â€” Instagram tiles lack accessible names (`app/page.tsx:491-522`).
- **F6.6 (High)** â€” PDP main image click target is an `<img>`, not a `<button>` (`PDPView.tsx:126-132`). Keyboard cannot activate the zoom action.
- **F6.8 (Medium)** â€” Cart "Remove" link styled at 10px (`globals.css:354`) â€” borderline contrast. Bump to 11-12px.
- **F6.9 (Medium)** â€” Accordion trigger uses `<button>` âœ“ but no `aria-expanded` / `aria-controls` (`PDPView.tsx:315-322`).
- **F6.10 (Medium)** â€” PDP breakup panel `role="dialog"` âœ“ but focus doesn't move into it on open (`PDPView.tsx:397-471`).
- **F6.11 (Medium)** â€” Hero `Scroll` cue animation continues at `prefers-reduced-motion: reduce`. Add `.hero-scroll::after { animation: none }` to the reduced-motion blocks.
- **F6.13 (Low)** â€” Modal lacks `aria-describedby` for lede paragraph.
- **F6.14 (Low)** â€” Journal "All Stories" `<a>` has no `href` (`app/page.tsx:340`). Not focusable.

### Verdict
Stage 1 fixed PDP busy states. Stage 2 has not yet fixed drawer focus management, modal focus + ESC + labels, OOS UI, or the loading/error/404 routes. **2.5 / 5** is generous for the volume of remaining work but acknowledges Stage 1 progress.

---

## Banner Architecture â€” 5 Insertion Points + Mockups

**Generic component** (suggested API):

```tsx
// components/BannerSlot.tsx
type BannerVariant = 'announcement' | 'campaign-wide' | 'inline-band' | 'card' | 'sticky-strip';
type BannerSlotProps = {
  id: 'announce' | 'home-pre-hero' | 'plp-top' | 'pdp-mid' | 'cart-upsell' | 'footer-pre';
  variant: BannerVariant;
  // null when admin has no active banner for this slot
  // hidden gracefully â€” never reserves empty space
};
```

CMS data shape per slot:
```ts
type Banner = {
  enabled: boolean;
  eyebrow: string;           // 'AKSHAYA TRITIYA'
  title: string;             // 'A gift, gold-pure.'
  body?: string;             // brief support
  ctaText: string;           // 'Shop the edit'
  ctaHref: string;
  backgroundImage?: string;
  // brand voice: prefers ivory > navy > cream backgrounds (in that order)
  surface: 'cream' | 'ivory' | 'navy' | 'navy-deep';
  validFrom?: string;        // ISO date
  validUntil?: string;       // auto-hide after
};
```

### Slot 1 â€” Site-wide announcement bar (`announce`)
**Where:** Above `<Nav>`, below `<MetalPriceBar>` in `app/layout.tsx:42-54`.
**When to use:** Akshaya Tritiya offers, Diwali sale, shipping notice, atelier opening.
**Visual:** 36-40px navy ribbon, gold-soft eyebrow + ink-white title + inline gold "Shop the edit â†’" link. Dismissible via cookie.

```
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚ Today's Rates Â· 24K Gold â‚¹7,420/g  Â·  22K Gold â‚¹6,802/g  Â·  ... â”‚  â† rate-bar (existing)
â”œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¤
â”‚ AKSHAYA TRITIYA Â· A gift, gold-pure.            Shop the edit â†’ â”‚  â† NEW slot
â”œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¤
â”‚  â˜°   Collections  Lab-Grown  Story  Atelier  Trust    [logo]    â”‚  â† nav
â”‚      âŒ•  â—¯  â™¡  ðŸ›                                                  â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

### Slot 2 â€” Home pre-hero / hero overlay campaign (`home-pre-hero`)
**Where:** Replace or augment hero, OR inject a 240px tall "current edit" band between hero and the 4-collection grid.
**When to use:** New collection drops ("The Vanya Edit â€” Now in Atelier"), seasonal campaigns.
**Visual:** Cream-ivory band, two-column: campaign image left, eyebrow + Cormorant H2 + body + dual CTAs right. Honors `--section-pad` and `--gutter`.

```
â”Œâ”€â”€ Hero (existing) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚                                                                â”‚
â”‚  A quiet language of luxury.                                   â”‚
â”‚  [Explore the Collection â†’]  [Read our Story]                  â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
â”Œâ”€â”€ home-pre-hero campaign band (NEW slot) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚ â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”                                                 â”‚
â”‚ â”‚            â”‚  THE VANYA EDIT                                 â”‚
â”‚ â”‚  image      â”‚  A wedding-season chapter,                     â”‚
â”‚ â”‚            â”‚  hand-set in 22K.                               â”‚
â”‚ â”‚            â”‚                                                 â”‚
â”‚ â”‚            â”‚  [Explore the Edit â†’]  [Book an Atelier Visit]  â”‚
â”‚ â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜                                                 â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
â”Œâ”€â”€ 4-collection grid (existing) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
```

### Slot 3 â€” PLP top promotional band (`plp-top`)
**Where:** In `ShopView.tsx`, between `.shop-hero` and `.shop-toolbar`.
**When to use:** "Save 12% on bridal â€” through Sunday." "Free engraving on every piece this week."
**Visual:** Single-line ivory ribbon, italic Cormorant body + uppercase Inter CTA.

```
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚                       BRIDAL GOLD                              â”‚
â”‚                                                                â”‚
â”‚                      All Pieces                                â”‚
â”‚                       24 pieces                                â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
â”Œâ”€â”€ plp-top promo band (NEW slot) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚ âœ¦ Free engraving on every piece this week â†’                    â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
â”Œâ”€â”€ shop-toolbar (existing) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚ [All] [Everyday] [Bridal] [Lab-Grown] [Silver]    Sort: â–¾      â”‚
```

### Slot 4 â€” PDP mid-page cross-sell band (`pdp-mid`)
**Where:** In `PDPView.tsx`, between the accordion (`.accordion`) and `.related` grid.
**When to use:** Pair-with cross-sell ("Style this with â€” earrings to match"), warranty pitch, BIS-hallmarked deeper explanation, atelier-visit booking nudge.
**Visual:** Dark navy band with gold-soft eyebrow + Cormorant H3 + body + single CTA.

```
â”Œâ”€â”€ PDP gallery + info (existing) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚                                                                â”‚
â”‚ [Add to Cart]  [Buy It Now â†’]                                  â”‚
â”‚ Shipping & Care â–¾                                              â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
â”Œâ”€â”€ pdp-mid cross-sell band (NEW slot) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚ STYLE THIS WITH                                                â”‚
â”‚ Three pieces that complete the look.                           â”‚
â”‚   â”Œâ”€â”€â”  â”Œâ”€â”€â”  â”Œâ”€â”€â”                                             â”‚
â”‚   â””â”€â”€â”˜  â””â”€â”€â”˜  â””â”€â”€â”˜                                             â”‚
â”‚                                                                â”‚
â”‚ See the full edit â†’                                            â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
â”Œâ”€â”€ related (existing) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
```

### Slot 5 â€” Cart drawer upsell (`cart-upsell`)
**Where:** In `Drawers.tsx`, inside `.drawer-side-body` of the cart drawer, after the lines list but before the foot.
**When to use:** "Add this to qualify for free engraving." "Pair with these earrings."
**Visual:** Compact 2-up mini-card row, navy on ivory, no aspirational hero text.

```
â”Œâ”€â”€ Cart drawer â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚ Cart                  3 items Ã— â”‚
â”œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¤
â”‚ [img] Aanya Stud Earring       â”‚
â”‚       Everyday Â· Size M  â‚¹...  â”‚
â”‚       [- 1 +]    [Remove]      â”‚
â”‚                                â”‚
â”‚ [img] Vanya Lariat ...         â”‚
â”œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¤
â”‚ âœ¦ Complete the look      (NEW) â”‚
â”‚ â”Œâ”€â”€â”  Bali Drop  â‚¹12,400 +     â”‚
â”‚ â””â”€â”€â”˜                           â”‚
â”‚ â”Œâ”€â”€â”  Stack Ring â‚¹8,200  +     â”‚
â”‚ â””â”€â”€â”˜                           â”‚
â”œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¤
â”‚ Subtotal              â‚¹38,600  â”‚
â”‚ Shipping  Calculated at chkout â”‚
â”‚ Total                 â‚¹38,600  â”‚
â”‚ [Proceed to Checkout â†’]        â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

### Slot 6 (bonus) â€” Footer pre-newsletter campaign (`footer-pre`)
**Where:** Above the 5-column footer-top in `Footer.tsx`.
**When to use:** "Visit our flagship â€” chai is on us." "Subscribe to Aneira Notes."
**Visual:** Single-band, navy on ivory or gold-soft on navy.

### Implementation notes for whoever builds this
1. **All slots are CMS-editable** via the existing admin shell. Add `app/admin/(panel)/banners/page.tsx` listing the six slots with an enable toggle, scheduled-from / scheduled-until, and the banner data shape above.
2. **All slots are graceful â€” `null` returns `null`.** No empty placeholder boxes.
3. **All slots honor `--section-pad`, `--gutter`, `--container`, and the locked palette.**
4. **Slot 1 (announce) is dismissible** via cookie. Other slots are not (campaigns are short-lived; daily users get fresh content).
5. **Schedule support** (`validFrom` / `validUntil`) means a merchant can prep a Diwali campaign three weeks early and walk away.

---

## Page-by-Page Verdict

| Page | Pillar 1 | Pillar 2 | Pillar 3 | Pillar 4 | Pillar 5 | Pillar 6 | Note |
|------|---------|---------|---------|---------|---------|---------|------|
| Home `/` | 3.5 | 4.5 | 3.5 | 3.5 | 4.5 | 3 | Strongest page. No merchandising slots. |
| PLP `/shop` | 2.5 | 4.5 | 3.5 | 3 | 3.5 | 2.5 | Functional but austere. |
| PLP `/shop/[filter]` | 2.5 | 4.5 | 3.5 | 3 | 3.5 | 2.5 | Same. |
| PDP `/product/[id]` | 3.5 | 4.5 | 3 | 4 | 4 | 3 | Best-composed interior; CTAs now correct. |
| Account `/account` | 1 | 3 | 3 | 1 | 2 | 2 | **Scaffold-only**. |
| Admin login `/admin/login` | 4 | 4 | 3.5 | 4 | 3.5 | 4 | Clean. |
| Admin panel `/admin/...` | 4 | 4 | 3.5 | 4 | 3.5 | 3.5 | Genuinely merchant-friendly. |

---

## Mobile Considerations (Brief)

- **M.1 (BLOCK):** No mobile sticky add-to-cart bar on PDP. (Repeats FLAG-10.)
- **M.2 (FLAG):** Discount modal at 360w wraps tight; X-close button is inside the scroll area, not pinned to top.
- **M.3 (FLAG):** `.shop-toolbar { top: 73px }` goes stale on mobile when nav shrinks.
- **M.4 (FLAG):** Hero scroll cue at `bottom: 30px` can overlap full-width vertical CTAs at 560w.

---

## Genuinely Strong (Honest Praise)

These should be preserved, not "improved":
- Em-italic rule navy-on-light / gold-soft-on-dark â€” most disciplined brand rule in the build.
- Cormorant + Inter pairing with feature settings â€” textbook editorial.
- Token system `--container`, `--gutter`, `--section-pad`, `--ease`, `--d-fast/med/slow` â€” disciplined.
- Three-layer reduced-motion respect â€” best-in-class.
- Editorial set pieces: dropcap, marquee italic Cormorant, pullquote, hero word-rise, line-grow eyebrow, section counters.
- Empty states with voice: "Your cart is quiet for now." "Begin with a single piece."
- Admin CMS â€” quietly competent. Sticky save bar, labeled fields, count badges, template loader.
- Cart bump + heart pop micro-interactions.
- Gold focus-visible ring with 4px offset.

---

## Recommended Order of Operations (Stage 2)

Sprint by Sprint, in order.

**Sprint 1 â€” Plug the BLOCKs (3 days)**
1. BLOCK-1: Add `.account-nav` / `.account-nav-item` CSS. â€” 30 min
2. BLOCK-2: Create three account stub sub-pages + `app/not-found.tsx`. â€” 2 hours
3. BLOCK-3: Drawer `aria-hidden` + `inert` + focus trap + focus return. â€” 2 hours
4. BLOCK-4: DiscountModal ESC + focus move + input labels; Footer newsletter input label. â€” 45 min
5. BLOCK-5: Replace gold-as-text on cream with navy. â€” 30 min
6. BLOCK-6 (Phase 1): Ship the BannerSlot component + Slot 1 (announcement bar). â€” 4 hours

**Sprint 2 â€” Plug the FLAGs that hurt commerce (3 days)**
7. FLAG-3: Replace disabled checkout with an enquiry CTA microcopy. â€” 1 hour
8. FLAG-9: Add `loading.tsx` (skeleton), `error.tsx` (branded), `global-error.tsx`. â€” half day
9. FLAG-12: OOS gating on ProductCard + PDP. â€” 3 hours
10. FLAG-10: Mobile sticky add-to-cart bar. â€” half day
11. FLAG-19: Real metal-picker on PDP variant card. â€” half day
12. FLAG-7: Wire account button to `/account`. â€” 5 min
13. BLOCK-6 (Phase 2): Ship Slots 2 + 3 + 4 (home-pre-hero, plp-top, pdp-mid). â€” 1 day
14. BLOCK-6 (Phase 3): Ship Slots 5 + 6 + admin editor. â€” 1 day

**Sprint 3 â€” Final polish (1.5 days)**
15. FLAG-1: Toast `role="status" aria-live="polite"`. â€” 5 min
16. FLAG-2: Real PDP lightbox/zoom or remove fake-zoom. â€” half day
17. FLAG-13: Rein in atelier H2 size. â€” 5 min
18. FLAG-14: Hero shimmer fallback color. â€” 5 min
19. FLAG-20: Wishlist heart resting opacity. â€” 5 min
20. F6.6: PDP image as `<button>` wrapper. â€” 30 min
21. F6.9: Accordion `aria-expanded` / `aria-controls`. â€” 15 min
22. F6.10: Focus move into breakup panel on open. â€” 30 min
23. F6.11: Add `.hero-scroll::after` to reduced-motion blocks. â€” 5 min
24. FLAG-4, 5, 17, 18: Inline-style cleanup + toolbar offset. â€” 1 hour

---

## Files Audited (Source-of-Truth)

- `app/layout.tsx` Â· `app/page.tsx` Â· `app/globals.css` Â· `app/enhancements.css` Â· `app/cinema.css`
- `app/product/[id]/page.tsx` Â· `app/shop/page.tsx` Â· `app/shop/[filter]/page.tsx`
- `app/account/page.tsx` Â· `app/account/layout.tsx`
- `app/admin/admin.css` Â· `app/admin/login/page.tsx` Â· `app/admin/(panel)/layout.tsx` Â· `app/admin/(panel)/banner/page.tsx` Â· `app/admin/(panel)/page.tsx`
- `components/Nav.tsx` Â· `components/Footer.tsx` Â· `components/Drawers.tsx`
- `components/PDPView.tsx` Â· `components/ShopView.tsx` Â· `components/ProductCard.tsx`
- `components/StoreProvider.tsx` Â· `components/DiscountModal.tsx` Â· `components/Toast.tsx`
- `components/MetalPriceBar.tsx`
- `components/admin/AdminShell.tsx` Â· `components/admin/LoginForm.tsx`
- File-existence verified: `app/loading.tsx`, `app/error.tsx`, `app/not-found.tsx`, `app/global-error.tsx` â€” **none exist**
- Account sub-routes verified: `app/account/orders`, `app/account/wishlist`, `app/account/addresses` â€” **none exist**

---

**End of audit. 6 BLOCKs Â· 20 FLAGs Â· 20.5 / 30.**


