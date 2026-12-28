# PT Alianz Teknologi Mandiri — Company Profile Website

Official static corporate website for **PT Alianz Teknologi Mandiri** (`Alianz Teknologi`), built with zero runtime framework dependencies, bilingual support (English & Indonesian), clean directory-based URLs, WhatsApp Click-to-Chat inquiry integration, custom animated 404 page, and portable static hosting architecture.

## Official Brand Configuration

- **Company:** PT Alianz Teknologi Mandiri (independent Indonesian IT firm, not affiliated with Allianz insurance)
- **Official Production Domain:** `https://alianzteknologi.com/`
- **Official WhatsApp:** `+62 812-9583-6906` (`https://wa.me/6281295836906`)
- **Office Address:** Epiwalk Office Suite Unit 507A, Komplek Rasuna Epicentrum, Jl HR Rasuna Said Setiabudi - Kuningan, Jakarta Selatan 12940
- **Preview Deployments:**
  - GitHub Pages: `https://baraaabyan35-art.github.io/Alianz-web/`
  - Vercel: `https://alianz-website.vercel.app/`

## Project Structure

```text
.
├── index.html                  # Homepage source
├── services.html               # Services page source
├── about.html                  # About page source
├── contact.html                # Contact & 3-step WhatsApp inquiry form
├── privacy-policy.html         # Bilingual Privacy Policy
├── 404.html                    # Custom animated 404 page
├── sitemap.xml                 # Production sitemap for alianzteknologi.com
├── robots.txt                  # Production crawler rules
├── favicon.ico                 # Multi-browser favicon
├── styles/                     # Design tokens, base, components, motion CSS
├── scripts/                    # Vanilla ES modules (i18n, nav, ui, contact-form, build)
├── assets/                     # Self-hosted WOFF2 fonts, brand logos, OG image, illustrations
├── hosting/                    # Portable server configs (Apache .htaccess, Nginx)
├── vercel.json                 # Vercel preview/staging config
├── .github/workflows/          # GitHub Pages preview workflow
├── DEPLOYMENT.md               # External hosting & domain handover guide
├── SECURITY-CHECKLIST.md       # Defensive security & header review
├── PRODUCTION-CHECKLIST.md     # Pre-launch & post-launch verification checklist
└── ROLLBACK.md                 # Backup & rapid rollback procedure
```

## Local Build & Preview

Requires Node.js 18+ (zero `npm install` packages required):

```bash
# Build production static bundle into dist/
npm run build

# Serve dist/ locally (any static HTTP server works)
npx --yes serve dist -l 4173
```

### Environment Flags for Preview Builds

- `BASE_PATH=/Alianz-web` — prefixes root-absolute paths inside `dist/404.html` for subpath hosting (such as GitHub Pages).
- `PREVIEW_NOINDEX=1` — switches `<meta name="robots">` and `dist/robots.txt` to `noindex, nofollow` so preview hosts do not compete with `https://alianzteknologi.com/`. Never set this flag for official production builds.

## Clean URL Routes (`dist/`)

- `/` → `dist/index.html`
- `/services` → `dist/services/index.html`
- `/about` → `dist/about/index.html`
- `/contact` → `dist/contact/index.html`
- `/privacy-policy` → `dist/privacy-policy/index.html`
- Custom 404 → `dist/404.html`
- Legacy `.html` stubs (`services.html`, `about.html`, `contact.html`, `privacy-policy.html`) redirect cleanly to their canonical paths.
