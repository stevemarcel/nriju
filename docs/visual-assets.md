# Visual Assets Guide

This guide documents the Nriju visual identity, bundled media and portfolio screenshot conventions. The [README](../README.md) is the application overview and showcase; the [complete screenshot gallery](screenshots/README.md) contains the image links and capture checklist. The implementation in [index.css](../client/src/styles/index.css) is the source of truth for design tokens.

## Brand identity

See [Visual Asset Licensing](../ASSET-LICENSE.md) for the scope of the software license and separately identified visual assets.

| Asset                      | Location relative to `client/public/assets/logos/`                                  | Usage                                          |
| -------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------- |
| Full-colour wordmark       | `nriju-logo-full-colour.png`                                                        | Primary brand presentation                     |
| Light wordmark             | `nriju-logo-light.png`                                                              | Alternate high-contrast treatment              |
| Dark and inverse wordmarks | `nriju-logo-dark.png`, `nriju-logo-inverse.png`                                     | Alternate backgrounds                          |
| Logomark                   | `nriju-logomark-colour.png`                                                         | Compact brand presentation                     |
| Logomark variants          | `nriju-logomark-dark.png`, `nriju-logomark-light.png`, `nriju-logomark-inverse.png` | Alternate backgrounds                          |
| Transactional wordmark     | `nriju-transactional-logo.png`                                                      | Branded email and financial document rendering |

Preserve the logo aspect ratio, transparent backgrounds and sufficient contrast. Do not recolour, stretch or crop the mark. Choose the appropriate supplied variant. Alternate variants may be retained even when not currently referenced by source code.

## Colour and typography

| Design token              | Value     | Intended use                                 |
| ------------------------- | --------- | -------------------------------------------- |
| Primary                   | `#9A2B21` | Pepper Red, actions and active states        |
| Secondary                 | `#FCBB31` | Plantain Yellow, highlights                  |
| Soft background / surface | `#FFFAF3` | Warm Cream, account and operational surfaces |
| Text                      | `#270A0A` | Deep Burgundy, primary text                  |
| Secondary text            | `#7A7070` | Supporting text                              |
| Muted text                | `#B7AEB1` | Subtle supporting elements                   |
| Background                | `#FFFFFF` | Main background                              |
| Border                    | `#E5E7EB` | Standard separators and control boundaries   |
| Success                   | `#15803D` | Positive semantic states                     |
| Destructive               | `#B91C1C` | Destructive actions                          |

Bricolage Grotesque is the heading typeface; Manrope is the body and interface typeface. Both are bundled using Fontsource variable packages. Lucide React supplies the primary interface iconography. Use the established semantic button and interaction classes rather than copying hardcoded hover colours. Preserve focus, disabled and reduced-motion states.

## Photography and static media

Static page assets are bundled beneath `client/public/assets/`. Vite copies public files into its build output and the application references them using root-relative `/assets/` paths. Use warm, natural Nigerian food photography, readable text-overlay space and a crop suited to the actual page layout. Avoid baked-in text, watermarks or unrelated logos.

### Existing asset dimensions

These are measured pixel dimensions of the supplied assets, not mandatory sizes for every future image.

| Location relative to `client/public/assets/`                       | Dimensions          | Format |
| ------------------------------------------------------------------ | ------------------- | ------ |
| `hero/hero-home-01.webp`, `hero-home-02.webp`, `hero-home-03.webp` | 2172 × 724          | WebP   |
| `hero/hero-home.webp`                                              | 1672 × 941          | WebP   |
| `about/about-hero.webp`                                            | 1672 × 941          | WebP   |
| `about/about-story.webp`                                           | 1122 × 1402         | WebP   |
| `about/about-cta.webp`                                             | 1916 × 821          | WebP   |
| `contact/contact-hero.webp`                                        | 1672 × 941          | WebP   |
| `delivery/delivery-hero.webp`                                      | 1671 × 941          | WebP   |
| `faq/faq-hero.webp`                                                | 1672 × 941          | WebP   |
| `returns/returns-hero.webp`                                        | 2172 × 724          | WebP   |
| `placeholder.webp`                                                 | 1800 × 1200         | WebP   |
| Wordmark variants                                                  | 2061 × 643          | PNG    |
| Logomark variants                                                  | 1089 × 1582 or 1583 | PNG    |
| Transactional wordmark                                             | 1024 × 319          | PNG    |

