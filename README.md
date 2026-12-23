# eldawleya-site

Source of truth for the company catalog site **eldawleya.com** (شركة الدولية للتجارة والتوريدات، كفر الشيخ).

This tree is what gets deployed. Publish it whole — a partial upload deletes images. It goes to two separate Surge projects that are not aliases of each other, so both must be published:

```bash
node build/rebuild-fallback.mjs      # regenerate the embedded fallback from the database
npx surge ./ eldawleya.com
npx surge ./ eldawleya.surge.sh
```

The embedded fallback (`var DATA = {...}` in `index.html`) is generated from the database at build time and must never be hand-edited. It is what visitors see if Supabase is unreachable, so a stale fallback serves old items and old prices.

Whenever prices or visibility change in the database, re-run `node build/rebuild-fallback.mjs` and publish both projects, so the fallback never drifts.

## What is here

| Path | What it is |
| --- | --- |
| `index.html` | The whole site: markup, styles, the embedded fallback data and the app script (hash routing, search, cart, product modal, AR/EN). |
| `site.js` | Loads categories, products and settings from Supabase at boot; falls back to the built-in data in `index.html`. |
| `lang.js` | Arabic/English switch, RTL/LTR, and the string dictionary lookup. |
| `assets/order.js`, `assets/order.css` | On-site ordering: cart → customer name/phone → order recorded in the admin panel. |
| `assets/i18n/ui.js` | Arabic → English strings for the interface. |
| `assets/i18n/products.js` | Product name/description translations. |
| `assets/i18n/units.js` | Unit word per product code (not displayed since the unit label was removed). |
| `admin.js`, `admin/` | Owner-only panel (`/admin/`): items, prices, visibility, orders, settings. |
| `build/rebuild-fallback.mjs` | Regenerates the embedded fallback from Supabase. Run before every deploy. |
| `assets/products/*.webp` | Product images, named by product code. |
| `assets/items/*.webp` | Generic type icons used when a product has no photo. |
| `assets/brand/` | Logos, hero images, favicon, OG image. |

## Data

Supabase project `ilwtwinykkoygzffpvms`. The public page embeds the publishable (anon) key, so it can read the catalog.

`products` columns used by the site: `code, name, price, icon, image_path, active, available`.
`settings` holds the WhatsApp number, phone numbers, hero image and the cart/order intro lines.

## House rules for this site

- **Prices are on the public site**: price of the smallest unit, the number only, no unit word (owner's rule, Dec 16, 2026).
- **Orders are placed on the site**: cart → name and phone → order recorded in the admin panel (`/admin/` → Orders). WhatsApp and phone are contact only; no order buttons on cards.
- Hidden items (`active = false`) are not shown and are left out of the fallback.
- Keep the design language, RTL layout and the Arabic/English pair in step: every new interface string needs both languages (`window.DWT(ar, en)` in JS, or a `data-en` attribute / `ui.js` entry for static markup).
- The owner edits products from `/admin/`; the panel is `noindex`.
