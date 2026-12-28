# Security Checklist — PT Alianz Teknologi Mandiri

## Verified in Repository & Build

- [x] Static frontend architecture (no backend database, no server-side form storage, no exposed API endpoints).
- [x] Zero hardcoded API keys, tokens, passwords, `.env` files, or private certificates in source code or Git history.
- [x] Zero third-party analytics, advertising pixels, or external font/CDN requests (`fonts.googleapis.com` prohibited in `build.mjs`).
- [x] Safe DOM manipulation only (`textContent`, `createElement`, `createTextNode`, `replaceChildren`, `encodeURIComponent`) — zero `innerHTML` injection vectors.
- [x] External links (`wa.me`, Google Maps) enforce `target="_blank" rel="noopener noreferrer"`.
- [x] Customer form inputs are never written to `localStorage`, cookies, internal URLs, or console logs.
- [x] Meta CSP applied in all HTML pages (`default-src 'self'; script-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`).
- [x] Portable HTTP security header configs provided in `hosting/apache.htaccess`, `hosting/nginx.conf`, and `vercel.json`:
  - `Content-Security-Policy` (including `frame-ancestors 'none'`)
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`

## Actions Required by Hosting Administrator

- [ ] Serve `https://alianzteknologi.com/` exclusively over HTTPS with a valid TLS certificate.
- [ ] Apply `hosting/apache.htaccess` or `hosting/nginx.conf` so HTTP security headers are sent at the server layer.
- [ ] Block web access to dotfiles (`.git`, `.env`, `.htaccess`, backup archives) and disable directory listing (`Options -Indexes`).
- [ ] Enable HSTS (`Strict-Transport-Security`) only after confirming all required subdomains support HTTPS.
- [ ] Keep GitHub repository access restricted to authorized company maintainers and enable 2FA on maintainer accounts.

> Note: No website is 100% immune to all threats. Maintain routine server patching, TLS certificate auto-renewal, and periodic header audits.
