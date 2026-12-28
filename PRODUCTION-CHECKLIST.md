# Production Release Checklist — PT Alianz Teknologi Mandiri

## Completed Before Handover

- [x] Official company name (`PT Alianz Teknologi Mandiri`), address (`Epiwalk Office Suite Unit 507A...`), and WhatsApp (`+62 812-9583-6906`) verified across all pages.
- [x] Zero unconfirmed company email addresses or `mailto:` placeholders.
- [x] Four new 2D workflow illustrations (`assess-2d.png`, `architect-2d.png`, `build-deploy-2d.png`, `support-247-2d.png`) integrated and verified.
- [x] Clean URL build output (`/`, `/services`, `/about`, `/contact`, `/privacy-policy`) + legacy `.html` redirect stubs.
- [x] Custom animated bilingual 404 page (`404.html`, `noindex, nofollow`).
- [x] Bilingual Privacy Policy (`/privacy-policy`) linked from footer and contact form.
- [x] Functional 3-step WhatsApp Click-to-Chat contact form (EN/ID message generation, optional email & phone, copy-message fallback, duplicate-submit guard).
- [x] Sample testimonials clearly labeled (`Sample testimonial` / `Contoh testimoni`) and excluded from structured data.
- [x] Production `sitemap.xml`, `robots.txt`, canonical tags, Organization JSON-LD, Open Graph (`1200×630` `og-alianz.png`), Twitter Card, `favicon.ico`, and `apple-touch-icon.png`.
- [x] Preview deployments (`GitHub Pages` and `Vercel`) configured with `noindex` so production `alianzteknologi.com` is the sole indexable origin.

## Owner / IT Team Confirmation Items Before Official Launch

- [ ] Review Privacy Policy wording (especially retention practices & privacy request channel) with company management/legal.
- [ ] Replace the 8 sample testimonials in `index.html` and `scripts/i18n.js` once verified client quotes are approved.
- [ ] If an official corporate email becomes available later, add it consistently across Contact, Footer, Privacy Policy, and Organization JSON-LD.
- [ ] Deploy `dist/` to `https://alianzteknologi.com/`, activate SSL, and submit `https://alianzteknologi.com/sitemap.xml` in Google Search Console.
