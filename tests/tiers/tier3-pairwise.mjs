import { withPage, sleep } from '../lib/cdp-runner.mjs';
import {
  ROUTES,
  CONTACT_SUBMIT_SELECTOR,
  assert,
  assertEq,
  assertMatch,
  checkContrast,
  checkNoOverflow,
  checkNoCollisions,
  checkClientSayEmpty,
  scanPageAntiFabrication,
  assertNoFabricatedContent,
  fillContactForm,
  submitContactForm,
  readFormStatusText,
} from '../lib/assertions.mjs';

export function getTier3Tests(ctx) {
  const urlFor = (route) => `${ctx.baseUrl}/${route}`;

  return [
    {
      id: 'T3-PW-01',
      name: 'T3-PW-01: Logo + Primary Nav + Active aria-current + Header Contrast across full route loop',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const hops = ['services.html', 'about.html', 'contact.html'];
          for (const target of hops) {
            await page.clickAndWaitNav(`nav[aria-label="Primary"] a[href*="${target}"]`);
            const state = await page.eval((t) => {
              const img = document.querySelector('.site-header .brand-link img');
              const active = document.querySelectorAll('nav[aria-label="Primary"] a[aria-current="page"]');
              return {
                url: window.location.href,
                logoOk: Boolean(img && img.complete && img.naturalWidth > 0),
                activeCount: active.length,
                activeHref: active[0]?.getAttribute('href') || '',
              };
            }, target);
            assert(state.url.endsWith(`/${target}`), `Expected ${target}, got ${state.url}`);
            assert(state.logoOk, `${target}: header logo broken`);
            assertEq(state.activeCount, 1, `${target}: active link count`);
            assert(state.activeHref.endsWith(target), `${target}: wrong active link ${state.activeHref}`);
            const hdrContrast = await checkContrast(page, '.site-header');
            assertEq(hdrContrast.violations.length, 0, `${target}: header contrast fail`);
          }
          await page.clickAndWaitNav('.site-header .brand-link');
          const homeUrl = await page.getUrl();
          assert(homeUrl.endsWith('/index.html'), `Brand link did not return to index.html: ${homeUrl}`);
        });
      },
    },
    {
      id: 'T3-PW-02',
      name: 'T3-PW-02: Mobile Drawer + Form Validation coexistence at 375x812',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 375, height: 812 });
          await page.click('[data-nav-toggle]');
          await page.pressKey('Escape', 'Escape', 27);
          await submitContactForm(page);
          await sleep(80);
          await checkNoOverflow(page, 375);
          const invalids = await page.eval(() =>
            document.querySelectorAll('form[data-contact-form] [aria-invalid="true"]').length,
          );
          assert(invalids >= 2, 'Form errors did not render after drawer interaction');

          await page.click('[data-nav-toggle]');
          const openCheck = await page.eval(() => {
            const btn = document.querySelector('[data-nav-toggle]');
            const drawer = document.querySelector('[data-nav-drawer]');
            return {
              expanded: btn.getAttribute('aria-expanded'),
              drawerVisible: !drawer.hasAttribute('hidden') && getComputedStyle(drawer).display !== 'none',
            };
          });
          assertEq(openCheck.expanded, 'true', 'Drawer did not open over form errors');
          assert(openCheck.drawerVisible, 'Drawer invisible over form');
          assertEq(page.logs.pageErrors.length, 0, 'Uncaught JS errors');
        });
      },
    },
    {
      id: 'T3-PW-03',
      name: 'T3-PW-03: Reduced Motion + Mobile Drawer + Subpage Navigation + Contrast',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 375, height: 812, reducedMotion: true });
          await page.click('[data-nav-toggle]');
          await sleep(240);
          const drawerState = await page.eval(() => {
            const drawer = document.querySelector('[data-nav-drawer]');
            const link = drawer?.querySelector('a[href*="services.html"]');
            const rect = link?.getBoundingClientRect();
            const st = drawer ? getComputedStyle(drawer) : null;
            return {
              hasDrawer: Boolean(drawer),
              hidden: drawer ? drawer.hidden : true,
              display: st ? st.display : 'none',
              visibility: st ? st.visibility : 'hidden',
              opacity: st ? parseFloat(st.opacity) : 0,
              linkRectOk: Boolean(rect && rect.width > 0 && rect.height > 0),
            };
          });
          assert(
            drawerState.hasDrawer &&
              !drawerState.hidden &&
              drawerState.display !== 'none' &&
              drawerState.visibility !== 'hidden' &&
              drawerState.opacity > 0 &&
              drawerState.linkRectOk,
            `Mobile nav drawer not open/visible before navigation: ${JSON.stringify(drawerState)}`,
          );
          await page.clickAndWaitNav('[data-nav-drawer] a[href*="services.html"]');
          await page.setViewport(1440, 900);
          await sleep(60);
          const hidden = await page.eval(() =>
            Array.from(
              document.querySelectorAll(
                '#main-content section, .hero [data-enter], #main-content h1, #main-content h2, #main-content p',
              ),
            ).filter((el) => parseFloat(getComputedStyle(el).opacity) < 1).length,
          );
          assertEq(hidden, 0, 'Sections, hero blocks, or text stuck hidden after reduced-motion navigation');
          const c = await checkContrast(page);
          assertEq(c.violations.length, 0, `services.html contrast fail: ${JSON.stringify(c.violations.slice(0, 2))}`);
        });
      },
    },
    {
      id: 'T3-PW-04',
      name: 'T3-PW-04: Services Bento + Engagement + Open FAQ + Contrast at 1440px and 375px',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const [w, h] of [[1440, 900], [375, 812]]) {
            await page.goto(urlFor('services.html'), { width: w, height: h });
            await checkNoOverflow(page, w);
            const c = await checkContrast(page, '#main-content');
            assertEq(c.violations.length, 0, `services.html@${w}px contrast violations`);
            const overlaps = await checkNoCollisions(page);
            assertEq(overlaps.length, 0, `services.html@${w}px overlaps`);
          }
        });
      },
    },
    {
      id: 'T3-PW-05',
      name: 'T3-PW-05: Home Hero/Process + Empty #client-say + Contrast across Desktop & Mobile',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const [w, h] of [[1440, 900], [375, 812]]) {
            await page.goto(urlFor('index.html'), { width: w, height: h });
            await checkClientSayEmpty(page);
            const c = await checkContrast(page);
            assertEq(c.violations.length, 0, `index.html@${w}px contrast violations`);
          }
        });
      },
    },
    {
      id: 'T3-PW-06',
      name: 'T3-PW-06: Grounded Address Consistency (about.html -> contact.html) + Valid Form Submission',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('about.html'), { width: 1440, height: 900 });
          const aboutScan = await scanPageAntiFabrication(page);
          assertNoFabricatedContent(aboutScan, 'about.html');
          assertMatch(aboutScan.bodyText, /Jakarta\s+Selatan/i, 'about.html location');

          await page.clickAndWaitNav('nav[aria-label="Primary"] a[href*="contact.html"]');
          const contactScan = await scanPageAntiFabrication(page);
          assertNoFabricatedContent(contactScan, 'contact.html');
          assertMatch(contactScan.bodyText, /Jakarta\s+Selatan/i, 'contact.html location');

          await fillContactForm(page, {
            name: 'Hendra Wijaya',
            email: 'hendra@enterprise.co.id',
            message: 'Interested in IT infrastructure and 24/7 support.',
            checkConsent: true,
          });
          await submitContactForm(page);
          await sleep(80);
          const status = await readFormStatusText(page);
          assert(status.length > 10, 'Contact form failed to confirm valid submit');
        });
      },
    },
    {
      id: 'T3-PW-07',
      name: 'T3-PW-07: Skip Link + Fixed Header Clearance + Reduced Motion on index.html & contact.html',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ['index.html', 'contact.html']) {
            await page.goto(urlFor(route), { width: 1440, height: 900, reducedMotion: true });
            await page.pressKey('Tab', 'Tab', 9);
            const isSkip = await page.eval(() => document.activeElement?.matches('.skip-link'));
            assert(isSkip, `${route}: first Tab did not hit .skip-link`);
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
              const firstContentTop =
                contentEls.length > 0
                  ? Math.min(...contentEls.map((el) => el.getBoundingClientRect().top))
                  : mainRect.top + mainPadTop;
              const effectiveTop = contentEls.length > 0 ? firstContentTop : mainRect.top + mainPadTop;
              return { hdrBottom: hdr.bottom, mainTop: mainRect.top, mainPadTop, firstContentTop, effectiveTop };
            });
            assert(
              clear.effectiveTop >= clear.hdrBottom - 2,
              `${route}: #main-content obscured under fixed header (effectiveTop=${clear.effectiveTop}, hdrBottom=${clear.hdrBottom})`,
            );
          }
        });
      },
    },
    {
      id: 'T3-PW-08',
      name: 'T3-PW-08: Logo Asset Weight <= 350 KiB + Cold-Load < 2000ms + CLS <= 0.1 (index -> about @ 375px)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 375, height: 812, disableCache: true });
          const m1 = await page.getNavigationMetrics();
          const bd = page.getTransferBreakdown();
          assert(m1.domContentLoadedMs < 2000, `index.html DCL ${m1.domContentLoadedMs}ms >= 2000ms`);
          assert(m1.cls <= 0.1, `index.html CLS ${m1.cls} > 0.1`);
          assert(bd.maxImageKiB <= 350, `Image > 350 KiB: ${bd.maxImageKiB}`);

          await page.click('[data-nav-toggle]');
          await page.clickAndWaitNav('[data-nav-drawer] a[href*="about.html"]');
          const m2 = await page.getNavigationMetrics();
          assert(m2.domContentLoadedMs < 2000, `about.html DCL ${m2.domContentLoadedMs}ms >= 2000ms`);
          assertEq(page.logs.localHttpErrors.length, 0, 'Broken requests during navigation');
        });
      },
    },
    {
      id: 'T3-PW-09',
      name: 'T3-PW-09: Multi-page CTA funnel (index -> services -> contact form)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          await page.clickAndWaitNav('#main-content a[href*="services.html"]');
          assert((await page.getUrl()).endsWith('/services.html'), 'Did not land on services.html');
          await page.clickAndWaitNav('#main-content a[href*="contact.html"]');
          assert((await page.getUrl()).endsWith('/contact.html'), 'Did not land on contact.html');
          const hasForm = await page.eval(() => Boolean(document.querySelector('form[data-contact-form]')));
          assert(hasForm, 'Missing contact form after CTA funnel');
        });
      },
    },
    {
      id: 'T3-PW-10',
      name: 'T3-PW-10: #client-say remains visible, empty, and overflow-free with JS Disabled + Reduced Motion @ 375px',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.setScriptExecutionDisabled(true);
          await page.goto(urlFor('index.html'), { width: 375, height: 812, reducedMotion: true, settleMs: 60 });
          await checkNoOverflow(page, 375);
          await checkClientSayEmpty(page);
          const visibility = await page.eval(() => {
            const clientSay = document.querySelector('#client-say');
            const targets = Array.from(
              document.querySelectorAll(
                '#main-content section, .hero [data-enter], #main-content h1, #main-content h2, #main-content p',
              ),
            );
            const hiddenCount = targets.filter((el) => parseFloat(getComputedStyle(el).opacity) < 1).length;
            const heroEnterCount = document.querySelectorAll('.hero [data-enter]').length;
            return {
              clientSayOpacity: clientSay ? getComputedStyle(clientSay).opacity : null,
              hiddenCount,
              heroEnterCount,
            };
          });
          assertEq(visibility.clientSayOpacity, '1', '#client-say hidden when JS disabled + reduced motion');
          assert(visibility.heroEnterCount > 0, 'Missing .hero [data-enter] elements on index.html');
          assertEq(visibility.hiddenCount, 0, 'Hero/section/text elements hidden when JS disabled + reduced motion');
        });
      },
    },
    {
      id: 'T3-PW-11',
      name: 'T3-PW-11: Form validation error contrast + dark footer contrast + tap size @ 375x812',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 375, height: 812 });
          await submitContactForm(page);
          await sleep(80);
          const formC = await checkContrast(page, 'form[data-contact-form]');
          assertEq(formC.violations.length, 0, 'Form error contrast violations');
          const footC = await checkContrast(page, 'footer');
          assertEq(footC.violations.length, 0, 'Footer contrast violations');
          const btnH = await page.eval(
            (sel) =>
              document.querySelector('form[data-contact-form]')?.querySelector(sel)?.getBoundingClientRect().height ?? null,
            CONTACT_SUBMIT_SELECTOR,
          );
          assert(btnH !== null, 'Missing contact form submit button');
          assert(btnH >= 44, `Submit button height ${btnH} < 44px`);
        });
      },
    },
    {
      id: 'T3-PW-12',
      name: 'T3-PW-12: Grounded Services + About facts + Typographic readability at 768x1024 Tablet',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ['services.html', 'about.html']) {
            await page.goto(urlFor(route), { width: 768, height: 1024 });
            await checkNoOverflow(page, 768);
            const scan = await scanPageAntiFabrication(page);
            assertNoFabricatedContent(scan, route);
            const c = await checkContrast(page);
            assertEq(c.violations.length, 0, `${route}@768px contrast fail`);
            assert(c.minFontSize === null || c.minFontSize >= 13, `${route}@768px sub-13px font`);
          }
        });
      },
    },
    {
      id: 'T3-PW-13',
      name: 'T3-PW-13: Hero Hover + Load Timing < 2000ms + CLS <= 0.1 + 0 console errors',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900, disableCache: true, settleMs: 250 });
          await page.hover('#main-content section a[href*="contact.html"]');
          await page.eval(() => window.scrollTo(0, document.body.scrollHeight));
          await sleep(80);
          const m = await page.getNavigationMetrics();
          assert(m.domContentLoadedMs < 2000, `DCL ${m.domContentLoadedMs}ms >= 2000ms`);
          assert(m.cls <= 0.1, `CLS ${m.cls} > 0.1`);
          assertEq(page.logs.consoleErrors.length, 0, 'Console errors');
          assertEq(page.logs.pageErrors.length, 0, 'Page errors');
        });
      },
    },
    {
      id: 'T3-PW-14',
      name: 'T3-PW-14: Keyboard-only navigation (Tab/Enter) from Home to Contact + Form Recovery',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          let landedOnContactCta = false;
          for (let i = 0; i < 12; i++) {
            await page.pressKey('Tab', 'Tab', 9);
            const match = await page.eval(() => {
              const ae = document.activeElement;
              return Boolean(ae && ae.tagName === 'A' && (ae.getAttribute('href') || '').includes('contact.html'));
            });
            if (match) {
              landedOnContactCta = true;
              break;
            }
          }
          assert(landedOnContactCta, 'Could not reach contact.html link via Tab from index.html');
          await page.waitForNavigation(() => page.pressKey('Enter', 'Enter', 13));
          assert((await page.getUrl()).endsWith('/contact.html'), 'Enter did not navigate to contact.html');

          // Submit empty via keyboard focus on submit button
          const focused = await page.eval((sel) => {
            const btn = document.querySelector('form[data-contact-form]')?.querySelector(sel);
            if (!btn) return false;
            btn.focus();
            return true;
          }, CONTACT_SUBMIT_SELECTOR);
          assert(focused, 'Missing contact form submit button');
          await page.pressKey('Enter', 'Enter', 13);
          await sleep(60);
          const invalidCount = await page.eval(
            () => document.querySelectorAll('form[data-contact-form] [aria-invalid="true"]').length,
          );
          assert(invalidCount >= 2, 'Keyboard empty submit did not flag required fields');

          // Recover via keyboard/fill and submit
          await fillContactForm(page, {
            name: 'Agus Santoso',
            email: 'agus@bankdaerah.co.id',
            message: 'Requesting Syariah micro-banking platform demo.',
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
          assert(!recovery.missingForm, 'Missing contact form after valid resubmit');
          assertEq(recovery.invalidCount, 0, 'aria-invalid="true" persisted after valid resubmit');
          assertEq(recovery.visibleErrors, 0, 'Visible .field-error persisted after valid resubmit');
          assert(
            recovery.hasSuccessClass && !recovery.hasErrorClass,
            `Form status missing .form-status--success or retained .form-status--error: ${JSON.stringify(recovery)}`,
          );
          assert(
            status.length > 10 && !/please fix/i.test(status),
            `Keyboard valid resubmit failed to show confirmation: ${status}`,
          );
        });
      },
    },
  ];
}
