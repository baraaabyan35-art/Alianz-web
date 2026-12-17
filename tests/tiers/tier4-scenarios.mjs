import { startStaticServer, withPage, sleep } from '../lib/cdp-runner.mjs';
import {
  ROUTES,
  PLACEHOLDER_RE,
  GENERIC_CTA_RE,
  TEMPLATE_LEFTOVER_RE,
  CONTACT_SUBMIT_SELECTOR,
  assert,
  assertEq,
  assertMatch,
  assertNotMatch,
  parseCssColor,
  compositeColor,
  contrastRatio,
  checkContrast,
  inspectActiveFocusContrast,
  checkNoOverflow,
  checkNoCollisions,
  checkClientSayEmpty,
  scanPageAntiFabrication,
  assertNoFabricatedContent,
  fillContactForm,
  submitContactForm,
  readFormStatusText,
  resolveDistServeDir,
} from '../lib/assertions.mjs';

async function assertFormSuccess(page, label) {
  const status = await readFormStatusText(page);
  const recovery = await page.eval(() => {
    const form = document.querySelector('form[data-contact-form]');
    if (!form) return { missingForm: true };
    const invalidCount = form.querySelectorAll('[aria-invalid="true"]').length;
    const visibleErrors = Array.from(form.querySelectorAll('.field-error')).filter((el) => {
      const st = getComputedStyle(el);
      const txt = (el.textContent || '').trim();
      return !el.hasAttribute('hidden') && st.display !== 'none' && st.visibility !== 'hidden' && txt.length > 0;
    }).length;
    const statusEl =
      form.querySelector('[data-form-status], [role="status"], .form-status') ||
      document.querySelector('[data-form-status], [role="status"], .form-status');
    return {
      missingForm: false,
      invalidCount,
      visibleErrors,
      hasSuccessClass: Boolean(statusEl && statusEl.classList.contains('form-status--success')),
      hasErrorClass: Boolean(statusEl && statusEl.classList.contains('form-status--error')),
    };
  });
  assert(!recovery.missingForm, `${label}: missing contact form after submit`);
  assertEq(recovery.invalidCount, 0, `${label}: aria-invalid="true" persisted after valid submit`);
  assertEq(recovery.visibleErrors, 0, `${label}: visible .field-error persisted after valid submit`);
  assert(
    recovery.hasSuccessClass && !recovery.hasErrorClass,
    `${label}: missing .form-status--success or retained .form-status--error: ${JSON.stringify(recovery)}`,
  );
  assert(
    status.length > 10 && !/please fix/i.test(status),
    `${label}: confirmation missing or retained error status: ${status}`,
  );
}

async function assertDrawerOpenAndVisible(page, linkSelector, label) {
  await sleep(240);
  const state = await page.eval((sel) => {
    const toggle = document.querySelector('[data-nav-toggle]');
    const drawer = document.querySelector('[data-nav-drawer]');
    const link = document.querySelector(sel);
    const dst = drawer ? getComputedStyle(drawer) : null;
    const rect = link ? link.getBoundingClientRect() : null;
    return {
      expanded: toggle ? toggle.getAttribute('aria-expanded') : null,
      hasDrawer: Boolean(drawer),
      hidden: drawer ? drawer.hidden || drawer.hasAttribute('hidden') : true,
      display: dst ? dst.display : 'none',
      visibility: dst ? dst.visibility : 'hidden',
      opacity: dst ? parseFloat(dst.opacity) : 0,
      linkWidth: rect ? rect.width : 0,
      linkHeight: rect ? rect.height : 0,
    };
  }, linkSelector);
  assertEq(state.expanded, 'true', `${label}: [data-nav-toggle] aria-expanded !== 'true'`);
  assert(
    state.hasDrawer &&
      !state.hidden &&
      state.display !== 'none' &&
      state.visibility !== 'hidden' &&
      state.opacity > 0 &&
      state.linkWidth > 0 &&
      state.linkHeight > 0,
    `${label}: mobile drawer not open/visible before click: ${JSON.stringify(state)}`,
  );
}

async function assertReducedMotionVisible(page, label) {
  const vis = await page.eval(() => {
    const heroEnterCount = document.querySelectorAll('.hero [data-enter]').length;
    const targets = Array.from(
      document.querySelectorAll(
        '#main-content section, .hero [data-enter], #main-content h1, #main-content h2, #main-content p',
      ),
    );
    const notOpaque = targets.filter((el) => parseFloat(getComputedStyle(el).opacity) !== 1).length;
    return { heroEnterCount, notOpaque };
  });
  assert(vis.heroEnterCount > 0, `${label}: expected .hero [data-enter] count > 0`);
  assertEq(vis.notOpaque, 0, `${label}: elements did not settle at opacity === 1 under reducedMotion`);
}

