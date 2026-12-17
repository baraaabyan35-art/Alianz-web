# Alianz-web

Static multi-page company website for **PT. Alianz Teknologi Mandiri**, built with semantic HTML5, modular CSS custom properties, vanilla ES modules, and zero external runtime or build dependencies.

## Pages

- `index.html` — Home
- `services.html` — Services
- `about.html` — About
- `contact.html` — Contact

## Project Structure

- `index.html`, `services.html`, `about.html`, `contact.html` — Multi-page static entry points
- `styles/` — Design tokens (`tokens.css`), base typography/layout (`base.css`), components (`components.css`), and motion (`motion.css`)
- `scripts/` — Mobile navigation (`nav.js`), accessible contact form validation (`contact-form.js`), and production build validator (`build.mjs`)
- `assets/` — Brand logo (`img/alianz-logo.png`) and self-hosted Geist font (`fonts/geist-sans.woff2`)
- `tests/` — Headless browser E2E test suite (`run-e2e.mjs`)

## Build & Verification

Requires Node.js (with Chrome or Edge installed for browser E2E verification).

1. Validate source files and generate the production bundle in `dist/`:

   ```bash
   npm run build
   ```

2. Run the end-to-end test suite (after building `dist/`):

   ```bash
   node tests/run-e2e.mjs
   ```
