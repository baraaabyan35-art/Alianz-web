import { withPage, sleep } from '../lib/cdp-runner.mjs';
import {
  ROUTES,
  assert,
  assertEq,
  assertMatch,
  parseCssColor,
  compositeColor,
  contrastRatio,
  relativeLuminance,
  checkContrast,
  getElementResolvedBgs,
  checkNoOverflow,
  checkNoCollisions,
  checkClientSayEmpty,
  scanPageAntiFabrication,
  assertNoFabricatedContent,
  inspectContactForm,
  fillContactForm,
  submitContactForm,
  readFormStatusText,
  checkAssetWeights,
  checkZeroExternalDeps,
} from '../lib/assertions.mjs';

function sameRgb(actualStr, expectedHex) {
  const a = parseCssColor(actualStr);
  const b = parseCssColor(expectedHex);
  if (!a || !b) return false;
  return Math.abs(a.r - b.r) <= 1 && Math.abs(a.g - b.g) <= 1 && Math.abs(a.b - b.b) <= 1;
}

export function getTier1Tests(ctx) {
  const urlFor = (route) => `${ctx.baseUrl}/${route}`;

  return [
    // ======================== UF1 ========================
    {
      id: 'T1-UF01-01',
      name: 'UF1: Design tokens defined on :root matching purple/gold/light-canvas palette',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const expected = {
            '--bg-darkest': '#140A2B',
            '--bg-dark-hero': '#1B0E3B',
            '--bg-main': '#FAF9FC',
            '--bg-surface': '#F2EEF9',
            '--bg-card': '#FFFFFF',
            '--purple-primary': '#5B21B6',
            '--purple-featured': '#4C1D95',
            '--gold-cta': '#FFC858',
            '--ink-light': '#18122B',
            '--ink-dark': '#F9F8FC',
          };
          const tokens = await page.eval((names) => {
            const st = getComputedStyle(document.documentElement);
            const out = {};
            for (const n of names) out[n] = st.getPropertyValue(n).trim();
            return out;
          }, Object.keys(expected));

          for (const [tok, hex] of Object.entries(expected)) {
            assert(tokens[tok], `Missing CSS token ${tok}`);
            assert(sameRgb(tokens[tok], hex), `Token ${tok} expected ${hex}, got ${tokens[tok]}`);
          }
        });
      },
    },
    {
      id: 'T1-UF01-02',
      name: 'UF1: Normal body text contrast >= 4.5:1 across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const res = await checkContrast(page);
            const normalFails = res.violations.filter((v) => !v.isLarge);
            assertEq(normalFails.length, 0, `${route} normal text contrast violations: ${JSON.stringify(normalFails.slice(0, 3))}`);
          }
        });
      },
    },
    {
      id: 'T1-UF01-03',
      name: 'UF1: Large text contrast >= 3.0:1 across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const res = await checkContrast(page);
            const largeFails = res.violations.filter((v) => v.isLarge);
            assertEq(largeFails.length, 0, `${route} large text contrast violations: ${JSON.stringify(largeFails.slice(0, 3))}`);
          }
        });
      },
    },
    {
      id: 'T1-UF01-04',
      name: 'UF1: Surface hierarchy (dark #140A2B header/footer, #1B0E3B hero, light reading canvas)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const surfaces = await page.eval(() => {
            const hdr = document.querySelector('.site-header');
            const ftr = document.querySelector('footer');
            const hero = document.querySelector('#main-content section');
            const sections = Array.from(document.querySelectorAll('#main-content section'));
            return {
              headerBg: hdr ? getComputedStyle(hdr).backgroundColor : null,
              footerBg: ftr ? getComputedStyle(ftr).backgroundColor : null,
              heroBg: hero ? getComputedStyle(hero).backgroundColor : null,
              bodyBg: getComputedStyle(document.body).backgroundColor,
              otherBgs: sections.slice(1).map((s) => getComputedStyle(s).backgroundColor),
            };
          });
          assert(sameRgb(surfaces.headerBg, '#140A2B'), `Header bg expected #140A2B, got ${surfaces.headerBg}`);
          assert(sameRgb(surfaces.footerBg, '#140A2B'), `Footer bg expected #140A2B, got ${surfaces.footerBg}`);
          assert(sameRgb(surfaces.heroBg, '#1B0E3B'), `Hero bg expected #1B0E3B, got ${surfaces.heroBg}`);
          const lightValid = surfaces.otherBgs.some(
            (bg) => sameRgb(bg, '#FAF9FC') || sameRgb(bg, '#F2EEF9') || sameRgb(bg, '#FFFFFF'),
          ) || sameRgb(surfaces.bodyBg, '#FAF9FC');
          assert(lightValid, `Expected light neutral reading surfaces (#FAF9FC/#F2EEF9/#FFFFFF), got body=${surfaces.bodyBg}`);
        });
      },
    },
    {
      id: 'T1-UF01-05',
      name: 'UF1: Typography hierarchy (h1 > h2 > p >= 16px, non-banned stack, <= 2 webfont families)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ['index.html', 'services.html']) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const typo = await page.eval(() => {
              const h1 = document.querySelector('h1');
              const h2 = document.querySelector('h2');
              const p = document.querySelector('#main-content p');
              const families = new Set();
              if (document.fonts) {
                for (const f of document.fonts) {
                  if (f.status === 'loaded') families.add(f.family.replace(/["']/g, ''));
                }
              }
              return {
                h1Size: h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0,
                h2Size: h2 ? parseFloat(getComputedStyle(h2).fontSize) : 0,
                pSize: p ? parseFloat(getComputedStyle(p).fontSize) : 0,
                h1Font: h1 ? getComputedStyle(h1).fontFamily : '',
                pFont: p ? getComputedStyle(p).fontFamily : '',
                loadedFontFamilies: Array.from(families),
              };
            });
            assert(typo.h1Size > typo.h2Size, `${route}: h1 (${typo.h1Size}) must be > h2 (${typo.h2Size})`);
            assert(typo.h2Size > typo.pSize, `${route}: h2 (${typo.h2Size}) must be > p (${typo.pSize})`);
            assert(typo.pSize >= 16, `${route}: body p fontSize expected >= 16px, got ${typo.pSize}`);
            const banned = /^["']?(Inter|Roboto|Open Sans|Lato|Montserrat|Poppins)["']?/i;
            assert(!banned.test(typo.h1Font) && !banned.test(typo.pFont), `${route}: banned default font detected`);
            assert(typo.loadedFontFamilies.length <= 2, `${route}: too many webfont families (${typo.loadedFontFamilies.length})`);
          }
        });
      },
    },

    // ======================== UF2 ========================
    {
      id: 'T1-UF02-01',
      name: 'UF2: Header logo loads HTTP 200 with naturalWidth > 0 and meaningful alt',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          assertEq(page.logs.localHttpErrors.length, 0, `HTTP errors: ${JSON.stringify(page.logs.localHttpErrors)}`);
          const img = await page.eval(() => {
            const el = document.querySelector('.site-header .brand-link img');
            if (!el) return null;
            return {
              complete: el.complete,
              naturalWidth: el.naturalWidth,
              naturalHeight: el.naturalHeight,
              alt: el.getAttribute('alt') || '',
            };
          });
          assert(img, 'Missing .site-header .brand-link img');
          assert(img.complete && img.naturalWidth > 0 && img.naturalHeight > 0, `Broken logo image: ${JSON.stringify(img)}`);
          assertMatch(img.alt, /alianz/i, 'Header logo alt text must mention Alianz');
        });
      },
    },
    {
      id: 'T1-UF02-02',
      name: 'UF2: Header logo renders visibly across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const info = await page.eval(() => {
              const link = document.querySelector('.site-header .brand-link');
              const img = link?.querySelector('img');
              if (!link || !img) return null;
              const r = img.getBoundingClientRect();
              return {
                href: link.getAttribute('href'),
                complete: img.complete,
                naturalWidth: img.naturalWidth,
                width: r.width,
                height: r.height,
              };
            });
            assert(info, `${route}: missing .site-header .brand-link img`);
            assertMatch(info.href || '', /(^|\/)index\.html$/, `${route}: brand-link href`);
            assert(info.complete && info.naturalWidth > 0, `${route}: logo failed to load`);
            assert(info.width > 80 && info.height > 16, `${route}: logo box too small (${info.width}x${info.height})`);
          }
        });
      },
    },
    {
      id: 'T1-UF02-03',
      name: 'UF2: Logo sits on dark surface (luminance < 0.05) preserving white monogram contrast',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const bgs = await page.eval(() => {
            const getBg = (sel) => {
              let el = document.querySelector(sel);
              while (el) {
                const bg = getComputedStyle(el).backgroundColor;
                if (bg && bg !== 'transparent' && !bg.endsWith(', 0)')) return bg;
                el = el.parentElement;
              }
              return 'rgb(255, 255, 255)';
            };
            const footerImg = document.querySelector('footer img[src*="alianz-logo"]');
            return {
              headerBg: getBg('.site-header .brand-link img'),
              footerBg: footerImg ? getBg('footer img[src*="alianz-logo"]') : null,
            };
          });
          const hCol = parseCssColor(bgs.headerBg);
          assert(hCol && relativeLuminance(hCol) < 0.05, `Header logo bg not dark enough: ${bgs.headerBg}`);
          if (bgs.footerBg) {
            const fCol = parseCssColor(bgs.footerBg);
            assert(fCol && relativeLuminance(fCol) < 0.05, `Footer logo bg not dark enough: ${bgs.footerBg}`);
          }
        });
      },
    },
    {
      id: 'T1-UF02-04',
      name: 'UF2: Footer brand presence & company name on index.html and about.html',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ['index.html', 'about.html']) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const ftr = await page.eval(() => {
              const footer = document.querySelector('footer');
              if (!footer) return null;
              const img = footer.querySelector('img[src*="alianz-logo"]');
              return {
                text: footer.innerText,
                hasImg: Boolean(img),
                imgOk: img ? img.complete && img.naturalWidth > 0 : true,
              };
            });
            assert(ftr, `${route}: missing <footer>`);
            assert(ftr.imgOk, `${route}: footer logo image broken`);
            assertMatch(ftr.text, /PT\.?\s*Alianz\s+Teknologi\s+Mandiri/i, `${route}: footer missing company name`);
          }
        });
      },
    },
    {
      id: 'T1-UF02-05',
      name: 'UF2: Logo has explicit width/height attributes and preserves natural aspect ratio',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const [w, h] of [[1440, 900], [375, 812]]) {
            await page.goto(urlFor('index.html'), { width: w, height: h });
            const info = await page.eval(() => {
              const img = document.querySelector('.site-header .brand-link img');
              const r = img.getBoundingClientRect();
              return {
                hasW: img.hasAttribute('width'),
                hasH: img.hasAttribute('height'),
                natW: img.naturalWidth,
                natH: img.naturalHeight,
                renW: r.width,
                renH: r.height,
              };
            });
            assert(info.hasW && info.hasH, 'Header logo missing explicit width/height HTML attributes');
            const natRatio = info.natW / info.natH;
            const renRatio = info.renW / info.renH;
            const drift = Math.abs(renRatio - natRatio) / natRatio;
            assert(drift <= 0.05, `Logo aspect ratio drifted ${(drift * 100).toFixed(1)}% at ${w}px`);
          }
        });
      },
    },

    // ======================== UF3 ========================
    {
      id: 'T1-UF03-01',
      name: 'UF3: Primary nav exposes all 4 routes + Contact CTA resolving HTTP 200',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const nav = await page.eval(() => {
            const links = Array.from(document.querySelectorAll('nav[aria-label="Primary"] a')).map((a) => ({
              href: a.getAttribute('href'),
              text: a.innerText.trim(),
              visible: a.getBoundingClientRect().width > 0,
            }));
            const headerCtas = Array.from(document.querySelectorAll('.site-header a[href*="contact.html"]')).map((a) => ({
              href: a.getAttribute('href'),
              visible: a.getBoundingClientRect().width > 0,
            }));
            return { links, headerCtas };
          });
          for (const route of ROUTES) {
            const found = nav.links.find((l) => (l.href || '').endsWith(route) && l.visible);
            assert(found, `Primary nav missing visible link to ${route}`);
            const res = await fetch(`${ctx.baseUrl}/${route}`);
            assertEq(res.status, 200, `Route ${route} status`);
          }
          assert(nav.headerCtas.some((c) => c.visible), 'Header missing visible primary CTA to contact.html');
        });
      },
    },
    {
      id: 'T1-UF03-02',
      name: 'UF3: Active aria-current="page" matches current route on all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const active = await page.eval(() =>
              Array.from(document.querySelectorAll('nav[aria-label="Primary"] a[aria-current="page"]')).map((a) =>
                a.getAttribute('href'),
              ),
            );
            assertEq(active.length, 1, `${route}: expected exactly 1 aria-current="page" link, got ${active.length}`);
            assert(active[0].endsWith(route), `${route}: aria-current="page" pointed to ${active[0]}`);
          }
        });
      },
    },
    {
      id: 'T1-UF03-03',
      name: 'UF3: Skip link is first tab stop, visible on focus, and targets #main-content',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          await page.pressKey('Tab', 'Tab', 9);
          const skip = await page.eval(() => {
            const ae = document.activeElement;
            const main = document.querySelector('#main-content');
            const r = ae ? ae.getBoundingClientRect() : null;
            return {
              isSkip: Boolean(ae && ae.matches('.skip-link')),
              href: ae?.getAttribute('href'),
              visible: Boolean(r && r.width > 40 && r.height > 20 && r.right > 0 && r.bottom > 0),
              hasMain: Boolean(main),
            };
          });
          assert(skip.isSkip, 'First Tab stop was not .skip-link');
          assertEq(skip.href, '#main-content', '.skip-link href');
          assert(skip.visible, '.skip-link did not become visible on focus');
          assert(skip.hasMain, 'Missing <main id="main-content">');

          await page.pressKey('Enter', 'Enter', 13);
          const after = await page.eval(() => {
            const main = document.querySelector('#main-content');
            return {
              hash: window.location.hash,
              mainTop: main ? main.getBoundingClientRect().top : -999,
            };
          });
          assert(after.hash === '#main-content' || after.mainTop >= 0, 'Skip link did not navigate to #main-content');
        });
      },
    },
    {
      id: 'T1-UF03-04',
      name: 'UF3: Mobile drawer opens via [data-nav-toggle] and navigates to services.html',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 375, height: 812 });
          const init = await page.eval(() => {
            const btn = document.querySelector('[data-nav-toggle]');
            const drawer = document.querySelector('[data-nav-drawer]');
            return {
              hasBtn: Boolean(btn),
              hasDrawer: Boolean(drawer),
              expanded: btn?.getAttribute('aria-expanded'),
              controls: btn?.getAttribute('aria-controls'),
              drawerId: drawer?.id,
              btnRect: btn?.getBoundingClientRect().toJSON(),
            };
          });
          assert(init.hasBtn && init.hasDrawer, 'Missing [data-nav-toggle] or [data-nav-drawer]');
          assertEq(init.expanded, 'false', 'Initial aria-expanded');
          assertEq(init.controls, init.drawerId, 'aria-controls must match drawer id');
          assert(init.btnRect.width >= 44 && init.btnRect.height >= 44, 'Toggle button < 44x44px');

          await page.click('[data-nav-toggle]');
          const opened = await page.eval(() => {
            const btn = document.querySelector('[data-nav-toggle]');
            const drawer = document.querySelector('[data-nav-drawer]');
            const st = getComputedStyle(drawer);
            const r = drawer.getBoundingClientRect();
            return {
              expanded: btn.getAttribute('aria-expanded'),
              visible: !drawer.hasAttribute('hidden') && st.display !== 'none' && st.visibility !== 'hidden' && r.height > 50,
            };
          });
          assertEq(opened.expanded, 'true', 'aria-expanded after click');
          assert(opened.visible, 'Mobile drawer not visible after toggle click');

          await page.clickAndWaitNav('[data-nav-drawer] a[href*="services.html"]');
          const url = await page.getUrl();
          assert(url.endsWith('/services.html'), `Expected navigation to services.html, got ${url}`);
        });
      },
    },
    {
      id: 'T1-UF03-05',
      name: 'UF3: All footer directory links resolve HTTP 200 with zero dead # links',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const hrefs = await page.eval(() =>
            Array.from(document.querySelectorAll('footer a[href]')).map((a) => a.getAttribute('href') || ''),
          );
          assert(hrefs.length >= 4, `Expected >= 4 footer links, got ${hrefs.length}`);
          for (const h of hrefs) {
            assert(h !== '#' && h !== '', `Dead footer link found: ${JSON.stringify(h)}`);
            if (!/^https?:\/\//i.test(h)) {
              const target = h.split('#')[0] || 'index.html';
              const res = await fetch(`${ctx.baseUrl}/${target.replace(/^\/+/, '')}`);
              assertEq(res.status, 200, `Footer link ${h} HTTP status`);
            }
          }
        });
      },
    },

    // ======================== UF4 ========================
    {
      id: 'T1-UF04-01',
      name: 'UF4: Home hero displays single h1, lead text, and above-fold CTA on #1B0E3B',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const hero = await page.eval(() => {
            const h1s = document.querySelectorAll('h1');
            const sec = document.querySelector('#main-content section');
            const h1 = sec?.querySelector('h1');
            const p = sec?.querySelector('p');
            const cta = sec?.querySelector('a[href*="contact.html"], a[href*="services.html"]');
            return {
              h1Count: h1s.length,
              heroBg: sec ? getComputedStyle(sec).backgroundColor : '',
              h1Rect: h1?.getBoundingClientRect().toJSON(),
              pText: p?.innerText.trim() || '',
              ctaRect: cta?.getBoundingClientRect().toJSON(),
              ctaHref: cta?.getAttribute('href') || '',
            };
          });
          assertEq(hero.h1Count, 1, 'Expected exactly 1 h1 on index.html');
          assert(sameRgb(hero.heroBg, '#1B0E3B'), `Hero background expected #1B0E3B, got ${hero.heroBg}`);
          assert(hero.h1Rect && hero.h1Rect.top >= 0 && hero.h1Rect.bottom <= 900, 'Hero h1 not above fold');
          assert(hero.pText.length > 20, 'Hero missing lead text');
          assert(hero.ctaRect && hero.ctaRect.top >= 0 && hero.ctaRect.bottom <= 900, 'Hero CTA not above fold');
        });
      },
    },
    {
      id: 'T1-UF04-02',
      name: 'UF4: Home 4-pillar capability strip renders 4 distinct pillars without overlap',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const strip = await page.eval(() => {
            const sections = Array.from(document.querySelectorAll('#main-content section'));
            for (const sec of sections.slice(1, 3)) {
              const items = Array.from(
                sec.querySelectorAll('li, article, [class*="pillar"], [class*="strip"] > div, [class*="grid"] > div, [class*="grid"] > article'),
              );
              const unique = Array.from(new Set(items));
              const valid = unique.filter((el) => el.querySelector('h2, h3, strong') && el.innerText.trim().length > 15);
              if (valid.length >= 4) {
                return { found: true, count: valid.length };
              }
            }
            return { found: false };
          });
          assert(strip.found && strip.count >= 4, 'Home page missing 4-pillar capability strip');
        });
      },
    },
    {
      id: 'T1-UF04-03',
      name: 'UF4: Home core services preview grid renders >= 4 service items & link to services.html',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const preview = await page.eval(() => {
            const links = Array.from(document.querySelectorAll('#main-content a[href*="services.html"]'));
            const sections = Array.from(document.querySelectorAll('#main-content section'));
            const matching = sections.filter(
              (s) => s.querySelector('a[href*="services.html"]') && /service/i.test(s.innerText),
            );
            const countCards = (sec) =>
              Array.from(new Set(sec.querySelectorAll('article, li, [class*="card"], [class*="grid"] > *')))
                .filter((el) => el.querySelector('h2, h3, strong') && el.innerText.trim().length > 15)
                .length;
            const nonHero = matching.filter((s) => !s.querySelector('h1') && s !== sections[0]);
            const pool = nonHero.length > 0 ? nonHero : matching;
            let bestCount = 0;
            for (const sec of pool) {
              const c = countCards(sec);
              if (c > bestCount) bestCount = c;
            }
            return {
              hasServicesLink: links.length > 0,
              cardCount: bestCount,
            };
          });
          assert(preview.hasServicesLink, 'Home page missing link to services.html');
          assert(preview.cardCount >= 4, `Expected >= 4 service preview cards on index.html, got ${preview.cardCount}`);
        });
      },
    },
    {
      id: 'T1-UF04-04',
      name: 'UF4: Home 4-step delivery workflow renders 4 sequential steps',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const steps = await page.eval(() => {
            const sections = Array.from(document.querySelectorAll('#main-content section'));
            for (const sec of sections) {
              if (!/process|delivery|workflow|approach|how we/i.test(sec.innerText)) continue;
              const items = Array.from(new Set(sec.querySelectorAll('ol > li, article, [class*="step"], [class*="grid"] > div')));
              const nonEmpty = items.filter((el) => el.innerText.trim().length > 15);
              if (nonEmpty.length >= 4) return { found: true, count: nonEmpty.length };
            }
            return { found: false, count: 0 };
          });
          assert(steps.found && steps.count >= 4, `Expected 4-step delivery workflow on index.html, got ${steps.count}`);
        });
      },
    },
    {
      id: 'T1-UF04-05',
      name: 'UF4: Home closing CTA band / footer links cleanly to contact.html',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const closing = await page.eval(() => {
            const sections = Array.from(document.querySelectorAll('#main-content section'));
            const lastSec = sections[sections.length - 1];
            const cta =
              lastSec?.querySelector('a[href*="contact.html"]') ||
              document.querySelector('footer a[href*="contact.html"]');
            return {
              hasCta: Boolean(cta),
              visible: cta ? cta.getBoundingClientRect().height > 0 : false,
              text: cta ? cta.innerText.trim() : '',
            };
          });
          assert(closing.hasCta && closing.visible && closing.text.length > 0, 'Home closing CTA to contact.html missing');
        });
      },
    },

    // ======================== UF5 ========================
    {
      id: 'T1-UF05-01',
      name: 'UF5: #client-say section exists and is titled "Our Client Say"',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          await checkClientSayEmpty(page);
        });
      },
    },
    {
      id: 'T1-UF05-02',
      name: 'UF5: #client-say has >= 2 .testimonial-slot cards with comment & author slots',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const data = await checkClientSayEmpty(page);
          assert(data.slots.length >= 2, `Expected >= 2 testimonial slots, got ${data.slots.length}`);
        });
      },
    },
    {
      id: 'T1-UF05-03',
      name: 'UF5: .testimonial-slot__comment slots are strictly empty of dummy quotes',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const data = await checkClientSayEmpty(page);
          assert(data.slots.every((s) => s.hasComment), 'Every slot must have .testimonial-slot__comment');
        });
      },
    },
    {
      id: 'T1-UF05-04',
      name: 'UF5: .testimonial-slot__author slots are strictly empty of dummy names',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const data = await checkClientSayEmpty(page);
          assert(data.slots.every((s) => s.hasAuthor), 'Every slot must have .testimonial-slot__author');
        });
      },
    },
    {
      id: 'T1-UF05-05',
      name: 'UF5: #client-say slots stay visible and unclipped across 1440px, 768px, 375px',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const [w, h] of [[1440, 900], [768, 1024], [375, 812]]) {
            await page.goto(urlFor('index.html'), { width: w, height: h });
            const data = await checkClientSayEmpty(page);
            for (const s of data.slots) {
              assert(s.rect.height > 80 && s.rect.width > 120, `#client-say slot collapsed at ${w}px: ${JSON.stringify(s.rect)}`);
            }
            if (w === 1440 && data.slots.length >= 2) {
              assert(
                Math.abs(data.slots[0].rect.top - data.slots[1].rect.top) <= 4,
                'Desktop #client-say cards should align on the same horizontal row',
              );
            }
          }
        });
      },
    },

    // ======================== UF6 ========================
    {
      id: 'T1-UF06-01',
      name: 'UF6: services.html has dark #1B0E3B hero, single h1, title, and active nav',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('services.html'), { width: 1440, height: 900 });
          const info = await page.eval(() => {
            const hero = document.querySelector('#main-content section');
            const active = document.querySelector('nav[aria-label="Primary"] a[aria-current="page"]');
            return {
              title: document.title,
              h1Count: document.querySelectorAll('h1').length,
              heroBg: hero ? getComputedStyle(hero).backgroundColor : '',
              activeHref: active?.getAttribute('href') || '',
            };
          });
          assertMatch(info.title, /services/i, 'services.html title');
          assertEq(info.h1Count, 1, 'services.html h1 count');
          assert(sameRgb(info.heroBg, '#1B0E3B'), `services.html hero bg expected #1B0E3B, got ${info.heroBg}`);
          assert(info.activeHref.endsWith('services.html'), 'Services nav link missing aria-current="page"');
        });
      },
    },
    {
      id: 'T1-UF06-02',
      name: 'UF6: services.html documents all 5 grounded core IT services',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('services.html'), { width: 1440, height: 900 });
          const text = await page.eval(() => document.querySelector('#main-content')?.innerText || '');
          assertMatch(text, /(transaction|micro\s*banking)/i, 'Missing service 1: Transaction & Micro Banking');
          assertMatch(text, /syariah/i, 'Missing Syariah banking grounding');
          assertMatch(text, /(cloud|saas|hosting)/i, 'Missing service 2: Cloud & Internet Productive Services');
          assertMatch(text, /(hardware|software)/i, 'Missing service 3: IT Business Solutions');
          assertMatch(text, /(development|consulting)/i, 'Missing service 4: IT Development & Consulting');
          assertMatch(text, /(24\/7|lan|ticketing|technical\s+support)/i, 'Missing service 5: 24/7 Support & LAN');
        });
      },
    },
    {
      id: 'T1-UF06-03',
      name: 'UF6: services.html 4x2 capabilities bento grid has #4C1D95 anchor card with AA contrast',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('services.html'), { width: 1440, height: 900 });
          const bento = await page.eval(() => {
            const candidates = Array.from(
              new Set(
                document.querySelectorAll(
                  '#main-content article, #main-content [class*="card"], #main-content [class*="bento"] > *, #main-content [class*="grid"] > *, #main-content li',
                ),
              ),
            ).filter((el) => el.querySelector('h2, h3, h4, strong') && el.innerText.trim().length > 15);
            const cards = candidates.filter((el) => {
              if (el.tagName === 'UL' || el.tagName === 'OL') return false;
              if (!el.matches('article, [class*="card"]') && el.querySelector('article, [class*="card"]')) return false;
              if (el.tagName === 'LI' && el.parentElement?.closest('article, [class*="card"]')) return false;
              return true;
            });
            const featured = cards.filter((c) => {
              const bg = getComputedStyle(c).backgroundColor;
              return bg === 'rgb(76, 29, 149)';
            });
            return {
              totalCards: cards.length,
              featuredCount: featured.length,
            };
          });
          assert(bento.totalCards >= 8, `Expected >= 8 capability/bento cards on services.html, got ${bento.totalCards}`);
          assert(bento.featuredCount >= 1, 'Expected at least 1 highlighted card with #4C1D95 background');
          const res = await checkContrast(page, '#main-content');
          assertEq(res.violations.length, 0, `services.html contrast violations: ${JSON.stringify(res.violations.slice(0, 3))}`);
        });
      },
    },
    {
      id: 'T1-UF06-04',
      name: 'UF6: services.html engagement models band renders >= 3 tiers with contact.html CTAs',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('services.html'), { width: 1440, height: 900 });
          const eng = await page.eval(() => {
            const nonHero = Array.from(document.querySelectorAll('#main-content section')).filter(
              (s) => !s.querySelector('h1'),
            );
            const sec =
              nonHero.find(
                (s) =>
                  /engagement/i.test(s.id) ||
                  Array.from(s.querySelectorAll('h2, h3, [class*="eyebrow"]')).some((h) =>
                    /engagement/i.test(h.innerText),
                  ),
              ) || nonHero.find((s) => /engagement/i.test(s.innerText));
            if (!sec) return { found: false };
            const cards = Array.from(new Set(sec.querySelectorAll('article, li, [class*="card"], [class*="grid"] > div'))).filter(
              (el) => {
                if (el.tagName === 'LI' && el.parentElement?.closest('article, [class*="card"]')) return false;
                return el.innerText.trim().length > 20;
              },
            );
            const ctas = sec.querySelectorAll('a[href*="contact.html"]');
            return { found: true, cardCount: cards.length, ctaCount: ctas.length };
          });
          assert(eng.found, 'Missing engagement models section on services.html');
          assert(eng.cardCount >= 3, `Expected >= 3 engagement tier cards, got ${eng.cardCount}`);
          assert(eng.ctaCount >= 1, 'Engagement band missing CTA link to contact.html');
        });
      },
    },
    {
      id: 'T1-UF06-05',
      name: 'UF6: services.html FAQ renders >= 3 Q&A pairs open and readable without accordion clicks',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('services.html'), { width: 1440, height: 900 });
          const faq = await page.eval(() => {
            const nonHero = Array.from(document.querySelectorAll('#main-content section')).filter(
              (s) => !s.querySelector('h1'),
            );
            const sec =
              nonHero.find(
                (s) =>
                  /faq|frequently asked/i.test(s.id) ||
                  Array.from(s.querySelectorAll('h2, h3, [class*="eyebrow"]')).some((h) =>
                    /faq|frequently asked/i.test(h.innerText),
                  ),
              ) || nonHero.find((s) => /faq|frequently asked/i.test(s.innerText));
            if (!sec) return { found: false };
            const closedDetails = sec.querySelectorAll('details:not([open])').length;
            const items = Array.from(new Set(sec.querySelectorAll('article, details, dt, li, [class*="card"], [class*="faq"] > div, [class*="grid"] > div'))).filter((el) => {
              const st = getComputedStyle(el);
              return st.display !== 'none' && el.getBoundingClientRect().height > 20 && el.innerText.trim().length > 20;
            });
            return { found: true, closedDetails, openCount: items.length };
          });
          assert(faq.found, 'Missing FAQ section on services.html');
          assertEq(faq.closedDetails, 0, 'FAQ must not hide answers inside closed <details>');
          assert(faq.openCount >= 3, `Expected >= 3 visible FAQ items, got ${faq.openCount}`);
        });
      },
    },

    // ======================== UF7 ========================
    {
      id: 'T1-UF07-01',
      name: 'UF7: about.html states PT. Alianz Teknologi Mandiri, est. 2015, 10+ years, and independence',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('about.html'), { width: 1440, height: 900 });
          const text = await page.eval(() => document.querySelector('#main-content')?.innerText || '');
          assertMatch(text, /PT\.?\s*Alianz\s+Teknologi\s+Mandiri/i, 'Company name');
          assertMatch(text, /\b2015\b/, 'Founding year 2015');
          assertMatch(text, /10\+\s*years/i, '10+ years experience');
          assertMatch(text, /(independent|not\s+affiliated)/i, 'Independence clarification');
        });
      },
    },
    {
      id: 'T1-UF07-02',
      name: 'UF7: about.html renders explicit Vision and Mission sections',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('about.html'), { width: 1440, height: 900 });
          const vm = await page.eval(() => {
            const headings = Array.from(document.querySelectorAll('#main-content h2, #main-content h3')).map((h) =>
              h.innerText.trim(),
            );
            return {
              hasVision: headings.some((h) => /vision/i.test(h)),
              hasMission: headings.some((h) => /mission/i.test(h)),
            };
          });
          assert(vm.hasVision, 'about.html missing Vision heading');
          assert(vm.hasMission, 'about.html missing Mission heading');
        });
      },
    },
    {
      id: 'T1-UF07-03',
      name: 'UF7: Grounded Jakarta Selatan address appears cleanly on about.html and contact.html',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ['about.html', 'contact.html']) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const text = await page.eval(() => document.body.innerText);
            assertMatch(text, /Griya\s+Madani/i, `${route}: missing Griya Madani`);
            assertMatch(text, /Karbela\s+Selatan/i, `${route}: missing Jl. Karbela Selatan`);
            assertMatch(text, /Setiabudi/i, `${route}: missing Setiabudi`);
            assertMatch(text, /Jakarta\s+Selatan/i, `${route}: missing Jakarta Selatan`);
          }
        });
      },
    },
    {
      id: 'T1-UF07-04',
      name: 'UF7: about.html renders 4 engineering standards/principles without overlap',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('about.html'), { width: 1440, height: 900 });
          const standards = await page.eval(() => {
            const sections = Array.from(document.querySelectorAll('#main-content section'));
            for (const sec of sections) {
              const items = Array.from(new Set(sec.querySelectorAll('article, li, [class*="card"], [class*="grid"] > div'))).filter(
                (el) => el.querySelector('h2, h3, strong') && el.innerText.trim().length > 15,
              );
              if (items.length >= 4) return items.length;
            }
            return 0;
          });
          assert(standards >= 4, `Expected >= 4 engineering standards/principles on about.html, got ${standards}`);
        });
      },
    },
    {
      id: 'T1-UF07-05',
      name: 'UF7: Consistent <html lang="en"> across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const lang = await page.eval(() => document.documentElement.lang);
            assertEq(lang, 'en', `${route}: <html lang>`);
          }
        });
      },
    },

    // ======================== UF8 ========================
    {
      id: 'T1-UF08-01',
      name: 'UF8: contact.html displays 24/7 support channels (Phone, Live Chat, Ticketing) without fake contacts',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
          const scan = await scanPageAntiFabrication(page);
          assertNoFabricatedContent(scan, 'contact.html');
          assertMatch(scan.bodyText, /24\/7/, 'contact.html missing 24/7 support indicator');
          assertMatch(scan.bodyText, /phone/i, 'contact.html missing Phone support channel');
          assertMatch(scan.bodyText, /live\s*chat/i, 'contact.html missing Live Chat channel');
          assertMatch(scan.bodyText, /ticketing/i, 'contact.html missing Ticketing channel');
        });
      },
    },
    {
      id: 'T1-UF08-02',
      name: 'UF8: Every control in form[data-contact-form] has a visible <label for>',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
          const form = await inspectContactForm(page);
          assert(!form.missing, 'Missing form[data-contact-form] on contact.html');
          assert(form.controls.length >= 4, `Expected >= 4 form controls, got ${form.controls.length}`);
          for (const c of form.controls) {
            assert(c.hasLabel && c.labelText.length > 0, `Control ${c.id || c.name} missing visible <label for>`);
          }
        });
      },
    },
    {
      id: 'T1-UF08-03',
      name: 'UF8: Valid submission clears errors, shows confirmation feedback, 0 console/page errors',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
          await fillContactForm(page, {
            name: 'Rina Kusuma',
            email: 'rina@perusahaan.co.id',
            company: 'PT. Mitra Digital Nusantara',
            serviceIndex: 1,
            message: 'We need consultation on micro banking software deployment.',
            checkConsent: true,
          });
          await submitContactForm(page);
          await sleep(100);
          const invalids = await page.eval(() =>
            document.querySelectorAll('form[data-contact-form] [aria-invalid="true"]').length,
          );
          const statusText = await readFormStatusText(page);
          assertEq(invalids, 0, 'Valid submission left fields marked aria-invalid="true"');
          assert(statusText.length > 10, 'Valid submission did not display confirmation feedback');
          assertEq(page.logs.consoleErrors.length, 0, 'Console errors on valid submit');
          assertEq(page.logs.pageErrors.length, 0, 'Page errors on valid submit');
        });
      },
    },
    {
      id: 'T1-UF08-04',
      name: 'UF8: Form controls and submit button >= 44px height with >= 4.5:1 text & >= 3.0:1 border',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const [w, h] of [[1440, 900], [375, 812]]) {
            await page.goto(urlFor('contact.html'), { width: w, height: h });
            const form = await inspectContactForm(page);
            assert(!form.missing && form.hasSubmit, 'Missing form or submit button');
            for (const c of form.controls) {
              if (c.type === 'checkbox') continue;
              assert(c.rect.height >= 44, `${w}px: control ${c.id || c.name} height ${c.rect.height} < 44px`);
            }
            assert(form.submitRect.height >= 44, `${w}px: submit button height ${form.submitRect.height} < 44px`);
            const cRes = await checkContrast(page, 'form[data-contact-form]');
            assertEq(cRes.violations.length, 0, `Form contrast violations at ${w}px: ${JSON.stringify(cRes.violations)}`);
            const borderCheck = await getElementResolvedBgs(page, 'form[data-contact-form]');
            for (const b of borderCheck) {
              const col = parseCssColor(b.borderColor);
              if (col) {
                for (const bgCol of b.parentBgs) {
                  const compCol = compositeColor(col, bgCol);
                  const ratio = contrastRatio(compCol, bgCol);
                  assert(ratio >= 3.0, `Input ${b.id} border contrast ${ratio.toFixed(2)} < 3.0`);
                }
              }
            }
          }
        });
      },
    },
    {
      id: 'T1-UF08-05',
      name: 'UF8: All form controls are keyboard reachable via Tab in DOM order',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
          const expectedIds = await page.eval(() => {
            const form = document.querySelector('form[data-contact-form]');
            const els = Array.from(
              form.querySelectorAll('input, select, textarea, button[type="submit"], input[type="submit"], button:not([type="button"]):not([type="reset"])'),
            );
            return els.map((e, i) => {
              if (!e.id) e.dataset.e2eIdx = String(i);
              return e.id || `idx:${i}`;
            });
          });
          // Reach first form control via real Tab traversal from document start
          let enteredForm = false;
          for (let i = 0; i < 40; i++) {
            await page.pressKey('Tab', 'Tab', 9);
            const inForm = await page.eval(() => Boolean(document.activeElement?.closest('form[data-contact-form]')));
            if (inForm) {
              enteredForm = true;
              break;
            }
          }
          assert(enteredForm, 'Could not reach form[data-contact-form] via Tab traversal');
          const visited = [];
          const maxTabs = expectedIds.length + 5;
          for (let i = 0; i < maxTabs; i++) {
            const active = await page.eval(() => {
              const ae = document.activeElement;
              const st = ae ? getComputedStyle(ae) : null;
              return {
                key: ae?.id || (ae?.dataset?.e2eIdx ? `idx:${ae.dataset.e2eIdx}` : null),
                inForm: Boolean(ae && ae.closest('form[data-contact-form]')),
                hasFocusStyle: Boolean(
                  st && ((st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) >= 1) || (st.boxShadow && st.boxShadow !== 'none')),
                ),
              };
            });
            if (active.key) {
              visited.push(active.key);
              assert(active.hasFocusStyle, `Form control ${active.key} lacks visible focus indicator`);
            }
            if (expectedIds.every((id) => visited.includes(id))) break;
            if (!active.inForm && visited.length > 0) break;
            await page.pressKey('Tab', 'Tab', 9);
          }
          for (const exp of expectedIds) {
            assert(visited.includes(exp), `Keyboard Tab did not reach form control ${exp}`);
          }
        });
      },
    },

    // ======================== UF9 ========================
    {
      id: 'T1-UF09-01',
      name: 'UF9: Hero entrance settles cleanly to opacity: 1 and visibility: visible',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900, settleMs: 1200 });
          const state = await page.eval(() => {
            const hero = document.querySelector('#main-content section');
            const items = Array.from(hero.querySelectorAll('h1, p, a, button'));
            return items.map((el) => ({
              tag: el.tagName,
              opacity: getComputedStyle(el).opacity,
              visibility: getComputedStyle(el).visibility,
            }));
          });
          for (const item of state) {
            assertEq(item.opacity, '1', `Hero ${item.tag} opacity stuck at ${item.opacity}`);
            assertEq(item.visibility, 'visible', `Hero ${item.tag} visibility`);
          }
        });
      },
    },
    {
      id: 'T1-UF09-02',
      name: 'UF9: Hovering interactive buttons/cards gives visual feedback without layout overflow',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          await page.moveMouse(0, 0);
          const before = await page.eval(() => {
            const cta = document.querySelector('#main-content section a[href*="contact.html"]');
            const st = getComputedStyle(cta);
            return {
              bg: st.backgroundColor,
              color: st.color,
              borderColor: st.borderColor,
              transform: st.transform,
              boxShadow: st.boxShadow,
            };
          });
          await page.hover('#main-content section a[href*="contact.html"]');
          const after = await page.eval(() => {
            const cta = document.querySelector('#main-content section a[href*="contact.html"]');
            const st = getComputedStyle(cta);
            return {
              bg: st.backgroundColor,
              color: st.color,
              borderColor: st.borderColor,
              transform: st.transform,
              boxShadow: st.boxShadow,
              overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
            };
          });
          assert(!after.overflow, 'Hover caused horizontal overflow');
          const changed =
            before.bg !== after.bg ||
            before.color !== after.color ||
            before.borderColor !== after.borderColor ||
            before.transform !== after.transform ||
            before.boxShadow !== after.boxShadow;
          assert(changed, 'Primary CTA hover produced no visual style change');
        });
      },
    },
    {
      id: 'T1-UF09-03',
      name: 'UF9: prefers-reduced-motion: reduce suppresses durations <= 0.01s with opacity 1',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900, reducedMotion: true, settleMs: 100 });
          const res = await page.eval(() => {
            const maxCssTimeSec = (val) => {
              if (!val) return 0;
              let max = 0;
              for (const part of String(val).split(',')) {
                const p = part.trim();
                if (!p) continue;
                const num = parseFloat(p);
                if (!Number.isFinite(num)) continue;
                const sec = p.endsWith('ms') ? num / 1000 : num;
                if (sec > max) max = sec;
              }
              return max;
            };
            const mq = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const els = Array.from(
              document.querySelectorAll(
                '#main-content section, #main-content h1, #main-content p, #main-content a, #main-content button, #main-content article, #main-content [class*="card"]',
              ),
            );
            const badDur = [];
            const hiddenOp = [];
            for (const el of els) {
              const st = getComputedStyle(el);
              const maxDur = Math.max(
                maxCssTimeSec(st.animationDuration),
                maxCssTimeSec(st.transitionDuration),
                maxCssTimeSec(st.animationDelay),
                maxCssTimeSec(st.transitionDelay),
              );
              if (maxDur > 0.011) badDur.push({ tag: el.tagName, maxDur });
              if (parseFloat(st.opacity) < 1) hiddenOp.push({ tag: el.tagName, opacity: st.opacity });
            }
            return { mq, badDur, hiddenOp };
          });
          assert(res.mq, 'prefers-reduced-motion media query did not match');
          assertEq(res.badDur.length, 0, `Durations > 0.01s under reduced motion: ${JSON.stringify(res.badDur.slice(0, 3))}`);
          assertEq(res.hiddenOp.length, 0, `Elements hidden under reduced motion: ${JSON.stringify(res.hiddenOp.slice(0, 3))}`);
        });
      },
    },
    {
      id: 'T1-UF09-04',
      name: 'UF9: Hero CTA is immediately interactive without entrance animation pointer blocking',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900, settleMs: 50 });
          const pe = await page.eval(() => {
            const cta = document.querySelector('#main-content section a[href*="contact.html"]');
            return cta ? getComputedStyle(cta).pointerEvents : 'none';
          });
          assert(pe !== 'none', 'Hero CTA has pointer-events: none');
          await page.clickAndWaitNav('#main-content section a[href*="contact.html"]');
          const url = await page.getUrl();
          assert(url.endsWith('/contact.html'), `Expected navigation to contact.html, got ${url}`);
        });
      },
    },
    {
      id: 'T1-UF09-05',
      name: 'UF9: CLS <= 0.1 and zero infinite unpausable animation loops',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900, settleMs: 250 });
          const metrics = await page.getNavigationMetrics();
          assert(metrics.cls <= 0.1, `CLS ${metrics.cls} > 0.1`);
          const infCount = await page.eval(() =>
            document.getAnimations().filter((a) => a.effect?.getComputedTiming?.().iterations === Infinity).length,
          );
          assertEq(infCount, 0, `Found ${infCount} infinite CSS/WAAPI animations`);
        });
      },
    },

    // ======================== UF10 ========================
    {
      id: 'T1-UF10-01',
      name: 'UF10: Desktop 1440px zero horizontal overflow and zero overlaps across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            await checkNoOverflow(page, 1440);
            const overlaps = await checkNoCollisions(page);
            assertEq(overlaps.length, 0, `${route} @ 1440px overlaps: ${JSON.stringify(overlaps)}`);
          }
        });
      },
    },
    {
      id: 'T1-UF10-02',
      name: 'UF10: Tablet 768px zero horizontal overflow and zero overlaps across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 768, height: 1024 });
            await checkNoOverflow(page, 768);
            const overlaps = await checkNoCollisions(page);
            assertEq(overlaps.length, 0, `${route} @ 768px overlaps: ${JSON.stringify(overlaps)}`);
          }
        });
      },
    },
    {
      id: 'T1-UF10-03',
      name: 'UF10: Mobile 375px zero horizontal overflow and zero overlaps across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 375, height: 812 });
            await checkNoOverflow(page, 375);
            const overlaps = await checkNoCollisions(page);
            assertEq(overlaps.length, 0, `${route} @ 375px overlaps: ${JSON.stringify(overlaps)}`);
          }
        });
      },
    },
    {
      id: 'T1-UF10-04',
      name: 'UF10: Zero console errors, uncaught page errors, and local HTTP 4xx/5xx across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            assertEq(page.logs.consoleErrors.length, 0, `${route} console errors: ${JSON.stringify(page.logs.consoleErrors)}`);
            assertEq(page.logs.pageErrors.length, 0, `${route} page errors: ${JSON.stringify(page.logs.pageErrors)}`);
            assertEq(page.logs.localHttpErrors.length, 0, `${route} HTTP errors: ${JSON.stringify(page.logs.localHttpErrors)}`);
          }
        });
      },
    },
    {
      id: 'T1-UF10-05',
      name: 'UF10: Cold-load DOMContentLoaded < 2000ms and lightweight asset/dependency budgets',
      async run() {
        const weights = checkAssetWeights(ctx.rootDir);
        assertEq(weights.violations.length, 0, `Oversized >1MB media: ${JSON.stringify(weights.violations)}`);
        const deps = checkZeroExternalDeps(ctx.rootDir);
        assert(!deps.hasNodeModules && deps.depsCount === 0 && deps.devDepsCount === 0, 'External dependencies detected');

        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900, disableCache: true });
            const metrics = await page.getNavigationMetrics();
            const bd = page.getTransferBreakdown();
            assert(metrics.domContentLoadedMs < 2000, `${route} DCL ${metrics.domContentLoadedMs}ms >= 2000ms`);
            assert(bd.totalKiB < 1500, `${route} total transfer ${bd.totalKiB.toFixed(1)} KiB >= 1500`);
            assert(bd.cssKiB <= 120, `${route} CSS ${bd.cssKiB.toFixed(1)} KiB > 120`);
            assert(bd.jsKiB <= 450, `${route} JS ${bd.jsKiB.toFixed(1)} KiB > 450`);
            assert(bd.maxImageKiB <= 350, `${route} max image ${bd.maxImageKiB.toFixed(1)} KiB > 350`);
          }
        });
      },
    },
  ];
}
