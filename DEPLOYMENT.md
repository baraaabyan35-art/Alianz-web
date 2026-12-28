# Deployment Guide — PT Alianz Teknologi Mandiri

This guide is prepared for the **PT Alianz Teknologi Mandiri IT team** to deploy the official static website independently to `https://alianzteknologi.com/` on external company-managed hosting (Apache, cPanel, Nginx, or any standard static web server).

## 1. Build the Production Bundle

Run the build on any machine with Node.js 18+ (no external npm dependencies needed):

```bash
git clone https://github.com/baraaabyan35-art/Alianz-web.git
cd Alianz-web
npm run build
```

This generates the clean, self-contained `dist/` directory containing:

```text
dist/
├── index.html
├── services/index.html
├── about/index.html
├── contact/index.html
├── privacy-policy/index.html
├── 404.html
├── sitemap.xml
├── robots.txt
├── favicon.ico
├── styles/
├── scripts/
└── assets/
```

Do **not** upload `.git/`, `hosting/`, `tests/`, `scripts/build.mjs`, or Markdown documentation files to the public web root.

## 2. Upload & Document Root

- Upload **only the contents of `dist/`** into your hosting document root (for example, `public_html/` on cPanel or `/var/www/alianzteknologi.com/dist/` on Nginx).
- Ensure file permissions are standard (`644` for files, `755` for directories).

## 3. Server Configuration

### Option A: Apache / cPanel
1. Copy `hosting/apache.htaccess` into your document root and rename it to `.htaccess`.
2. Confirm `mod_rewrite`, `mod_headers`, and `mod_expires` are enabled.
3. Verify:
   - Clean URLs (`/services`, `/about`, `/contact`, `/privacy-policy`) return HTTP `200`.
   - Legacy `.html` URLs (`/services.html`, `/index.html`) return HTTP `301` redirects to clean URLs.
   - Invalid URLs (`/does-not-exist`, `/a/b/c`) return HTTP `404` and render `/404.html`.

### Option B: Nginx
1. Adapt `hosting/nginx.conf` with your actual `root` path and SSL certificate paths.
2. Validate and reload:
   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   ```

## 4. HTTPS & Domain Configuration

- Provision and activate a valid TLS/SSL certificate for `alianzteknologi.com` (and `www.alianzteknologi.com` if used).
- Redirect HTTP (`:80`) permanently (`301`) to `https://alianzteknologi.com/`.
- Do **not** alter existing MX, SPF, DKIM, or unrelated DNS records when updating A/AAAA/CNAME records.
- Enable `Strict-Transport-Security` (HSTS) **only after** verifying HTTPS works across the primary domain and all required subdomains.

## 5. Google Search Console & Sitemap

After `https://alianzteknologi.com/` is live:

1. Verify domain ownership in [Google Search Console](https://search.google.com/search-console) (DNS TXT record recommended).
2. Submit the sitemap URL: `https://alianzteknologi.com/sitemap.xml`.
3. Inspect `/` and `/services` via URL Inspection to confirm canonical tags and indexability (`index, follow`).
4. Confirm preview environments (`baraaabyan35-art.github.io/Alianz-web/` and `alianz-website.vercel.app/`) remain `noindex` so no duplicate indexing occurs.

## 6. Post-Deployment Verification

- Test `/`, `/services`, `/about`, `/contact`, `/privacy-policy`, and direct refresh (`F5`) on each route.
- Test `/nonexistent` and `/nested/nonexistent` to confirm HTTP `404` + working buttons back to Home and Services.
- Test EN/ID language toggle across pages.
- Test the 3-step Contact form on desktop and mobile (verify WhatsApp URL opens `+62 812-9583-6906` with encoded message and Copy message fallback works).
- Confirm security headers (`curl -I https://alianzteknologi.com/`).
