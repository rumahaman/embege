# MBG 0.2 — SEO release checklist (2026-12-07)

Scope: preparation only. No merge, production deployment, SEO activation, indexing request, Google account settings change, paid upgrade or attendee data access.

## Verified candidate foundation
- Canonical https://www.manggungbergizigratis.id matches existing Vercel 308 and the MBG GA4 hostname. Production origin set to www. Keep apex redirect; no Search Console change-of-address migration.
- Production/main/exact canonical host/explicit MBG_PRODUCTION_SEO_ENABLED gate. Preview robots disallow all, empty sitemap and metadata noindex. Private admin/check-in/API/privacy routes have noindex headers and/or metadata. Robots is not authentication.
- Shared public schedule: lib/mbg02-seo.mjs feeds city pages, homepage fallback and closed public API fallback. Operational Event Master remains authoritative when enabled; reconcile changes before publishing. No database writes.
- City titles include confirmed venue, distinct descriptions, social previews, breadcrumb schema. Organization and WebSite markup on homepage. Archive /arsip/periode-01 retains original itinerary and Malang photo.
- MusicEvent builder exists, but approvedEventDetails deliberately empty: do not add guessed venue addresses or times. Public addresses are references and Maps search links, not verified venue pins. Confirm dates/times, exact address, venue, status, photos/rights and registration link with organizer.
- Six intended public sitemap entries: homepage; confirmed Surabaya, Tasikmalaya, Sukabumi, Bogor; archive. Demak and Madiun tentative, not indexable and not listed. No query, fragment, admin, staff or API URLs.
- GA4 Property 556121456 / G-GTXD2C2Y22 is the historical property, not currently instrumented on MBG 0.2. Analytics and consent work is separate and still pending. Do not send personal data to GA4.

## Before cutover
1. Reconcile public schedule vs Event Master (city, date, venue, address, official maps, exact local start time and public status); if a city becomes tentative/cancelled, update content/index eligibility and sitemap as appropriate. Do not open registration merely for SEO.
2. Verify content, mobile/desktop browser layout, city links, archive and social previews. Run Node unit tests and build, and HTTP smoke against approved preview when accessible; protected preview must remain protected. Do not create public share bypass just for testing.
3. Record prior production deployment, git SHA, current DNS/domain mapping and rollback owner. Keep main and all production flags untouched until approved.
4. Confirm GA4 consent, event taxonomy, DebugView and exclusion of private routes/test traffic before public tracking activation.
5. Owner approval required before merge, production promotion or SEO flag changes.

## After approved launch only
1. Verify live www host HTTP 200; apex 308 to www; alias/preview non-indexable. Verify registration and Turnstile use same canonical host without relaxing origin checks.
2. With SEO explicitly enabled on canonical production, run:
   node scripts/mbg02-seo-smoke.mjs https://www.manggungbergizigratis.id live
   This is a read-only GET preflight; checks robots, exact sitemap set, public title/robots/canonical/OG, private noindex, OG PNG dimensions, unknown-city HTTP 404. It is not a browser, accessibility, schema validation or security test. Protected preview may return 401; do not weaken protection.
3. Open https://search.google.com/search-console?resource_id=sc-domain%3Amanggungbergizigratis.id ; check ownership, Page Indexing, Manual Actions, Security Issues. Submit https://www.manggungbergizigratis.id/sitemap.xml after smoke passes. Keep existing domain property.
4. URL Inspection: homepage and four confirmed city URLs, archive. Test live URL, request indexing if eligible. Do not submit tentative or private routes. Indexing timing and results are controlled by Google, not guaranteed.
5. Rich Results Test for eligible city pages after approved Event details are rendered. Confirm JSON-LD matches visible page. Use PageSpeed Insights/Lighthouse for mobile homepage and city routes; record actual LCP/INP/CLS when field data available, otherwise lab diagnostics clearly labeled. Test social previews and OG image response.
6. GA4 Admin > Product Links > Search Console Links: verify native link to correct domain and web stream. DebugView validate permitted public events and no private form fields or test traffic. Confirm consent decline leaves reservation functional.
7. Monitor GSC impressions/clicks/CTR/indexing, GA4 organic sessions and campaign traffic, and external LSTARI clicks distinctly from confirmed registrations. Record first-week baseline and compare with MBG 0.1 only using comparable periods. No fabricated figures.

Rollback: if SEO release is incorrect, restore approved previous site or fix candidate promptly. Do not purge participant data, remove original GSC property or change DNS without owner approval. Update sitemap and request recrawl after correction, not before.

Sources: Google Search Central https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls ; https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap ; https://developers.google.com/search/docs/appearance/structured-data/event .