### Optimization and maintenance

- Prefer WebP for photographs and screenshots; use transparent PNG for supplied raster brand assets, and SVG for vector icons where appropriate.
- Preserve detail at actual rendering size and check the desktop/mobile crop before replacing an image. Compress for web delivery without visible damage.
- Use descriptive lowercase, hyphen-separated file names and keep page media in its corresponding asset directory.
- Check source references, stored database URLs, manifests and external consumers before removing an asset. An absent static import alone does not establish that a file is unused.
- Keep editable design originals outside the served application directory. Commit only assets intended for distribution.

## Cloudinary media

Product and category imagery and account avatars use Cloudinary. Keep server credentials in `.env`. Follow existing upload and crop controls, preserve public IDs needed for deletion, and use dedicated test assets for provider verification. Do not delete shared images merely because a local seed mapping is obsolete.

## Favicons and transactional branding

The application icons are in `client/public/`:

- `favicon.ico`, `favicon.svg`, `favicon-16x16.png`, `favicon-32x32.png`
- `apple-touch-icon.png`, `android-chrome-192x192.png`, `android-chrome-512x512.png`
- `site.webmanifest`

Review `client/index.html` and the manifest together when replacing icons. Preserve the transactional logo used by the email and document templates; receipt and refund PDFs embed their bundled branding. Verify actual Chromium PDF output after changing financial document assets, using [Phase 2 validation](commands/phase-2-validation.md).

## Screenshot gallery

The [complete screenshot gallery](screenshots/README.md) and main README contain the prepared image links. Save the 20 captures under the exact paths below; this is a publication plan, not a claim that these screenshots have already been captured. Empty directories are not tracked by Git; the folders become part of the repository when images are added.

```text
docs/screenshots/
  storefront/
    home.webp
    shop.webp
    product-detail.webp
    cart.webp
    checkout.webp
  account/
    dashboard.webp
    orders.webp
  admin/
    dashboard.webp
    products.webp
    inventory.webp
    orders.webp
  operations/
    courier.webp
    pickup.webp
  mobile/
    home.webp
    shop.webp
    account.webp
  documents/
    receipt.webp
    refund-confirmation.webp
  emails/
    email-verification.webp
    order-confirmation.webp
```

### Capture standards

| Capture type        | Suggested specification                                               |
| ------------------- | --------------------------------------------------------------------- |
| Desktop application | 1600 × 900 viewport, consistent browser zoom                          |
| Tablet              | 768 × 1024 viewport or representative tablet size                     |
| Mobile              | 390 × 844 viewport or representative mobile size                      |
| Financial documents | Entire document, no clipping, clearly readable amounts and labels     |
| Emails              | Clean message rendering with synthetic recipients and no inbox chrome |

Use current UI, representative synthetic inventory and realistic populated states. Wait for the application and fonts to settle; avoid loading skeletons and accidental modals. Full-page captures are useful when the content matters, but use a consistent above-the-fold crop for the main README. Export WebP at a visually acceptable quality and inspect each image before publishing.

Reuse the [isolated browser acceptance infrastructure](commands/browser-acceptance.md) to capture application views where practical. Keep raw run artifacts in the ignored `artifacts/browser-acceptance/` directory and copy only reviewed, public-safe screenshots into this gallery. A capture session is not a replacement for acceptance testing.

### Privacy and publication

Use fictional names, non-deliverable example addresses and synthetic orders. Do not publish credentials, authenticator QR codes or secrets, OTPs, recovery links, session tokens, real customer identities, private database or provider identifiers, or screenshots of provider dashboards containing private data. Mask any accidental sensitive detail before publication. Test-mode financial documents must retain their test labels.

The main README features representative views, with additional images in a collapsible section; the [complete gallery](screenshots/README.md) includes all 20 planned captures. All image links have been prepared in advance. Before publication, verify every target exists and opens correctly on GitHub. Retire the earlier `home.png` and `admin.png` only after reviewing their replacements and confirming that no documentation requires them.