function assertFocusContrast(info) {
  const olCol = parseCssColor(info.outlineColor);
  const hasOutline = info.outlineStyle !== 'none' && info.outlineWidth >= 1 && olCol && olCol.a > 0;
  const hasShadow = Boolean(info.boxShadow && info.boxShadow !== 'none');
  assert(hasOutline || hasShadow, `Missing visible focus indicator on ${info.tag}#${info.id}`);
  if (hasOutline) {
    for (const bgCol of info.outsideBgs) {
      const compOl = compositeColor(olCol, bgCol);
      const ratio = contrastRatio(compOl, bgCol);
      assert(
        ratio >= 3.0,
        `Focus outline contrast ${ratio.toFixed(2)} < 3.0 on ${info.tag}#${info.id}`,
      );
    }
  }
}

export function getTier4Tests(ctx) {
  const urlFor = (route) => `${ctx.baseUrl}/${route}`;

  return [
    {
      id: 'T4-E2E-01',
      name: 'T4-E2E-01: Desktop Corporate Prospect Evaluation (1440x900)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          await checkNoOverflow(page, 1440);
          await checkClientSayEmpty(page);

          // Navigate to Services
          await page.clickAndWaitNav('nav[aria-label="Primary"] a[href*="services.html"]');
          assert((await page.getUrl()).endsWith('/services.html'), 'Did not navigate to services.html');
          const svcText = await page.eval(() => document.querySelector('#main-content')?.innerText || '');
          assertMatch(svcText, /micro\s*banking|transaction/i, 'Missing banking service');
          assertMatch(svcText, /cloud|saas|hosting/i, 'Missing cloud service');
          assertMatch(svcText, /24\/7|ticketing|lan/i, 'Missing 24/7 support');

          // Navigate to About
          await page.clickAndWaitNav('nav[aria-label="Primary"] a[href*="about.html"]');
          assert((await page.getUrl()).endsWith('/about.html'), 'Did not navigate to about.html');
          const aboutText = await page.eval(() => document.querySelector('#main-content')?.innerText || '');
          assertMatch(aboutText, /PT\.?\s*Alianz\s+Teknologi\s+Mandiri/i, 'Missing company name');
          assertMatch(aboutText, /\b2015\b/, 'Missing 2015 founding year');

          // Click header CTA to Contact
          await page.clickAndWaitNav('.site-header a[href*="contact.html"]');
          assert((await page.getUrl()).endsWith('/contact.html'), 'Did not navigate to contact.html');
          await fillContactForm(page, {
            name: 'Bambang Sutrisno',
            email: 'bambang@korporat.co.id',
            company: 'PT. Karya Sejahtera',
            message: 'Requesting enterprise IT consulting and cloud migration assessment.',
            checkConsent: true,
          });
          await submitContactForm(page);
          await sleep(80);

          await assertFormSuccess(page, 'T4-E2E-01');
          assertEq(page.logs.consoleErrors.length, 0, 'Console errors during desktop journey');
          assertEq(page.logs.pageErrors.length, 0, 'Page errors during desktop journey');
          assertEq(page.logs.localHttpErrors.length, 0, 'HTTP errors during desktop journey');
        });
      },
    },
    {
      id: 'T4-E2E-02',
      name: 'T4-E2E-02: Mobile Field User Journey with Validation Mistake & Recovery (375x812)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 375, height: 812 });
          await checkNoOverflow(page, 375);
          await checkClientSayEmpty(page);

          await page.click('[data-nav-toggle]');
          await assertDrawerOpenAndVisible(page, '[data-nav-drawer] a[href*="contact.html"]', 'T4-E2E-02');
          await page.clickAndWaitNav('[data-nav-drawer] a[href*="contact.html"]');
          assert((await page.getUrl()).endsWith('/contact.html'), 'Mobile drawer did not navigate to contact.html');
          await checkNoOverflow(page, 375);

          // Mistaken submission with invalid email
          await fillContactForm(page, {
            name: 'Dewi Lestari',
            email: 'dewi-invalid-email',
            message: 'Need 24/7 LAN troubleshooting support.',
            checkConsent: true,
          });
          await submitContactForm(page);
          await sleep(80);
          const errInvalid = await page.eval(
            () => document.querySelector('form[data-contact-form] input[type="email"]')?.getAttribute('aria-invalid'),
          );
          assertEq(errInvalid, 'true', 'Invalid email did not trigger aria-invalid="true"');
          const emailErr = await page.eval(() => {
            const el = document.querySelector('#contact-email-error');
            if (!el) return null;
            const st = getComputedStyle(el);
            return {
              hidden: el.hidden || el.hasAttribute('hidden'),
              display: st.display,
              visibility: st.visibility,
              text: (el.textContent || '').trim(),
            };
          });
          assert(
            emailErr &&
              !emailErr.hidden &&
              emailErr.display !== 'none' &&
              emailErr.visibility !== 'hidden' &&
              emailErr.text.length > 0,
            `#contact-email-error not visible or empty: ${JSON.stringify(emailErr)}`,
          );

          // Recovery
          await fillContactForm(page, {
            name: 'Dewi Lestari',
            email: 'dewi@perusahaan.co.id',
            message: 'Need 24/7 LAN troubleshooting support.',
            checkConsent: true,
          });
          await submitContactForm(page);
          await sleep(80);
          await assertFormSuccess(page, 'T4-E2E-02');
          assertEq(page.logs.pageErrors.length, 0, 'Page errors during mobile journey');
        });
      },
    },
    {
      id: 'T4-E2E-03',
      name: 'T4-E2E-03: Keyboard-Only & Reduced-Motion Accessibility Audit Journey (1440x900)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900, reducedMotion: true });
          await assertReducedMotionVisible(page, 'T4-E2E-03 index.html');
          await page.pressKey('Tab', 'Tab', 9);
          const skipOk = await page.eval(() => document.activeElement?.matches('.skip-link'));
          assert(skipOk, 'First Tab did not focus .skip-link');
          await page.pressKey('Enter', 'Enter', 13);
          await sleep(40);
          const clear = await page.eval(() => {
            const hdr = document.querySelector('.site-header')?.getBoundingClientRect();
            const mainEl = document.querySelector('#main-content');
            if (!hdr || !mainEl) return { hdrBottom: hdr?.bottom || 0, effectiveTop: -999 };
            const mainRect = mainEl.getBoundingClientRect();
            const mainPadTop = parseFloat(getComputedStyle(mainEl).paddingTop || '0') || 0;
            const contentEls = Array.from(mainEl.querySelectorAll('h1, h2, p, a, button, form')).filter((el) => {
              const st = getComputedStyle(el);
              const r = el.getBoundingClientRect();
              if (st.display === 'none' || st.visibility === 'hidden' || r.width <= 0 || r.height <= 0) return false;
              if (st.clip === 'rect(0px, 0px, 0px, 0px)' || st.clipPath === 'inset(50%)') return false;
              if (r.width <= 1 && r.height <= 1 && st.overflow === 'hidden') return false;
              return true;
            });
            const effectiveTop =
              contentEls.length > 0
                ? Math.min(...contentEls.map((el) => el.getBoundingClientRect().top))
                : mainRect.top + mainPadTop;
            return { hdrBottom: hdr.bottom, effectiveTop };
          });
          assert(
            clear.effectiveTop >= clear.hdrBottom - 2,
            `#main-content obscured under fixed header after skip-link (effectiveTop=${clear.effectiveTop}, hdrBottom=${clear.hdrBottom})`,
          );

          // Navigate to Services & Contact via keyboard/nav
          await page.clickAndWaitNav('nav[aria-label="Primary"] a[href*="services.html"]');
          await assertReducedMotionVisible(page, 'T4-E2E-03 services.html');
          const svcContrast = await checkContrast(page);
          assertEq(svcContrast.violations.length, 0, 'services.html contrast violation under reduced motion');
          const closedFaq = await page.eval(() => document.querySelectorAll('details:not([open])').length);
          assertEq(closedFaq, 0, 'Closed FAQ found');
          const visibleFaqItems = await page.eval(() => {
            const faq = document.querySelector('#faq');
            if (!faq) return 0;
            return Array.from(faq.querySelectorAll('.split-card, details')).filter((el) => {
              const st = getComputedStyle(el);
              const r = el.getBoundingClientRect();
              return (
                st.display !== 'none' &&
                st.visibility !== 'hidden' &&
                parseFloat(st.opacity) > 0 &&
                r.height > 0 &&
                (el.innerText || '').trim().length > 10
              );
            }).length;
          });
          assert(visibleFaqItems >= 1, `Expected >= 1 visible FAQ item in #faq, got ${visibleFaqItems}`);

          await page.clickAndWaitNav('nav[aria-label="Primary"] a[href*="contact.html"]');
          await assertReducedMotionVisible(page, 'T4-E2E-03 contact.html');
          const formFocusSamples = [];
          let reachedSubmit = false;
          for (let i = 0; i < 20; i++) {
            await page.pressKey('Tab', 'Tab', 9);
            const info = await inspectActiveFocusContrast(page);
            if (!info) continue;
            if (info.inForm) {
              assertFocusContrast(info);
              formFocusSamples.push(info);
            }
            const onSubmit = await page.eval((sel) => Boolean(document.activeElement?.matches(sel)), CONTACT_SUBMIT_SELECTOR);
            if (onSubmit) {
              reachedSubmit = true;
              break;
            }
          }
          assert(formFocusSamples.length >= 2, `Expected >= 2 keyboard-focused form controls, got ${formFocusSamples.length}`);
          if (!reachedSubmit) {
            const focused1 = await page.eval((sel) => {
              const btn = document.querySelector('form[data-contact-form]')?.querySelector(sel);
              if (!btn) return false;
              btn.focus();
              return true;
            }, CONTACT_SUBMIT_SELECTOR);
            assert(focused1, 'Missing contact form submit button');
          }
          await page.pressKey('Enter', 'Enter', 13);
          await sleep(60);
          const invalidCount = await page.eval(
            () => document.querySelectorAll('form[data-contact-form] [aria-invalid="true"]').length,
          );
          assert(invalidCount >= 2, 'Keyboard empty submit failed to set aria-invalid');

          await fillContactForm(page, {
            name: 'Kartika Sari',
            email: 'kartika@institusi.id',
            message: 'Requesting compliance consultation.',
            checkConsent: true,
          });
          const focused2 = await page.eval((sel) => {
            const btn = document.querySelector('form[data-contact-form]')?.querySelector(sel);
            if (!btn) return false;
            btn.focus();
            return true;
          }, CONTACT_SUBMIT_SELECTOR);
          assert(focused2, 'Missing contact form submit button');
          await page.pressKey('Enter', 'Enter', 13);
          await sleep(80);
          await assertFormSuccess(page, 'T4-E2E-03');
        });
      },
    },
    {
      id: 'T4-E2E-04',
      name: 'T4-E2E-04: Tablet Portrait Executive Review across all 4 pages (768x1024)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 768, height: 1024 });
            await checkNoOverflow(page, 768);
            const overlaps = await checkNoCollisions(page);
            assertEq(overlaps.length, 0, `${route}@768px overlaps: ${JSON.stringify(overlaps)}`);
            const c = await checkContrast(page);
            assertEq(c.violations.length, 0, `${route}@768px contrast violations`);
            const m = await page.getNavigationMetrics();
            assert(m.domContentLoadedMs < 2000, `${route}@768px DCL ${m.domContentLoadedMs}ms >= 2000ms`);
          }
        });
      },
    },
    {
      id: 'T4-E2E-05',
      name: 'T4-E2E-05: Strict Compliance, Link Integrity & Anti-Fabrication Audit Across Full Site',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const scan = await scanPageAntiFabrication(page);
            assertNoFabricatedContent(scan, route);
            assertNotMatch(scan.bodyText, TEMPLATE_LEFTOVER_RE, `${route}: template leftover`);
            assertEq(page.logs.localHttpErrors.length, 0, `${route}: broken local assets`);
            const audit = await page.eval(() => ({
              mainText: document.querySelector('#main-content')?.innerText || '',
              links: Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href') || ''),
              ctas: Array.from(document.querySelectorAll('a, button')).map((el) => (el.innerText || el.textContent || '').trim()),
              images: Array.from(document.querySelectorAll('img')).map((img) => ({
                src: img.getAttribute('src') || '',
                complete: img.complete,
                naturalWidth: img.naturalWidth,
              })),
            }));
            assertNotMatch(audit.mainText, PLACEHOLDER_RE, `${route}: placeholder text in #main-content`);
            for (const cta of audit.ctas) {
              if (cta) assertNotMatch(cta, GENERIC_CTA_RE, `${route}: generic CTA (${cta})`);
            }
            assert(audit.images.length > 0, `${route}: expected >= 1 <img> element`);
            for (const img of audit.images) {
              assert(img.complete && img.naturalWidth > 0, `${route}: broken image ${JSON.stringify(img)}`);
            }
            for (const href of audit.links) {
              assert(href !== '#' && href !== '', `${route}: dead link href=${JSON.stringify(href)}`);
              if (/^https?:\/\//i.test(href) || /^mailto:|^tel:/i.test(href)) continue;
              const [targetPage, frag] = href.split('#');
              const resolvedPage = targetPage || route;
              const res = await fetch(`${ctx.baseUrl}/${resolvedPage.replace(/^\/+/, '')}`);
              assertEq(res.status, 200, `${route}: link ${href} returned ${res.status}`);
              if (frag) {
                const html = await res.text();
                assert(
                  new RegExp(`id=["']${frag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`).test(html),
                  `${route}: fragment #${frag} missing on ${resolvedPage}`,
                );
              }
            }
            if (route === 'index.html') await checkClientSayEmpty(page);
          }
        });
      },
    },
    {
      id: 'T4-E2E-06',
      name: 'T4-E2E-06: Low-End / JS-Resilient Performance Journey (375x812)',
      async run() {
        // Phase A: Cold-load performance budget
        await withPage(ctx.browser, async (page) => {
          for (const route of ['index.html', 'services.html']) {
            await page.goto(urlFor(route), { width: 375, height: 812, disableCache: true });
            const m = await page.getNavigationMetrics();
            const bd = page.getTransferBreakdown();
            assert(m.domContentLoadedMs < 2000, `${route} DCL ${m.domContentLoadedMs}ms >= 2000ms`);
            assert(m.cls <= 0.1, `${route} CLS ${m.cls} > 0.1`);
            assert(bd.totalKiB < 1500, `${route} transfer ${bd.totalKiB} >= 1500 KiB`);
            assertEq(page.logs.pageErrors.length, 0, `${route} runtime errors`);
          }
        });
        // Phase B: JS-Disabled resilience
        await withPage(ctx.browser, async (page) => {
          await page.setScriptExecutionDisabled(true);
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 375, height: 812, settleMs: 60 });
            const vis = await page.eval(() => {
              const heroEnterCount = document.querySelectorAll('.hero [data-enter]').length;
              const hidden = Array.from(
                document.querySelectorAll(
                  '#main-content section, .hero [data-enter], #main-content h1, #main-content h2, #main-content p',
                ),
              ).filter((el) => {
                const st = getComputedStyle(el);
                return parseFloat(st.opacity) < 1 || st.display === 'none' || st.visibility === 'hidden';
              }).length;
              return { heroEnterCount, hidden };
            });
            assert(vis.heroEnterCount > 0, `${route}: expected .hero [data-enter] count > 0`);
            assertEq(vis.hidden, 0, `${route} elements hidden with JS disabled`);
          }
        });
      },
    },
    {
      id: 'T4-E2E-07',
      name: 'T4-E2E-07: Production Build (dist/) Smoke & Multi-Viewport Navigation Journey',
      async run() {
        const serveDir = resolveDistServeDir(ctx.rootDir);
        const srv = await startStaticServer(serveDir);
        try {
          await withPage(ctx.browser, async (page) => {
            await page.goto(`${srv.baseUrl}/index.html`, { width: 1440, height: 900 });
            await checkClientSayEmpty(page);
            const c = await checkContrast(page);
            assertEq(c.violations.length, 0, 'dist/index.html contrast fail');

            await page.setViewport(375, 812);
            await sleep(50);
            await page.click('[data-nav-toggle]');
            await assertDrawerOpenAndVisible(page, '[data-nav-drawer] a[href*="contact.html"]', 'T4-E2E-07');
            await page.clickAndWaitNav('[data-nav-drawer] a[href*="contact.html"]');
            await checkNoOverflow(page, 375);

            await fillContactForm(page, {
              name: 'Yusuf Pratama',
              email: 'yusuf@perbankan.co.id',
              message: 'Evaluating production build inquiry submission.',
              checkConsent: true,
            });
            await submitContactForm(page);
            await sleep(80);
            await assertFormSuccess(page, 'T4-E2E-07 dist/contact.html');
            assertEq(page.logs.localHttpErrors.length, 0, 'dist/ HTTP errors');
            assertEq(page.logs.pageErrors.length, 0, 'dist/ page errors');
          });
        } finally {
          await srv.close();
        }
      },
    },
  ];
}
