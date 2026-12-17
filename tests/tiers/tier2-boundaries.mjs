import { startStaticServer, withPage, sleep } from '../lib/cdp-runner.mjs';
import {
  ROUTES,
  TEMPLATE_LEFTOVER_RE,
  GENERIC_CTA_RE,
  DUMMY_NAME_RE,
  PLACEHOLDER_RE,
  QUOTE_GLYPH_RE,
  STAR_RATING_RE,
  ANTI_FAB_PHONE_RE,
  ANTI_FAB_EMAIL_RE,
  ANTI_FAB_STREET_RE,
  assert,
  assertEq,
  assertMatch,
  assertNotMatch,
  assertNoAllianzConflation,
  parseCssColor,
  compositeColor,
  contrastRatio,
  checkContrast,
  getElementResolvedBgs,
  inspectActiveFocusContrast,
  checkNoOverflow,
  checkNoCollisions,
  getClientSayPseudoContents,
  checkClientSayEmpty,
  scanPageAntiFabrication,
  assertNoFabricatedContent,
  fillContactForm,
  submitContactForm,
  readFormStatusText,
  checkZeroExternalDeps,
  resolveDistServeDir,
} from '../lib/assertions.mjs';

function splitBoxShadows(shadowStr) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < shadowStr.length; i++) {
    const ch = shadowStr[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(shadowStr.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = shadowStr.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function measureShadowContrast(boxShadow, insideBgs, outsideBgs) {
  const layers = splitBoxShadows(boxShadow)
    .map((layer) => {
      const colMatch = layer.match(/rgba?\(\s*[\d.]+\s*[,\s]\s*[\d.]+\s*[,\s]\s*[\d.]+(?:\s*[,/]\s*[\d.]+%?)?\s*\)/);
      if (!colMatch) return null;
      const col = parseCssColor(colMatch[0]);
      if (!col || col.a <= 0) return null;
      const rest = layer.replace(colMatch[0], '');
      const isInset = /\binset\b/i.test(rest);
      const pxNums = (rest.match(/-?[\d.]+px/g) || []).map((v) => parseFloat(v));
      const spread = pxNums.length >= 4 ? pxNums[3] : 0;
      return { col, isInset, spread };
    })
    .filter(Boolean);
  if (layers.length === 0) return 0;
  const spreadLayers = layers.filter((l) => l.spread >= 1);
  const candidates = spreadLayers.length > 0 ? spreadLayers : layers;
  let best = 0;
  for (const l of candidates) {
    const bgs = l.isInset ? insideBgs : outsideBgs;
    let worstForLayer = Infinity;
    for (const bg of bgs) {
      const c = compositeColor(l.col, bg);
      const r = contrastRatio(c, bg);
      if (r < worstForLayer) worstForLayer = r;
    }
    if (worstForLayer > best) best = worstForLayer;
  }
  return best;
}

export function getTier2Tests(ctx) {
  const urlFor = (route) => `${ctx.baseUrl}/${route}`;

  return [
    // ======================== UF1 ========================
    {
      id: 'T2-UF01-01',
      name: 'T2-UF1: Exact 4.5:1 normal text contrast boundary across all 4 pages (1440px & 375px)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const [w, h] of [[1440, 900], [375, 812]]) {
            for (const route of ROUTES) {
              await page.goto(urlFor(route), { width: w, height: h });
              const res = await checkContrast(page);
              const fails = res.violations.filter((v) => !v.isLarge);
              assertEq(fails.length, 0, `${route}@${w}px normal contrast < 4.50: ${JSON.stringify(fails.slice(0, 3))}`);
              if (res.minNormalRatio !== null) {
                assert(res.minNormalRatio >= 4.5, `${route}@${w}px minNormalRatio=${res.minNormalRatio}`);
              }
            }
          }
        });
      },
    },
    {
      id: 'T2-UF01-02',
      name: 'T2-UF1: Exact 3.0:1 large text boundary & 4.5:1 on sub-threshold headings',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const res = await checkContrast(page);
            assertEq(res.violations.length, 0, `${route} large/sub-threshold contrast violations: ${JSON.stringify(res.violations.slice(0, 3))}`);
            if (res.minLargeRatio !== null) {
              assert(res.minLargeRatio >= 3.0, `${route} minLargeRatio=${res.minLargeRatio}`);
            }
          }
        });
      },
    },
    {
      id: 'T2-UF01-03',
      name: 'T2-UF1: Focus-visible ring and form input border >= 3.0:1 contrast',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
          const headerSamples = [];
          const formSamples = [];
          for (let i = 0; i < 35; i++) {
            await page.pressKey('Tab', 'Tab', 9);
            const info = await inspectActiveFocusContrast(page);
            if (!info) continue;
            if (info.inHeader) headerSamples.push(info);
            if (info.inForm) formSamples.push(info);
            if (headerSamples.length >= 1 && formSamples.length >= 2) break;
          }
          assert(headerSamples.length >= 1, 'Did not reach any .site-header control via Tab');
          assert(formSamples.length >= 1, 'Did not reach any form[data-contact-form] control via Tab');

          for (const f of [...headerSamples, ...formSamples]) {
            const olCol = parseCssColor(f.outlineColor);
            const hasOutline = f.outlineStyle !== 'none' && f.outlineWidth >= 1 && olCol && olCol.a > 0;
            const hasShadow = Boolean(f.boxShadow && f.boxShadow !== 'none');
            assert(hasOutline || hasShadow, `Missing visible focus indicator on ${f.tag}#${f.id}: ${JSON.stringify(f)}`);
            if (hasOutline) {
              for (const bgCol of f.outsideBgs) {
                const compOl = compositeColor(olCol, bgCol);
                const ratio = contrastRatio(compOl, bgCol);
                assert(
                  ratio >= 3.0,
                  `Focus outline contrast ${ratio.toFixed(2)} < 3.0 (${f.outlineColor} on ${JSON.stringify(bgCol)}) for ${f.tag}#${f.id}`,
                );
              }
            } else {
              const shadowRatio = measureShadowContrast(f.boxShadow, f.insideBgs, f.outsideBgs);
              assert(
                shadowRatio >= 3.0,
                `Focus box-shadow contrast ${shadowRatio.toFixed(2)} < 3.0 (${f.boxShadow}) for ${f.tag}#${f.id}`,
              );
            }
          }

          const borders = await getElementResolvedBgs(page, 'form[data-contact-form]');
          for (const b of borders) {
            const c = parseCssColor(b.borderColor);
            if (c) {
              for (const pBg of b.parentBgs) {
                const compBorder = compositeColor(c, pBg);
                const r = contrastRatio(compBorder, pBg);
                assert(r >= 3.0, `Input ${b.id} border contrast ${r.toFixed(2)} < 3.0`);
              }
            }
          }
        });
      },
    },
    {
      id: 'T2-UF01-04',
      name: 'T2-UF1: 13px minimum font floor across all visible text nodes (1440px & 375px)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const [w, h] of [[1440, 900], [375, 812]]) {
            for (const route of ROUTES) {
              await page.goto(urlFor(route), { width: w, height: h });
              const res = await checkContrast(page);
              assert(
                res.minFontSize === null || res.minFontSize >= 13,
                `${route}@${w}px found sub-13px text: minFontSize=${res.minFontSize}`,
              );
            }
          }
        });
      },
    },
    {
      id: 'T2-UF01-05',
      name: 'T2-UF1: Gold #FFC858 never used as text on light reading canvas',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const badGold = await page.eval(() => {
              function parseCol(s) {
                const m = s?.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
                return m ? { r: +m[1], g: +m[2], b: +m[3] } : null;
              }
              function lum({ r, g, b }) {
                const lin = (c) => {
                  const v = c / 255;
                  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
                };
                return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
              }
              const hits = [];
              for (const el of document.querySelectorAll('h1,h2,h3,h4,p,a,span,li,label,button')) {
                const text = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
                if (!text) continue;
                const st = getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
                const fg = parseCol(st.color);
                if (!fg) continue;
                // Detect gold/amber color close to #FFC858
                if (fg.r > 210 && fg.g > 160 && fg.b < 130) {
                  let cur = el;
                  let bgCol = { r: 255, g: 255, b: 255 };
                  while (cur) {
                    const bg = getComputedStyle(cur).backgroundColor;
                    if (bg && bg !== 'transparent' && !bg.endsWith(', 0)')) {
                      bgCol = parseCol(bg) || bgCol;
                      break;
                    }
                    cur = cur.parentElement;
                  }
                  if (lum(bgCol) > 0.5) hits.push(el.innerText.trim().slice(0, 40));
                }
              }
              return hits;
            });
            assertEq(badGold.length, 0, `${route}: gold text found on light surface: ${JSON.stringify(badGold)}`);
          }
        });
      },
    },

    // ======================== UF2 ========================
    {
      id: 'T2-UF02-01',
      name: 'T2-UF2: Zero broken <img> elements across all 4 pages and non-empty logo alt',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const imgs = await page.eval(() =>
              Array.from(document.querySelectorAll('img')).map((img) => ({
                src: img.getAttribute('src'),
                alt: img.getAttribute('alt') || '',
                complete: img.complete,
                naturalWidth: img.naturalWidth,
                isLogo: Boolean(img.closest('.brand-link')),
              })),
            );
            for (const img of imgs) {
              assert(img.complete && img.naturalWidth > 0, `${route}: broken image ${img.src}`);
              if (img.isLogo) assert(img.alt.trim().length > 0, `${route}: logo missing alt text`);
            }
          }
        });
      },
    },
    {
      id: 'T2-UF02-02',
      name: 'T2-UF2: Logo non-clipping and >= 8px gap from [data-nav-toggle] at 375px',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 375, height: 812 });
          const header = await page.eval(() => {
            const brand = document.querySelector('.site-header .brand-link')?.getBoundingClientRect();
            const toggle = document.querySelector('[data-nav-toggle]')?.getBoundingClientRect();
            return {
              brand: brand ? brand.toJSON() : null,
              toggle: toggle ? toggle.toJSON() : null,
            };
          });
          assert(header.brand && header.toggle, 'Missing brand-link or nav-toggle');
          assert(header.brand.left >= 0, `Logo clipped on left: ${header.brand.left}`);
          assert(header.brand.width >= 120, `Logo width shrunk below 120px: ${header.brand.width}`);
          assert(
            header.brand.right <= header.toggle.left - 8,
            `Logo too close/colliding with nav toggle: brand.right=${header.brand.right}, toggle.left=${header.toggle.left}`,
          );
        });
      },
    },
    {
      id: 'T2-UF02-03',
      name: 'T2-UF2: Logo dark ground yields >= 15:1 for white monogram and >= 10:1 for gold wordmark',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const bgs = await page.eval(() => {
              const hdr = document.querySelector('.site-header');
              const ftr = document.querySelector('footer');
              return {
                header: hdr ? getComputedStyle(hdr).backgroundColor : '',
                footer: ftr ? getComputedStyle(ftr).backgroundColor : '',
              };
            });
            for (const [label, str] of Object.entries(bgs)) {
              const col = parseCssColor(str);
              assert(col, `${route} ${label} bg missing`);
              const whiteR = contrastRatio({ r: 255, g: 255, b: 255 }, col);
              const goldR = contrastRatio({ r: 255, g: 200, b: 88 }, col);
              assert(whiteR >= 15, `${route} ${label} white monogram contrast ${whiteR.toFixed(2)} < 15`);
              assert(goldR >= 10, `${route} ${label} gold wordmark contrast ${goldR.toFixed(2)} < 10`);
            }
          }
        });
      },
    },
    {
      id: 'T2-UF02-04',
      name: 'T2-UF2: Logo aspect ratio stays within ±5% across 1440 -> 768 -> 375 resize',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          for (const [w, h] of [[1440, 900], [768, 1024], [375, 812]]) {
            await page.setViewport(w, h);
            await sleep(50);
            const info = await page.eval(() => {
              const img = document.querySelector('.site-header .brand-link img');
              const r = img.getBoundingClientRect();
              return { natW: img.naturalWidth, natH: img.naturalHeight, renW: r.width, renH: r.height };
            });
            const natR = info.natW / info.natH;
            const renR = info.renW / info.renH;
            assert(Math.abs(renR - natR) / natR <= 0.05, `Aspect ratio drift > 5% at ${w}px`);
          }
        });
      },
    },
    {
      id: 'T2-UF02-05',
      name: 'T2-UF2: Clicking .brand-link from subpages navigates to index.html',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const sub of ['services.html', 'about.html', 'contact.html']) {
            await page.goto(urlFor(sub), { width: 1440, height: 900 });
            await page.clickAndWaitNav('.site-header .brand-link');
            const url = await page.getUrl();
            assert(url.endsWith('/index.html'), `From ${sub}, brand-link went to ${url}`);
          }
        });
      },
    },

    // ======================== UF3 ========================
    {
      id: 'T2-UF03-01',
      name: 'T2-UF3: Mobile tap targets >= 44px and >= 8px gap between sibling header/CTA controls',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 375, height: 812 });
            const checks = await page.eval(() => {
              const toggle = document.querySelector('[data-nav-toggle]');
              const tr = toggle?.getBoundingClientRect();
              const mainCtas = Array.from(
                document.querySelectorAll(
                  '#main-content button, #main-content a[class*="btn"], #main-content a[class*="button"], #main-content a[class*="cta"], #main-content form input[type="submit"]',
                ),
              )
                .filter((el) => {
                  const st = getComputedStyle(el);
                  return st.display !== 'none' && el.getBoundingClientRect().width > 0;
                })
                .map((el) => ({
                  text: el.innerText.trim().slice(0, 30),
                  h: el.getBoundingClientRect().height,
                  rect: el.getBoundingClientRect().toJSON(),
                  parent: el.parentElement,
                }));
              const headerEls = Array.from(document.querySelectorAll('.site-header a, .site-header button'))
                .filter((el) => {
                  const st = getComputedStyle(el);
                  const r = el.getBoundingClientRect();
                  return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0 && !el.closest('[data-nav-drawer]');
                })
                .map((el) => el.getBoundingClientRect().toJSON());
              const cramped = [];
              for (let i = 0; i < headerEls.length; i++) {
                for (let j = i + 1; j < headerEls.length; j++) {
                  const a = headerEls[i];
                  const b = headerEls[j];
                  if (Math.abs(a.top - b.top) < 20) {
                    const gap = Math.max(b.left - a.right, a.left - b.right);
                    if (gap < 8) cramped.push(Math.round(gap));
                  }
                }
              }
              return {
                toggleW: tr?.width || 0,
                toggleH: tr?.height || 0,
                mainCtas: mainCtas.map(({ text, h }) => ({ text, h })),
                cramped,
              };
            });
            assert(checks.toggleW >= 44 && checks.toggleH >= 44, `${route}: nav toggle < 44x44px`);
            assertEq(checks.cramped.length, 0, `${route}: header interactive controls gap < 8px: ${JSON.stringify(checks.cramped)}`);
            for (const c of checks.mainCtas) {
              assert(c.h >= 44, `${route}: CTA "${c.text}" height ${c.h} < 44px`);
            }
          }
        });
      },
    },
    {
      id: 'T2-UF03-02',
      name: 'T2-UF3: Rapid 5x toggle clicks keep aria-expanded synced with drawer visibility',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 375, height: 812 });
          for (let i = 1; i <= 5; i++) {
            await page.click('[data-nav-toggle]');
            await sleep(40);
            const state = await page.eval(() => {
              const btn = document.querySelector('[data-nav-toggle]');
              const drawer = document.querySelector('[data-nav-drawer]');
              const st = getComputedStyle(drawer);
              const vis = !drawer.hasAttribute('hidden') && st.display !== 'none' && st.visibility !== 'hidden' && drawer.getBoundingClientRect().height > 20;
              return { expanded: btn.getAttribute('aria-expanded'), vis };
            });
            const shouldBeOpen = i % 2 === 1;
            assertEq(state.expanded, String(shouldBeOpen), `Click ${i} aria-expanded`);
            assertEq(state.vis, shouldBeOpen, `Click ${i} drawer visibility`);
          }
          await page.click('[data-nav-toggle]');
          const finalExp = await page.eval(() => document.querySelector('[data-nav-toggle]').getAttribute('aria-expanded'));
          assertEq(finalExp, 'false', 'Final click should close drawer');
        });
      },
    },
    {
      id: 'T2-UF03-03',
      name: 'T2-UF3: Escape key closes mobile drawer and returns focus to [data-nav-toggle]',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 375, height: 812 });
          await page.click('[data-nav-toggle]');
          await page.pressKey('Escape', 'Escape', 27);
          const after = await page.eval(() => {
            const btn = document.querySelector('[data-nav-toggle]');
            const drawer = document.querySelector('[data-nav-drawer]');
            const st = getComputedStyle(drawer);
            return {
              expanded: btn.getAttribute('aria-expanded'),
              hidden: drawer.hasAttribute('hidden') || st.display === 'none' || st.visibility === 'hidden',
              focusedToggle: document.activeElement === btn,
            };
          });
          assertEq(after.expanded, 'false', 'aria-expanded after Escape');
          assert(after.hidden, 'Drawer did not close on Escape');
          assert(after.focusedToggle, 'Focus did not return to [data-nav-toggle] after Escape');
        });
      },
    },
    {
      id: 'T2-UF03-04',
      name: 'T2-UF3: Backdrop / outside click or close action closes mobile drawer without trapping user',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 375, height: 812 });
          await page.click('[data-nav-toggle]');
          const clickTarget = await page.eval(() => {
            const drawer = document.querySelector('[data-nav-drawer]');
            const backdrop = document.querySelector('[data-nav-backdrop]');
            if (backdrop) {
              const r = backdrop.getBoundingClientRect();
              if (r.width > 0 && r.height > 0) {
                const cx = r.left + r.width / 2;
                const cy = r.bottom - 20;
                const hit = document.elementFromPoint(cx, cy);
                if (hit && (!drawer || !drawer.contains(hit))) return { x: cx, y: cy };
              }
            }
            const dr = drawer.getBoundingClientRect();
            if (dr.bottom < window.innerHeight - 20) {
              return { x: 180, y: window.innerHeight - 15 };
            }
            const toggle = document.querySelector('[data-nav-toggle]').getBoundingClientRect();
            return { x: toggle.left + toggle.width / 2, y: toggle.top + toggle.height / 2 };
          });
          await page.mouseClickAt(clickTarget.x, clickTarget.y);
          const expanded = await page.eval(() => document.querySelector('[data-nav-toggle]').getAttribute('aria-expanded'));
          assertEq(expanded, 'false', 'Drawer did not close on outside/backdrop/toggle click');
        });
      },
    },
    {
      id: 'T2-UF03-05',
      name: 'T2-UF3: Resizing 375px -> 1440px while drawer is open leaves desktop nav unobstructed',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 375, height: 812 });
          await page.click('[data-nav-toggle]');
          await page.setViewport(1440, 900);
          await sleep(80);
          const desktop = await page.eval(() => {
            const nav = document.querySelector('nav[aria-label="Primary"]');
            const drawer = document.querySelector('[data-nav-drawer]');
            const navVisible = nav && nav.getBoundingClientRect().width > 100;
            const dSt = drawer ? getComputedStyle(drawer) : null;
            const drawerBlocking =
              drawer &&
              !drawer.hasAttribute('hidden') &&
              dSt.display !== 'none' &&
              dSt.visibility !== 'hidden' &&
              drawer.getBoundingClientRect().height > 10;
            const overflowHidden = getComputedStyle(document.body).overflow === 'hidden';
            return { navVisible, drawerBlocking, overflowHidden };
          });
          assert(desktop.navVisible, 'Desktop primary nav not visible after 375 -> 1440 resize');
          assert(!desktop.drawerBlocking, 'Mobile drawer still blocking desktop viewport after resize');
          assert(!desktop.overflowHidden, 'Body scroll remained locked after resize to 1440px');
        });
      },
    },
    {
      id: 'T2-UF03-06',
      name: 'T2-UF3: Zero dead # hrefs, missing #fragment IDs, or broken internal links across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const links = await page.eval(() =>
              Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href') || ''),
            );
            for (const href of links) {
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
          }
          const miss = await fetch(`${ctx.baseUrl}/non-existent-e2e-route.html`);
          assertEq(miss.status, 404, 'Server must return 404 for unknown routes');
        });
      },
    },

    // ======================== UF4 ========================
    {
      id: 'T2-UF04-01',
      name: 'T2-UF4: Mobile 375px hero CTA and overlapping capability strip do not occlude each other',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 375, height: 812 });
          await checkNoOverflow(page, 375);
          const overlaps = await checkNoCollisions(page);
          assertEq(overlaps.length, 0, `index.html @ 375px overlaps: ${JSON.stringify(overlaps)}`);
        });
      },
    },
    {
      id: 'T2-UF04-02',
      name: 'T2-UF4: Tablet 768px grids wrap cleanly with card width >= 140px and zero overflow',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 768, height: 1024 });
          await checkNoOverflow(page, 768);
          const widths = await page.eval(() =>
            Array.from(new Set(document.querySelectorAll('#main-content article, #main-content [class*="card"], #main-content .testimonial-slot')))
              .filter((el) => !el.matches('button, .card-arrow-btn, [class*="-btn"]'))
              .map((el) => el.getBoundingClientRect().width)
              .filter((w) => w > 0),
          );
          for (const w of widths) {
            assert(w >= 140, `Tablet card crushed to width ${w}px < 140px`);
          }
        });
      },
    },
    {
      id: 'T2-UF04-03',
      name: 'T2-UF4: Single h1 and monotonic heading hierarchy (h1 -> h2 -> h3) on all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const levels = await page.eval(() =>
              Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'))
                .filter((el) => getComputedStyle(el).display !== 'none')
                .map((el) => Number(el.tagName[1])),
            );
            assertEq(levels.filter((l) => l === 1).length, 1, `${route}: expected exactly 1 h1`);
            assertEq(levels[0], 1, `${route}: first heading must be h1`);
            for (let i = 1; i < levels.length; i++) {
              assert(levels[i] <= levels[i - 1] + 1, `${route}: skipped heading level h${levels[i - 1]} -> h${levels[i]}`);
            }
          }
        });
      },
    },
    {
      id: 'T2-UF04-04',
      name: 'T2-UF4: Long/wrapped labels stay contained inside buttons and cards at 375px',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 375, height: 812 });
            const clipped = await page.eval(() => {
              const bad = [];
              for (const el of document.querySelectorAll('a, button, h1, h2, h3, label')) {
                const st = getComputedStyle(el);
                const r = el.getBoundingClientRect();
                if (st.display === 'none' || st.visibility === 'hidden' || r.width === 0 || el.matches('.skip-link')) continue;
                if (st.clip === 'rect(0px, 0px, 0px, 0px)' || st.clipPath === 'inset(50%)') continue;
                if (r.width <= 1 && r.height <= 1 && st.overflow === 'hidden') continue;
                if (el.closest('[data-nav-drawer]') && (r.right <= 0 || r.left >= window.innerWidth)) continue;
                if ((st.overflowX === 'hidden' || st.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 2) {
                  bad.push(el.innerText.trim().slice(0, 30));
                }
              }
              return bad;
            });
            assertEq(clipped.length, 0, `${route}@375px clipped labels: ${JSON.stringify(clipped)}`);
          }
        });
      },
    },
    {
      id: 'T2-UF04-05',
      name: 'T2-UF4: Zero generic "Learn more" CTAs and zero travel-template leftovers across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const info = await page.eval(() => ({
              text: document.body.innerText,
              ctas: Array.from(document.querySelectorAll('a, button')).map((el) => el.innerText.trim()),
            }));
            assertNotMatch(info.text, TEMPLATE_LEFTOVER_RE, `${route}: template leftover word found`);
            for (const cta of info.ctas) {
              assert(!GENERIC_CTA_RE.test(cta), `${route}: generic CTA found (${cta})`);
            }
          }
        });
      },
    },

    // ======================== UF5 ========================
    {
      id: 'T2-UF05-01',
      name: 'T2-UF5: Zero dummy names inside #client-say .testimonial-slot',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const pseudo = await getClientSayPseudoContents(page);
          assert(!pseudo.missing, 'Missing #client-say section');
          assert(pseudo.slotCount >= 2, `Expected >= 2 #client-say .testimonial-slot elements, got ${pseudo.slotCount}`);
          assertEq(
            pseudo.nonEmpty.length,
            0,
            `#client-say CSS pseudo-element non-empty content: ${JSON.stringify(pseudo.nonEmpty)}`,
          );
          const text = await page.eval(() =>
            Array.from(document.querySelectorAll('#client-say .testimonial-slot'))
              .map((s) => {
                const attrs = Array.from(s.querySelectorAll('*'))
                  .map((e) => `${e.getAttribute('aria-label') || ''} ${Array.from(e.attributes).filter((a) => a.name.startsWith('data-')).map((a) => a.value).join(' ')}`)
                  .join(' ');
                return `${s.innerText} ${s.textContent} ${attrs}`;
              })
              .join(' '),
          );
          assertNotMatch(text, DUMMY_NAME_RE, '#client-say .testimonial-slot contains dummy name');
        });
      },
    },
    {
      id: 'T2-UF05-02',
      name: 'T2-UF5: Zero placeholder/bracket/lorem tokens inside #client-say',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const pseudo = await getClientSayPseudoContents(page);
          assert(!pseudo.missing, 'Missing #client-say section');
          assertEq(
            pseudo.nonEmpty.length,
            0,
            `#client-say CSS pseudo-element non-empty content: ${JSON.stringify(pseudo.nonEmpty)}`,
          );
          const raw = await page.eval(() => {
            const sec = document.querySelector('#client-say');
            return sec ? `${sec.textContent} ${Array.from(sec.querySelectorAll('*')).map((e) => e.getAttribute('aria-label') || '').join(' ')}` : '';
          });
          assertNotMatch(raw, PLACEHOLDER_RE, '#client-say contains placeholder token');
        });
      },
    },
    {
      id: 'T2-UF05-03',
      name: 'T2-UF5: Zero dummy quote glyphs or star ratings inside #client-say',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const pseudo = await getClientSayPseudoContents(page);
          assert(!pseudo.missing, 'Missing #client-say section');
          assertEq(
            pseudo.nonEmpty.length,
            0,
            `#client-say CSS pseudo-element non-empty content: ${JSON.stringify(pseudo.nonEmpty)}`,
          );
          const data = await page.eval(() => ({
            comments: Array.from(document.querySelectorAll('#client-say .testimonial-slot__comment'))
              .map((c) => c.textContent || '')
              .join(' '),
            sec: document.querySelector('#client-say')?.textContent || '',
          }));
          assertNotMatch(data.comments, QUOTE_GLYPH_RE, '#client-say .testimonial-slot__comment contains quote glyph');
          assertNotMatch(data.sec, STAR_RATING_RE, '#client-say contains star rating');
        });
      },
    },
    {
      id: 'T2-UF05-04',
      name: 'T2-UF5: Strict word budget per slot (empty or structural label "Comment" / "Client name" only)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          await checkClientSayEmpty(page);
        });
      },
    },
    {
      id: 'T2-UF05-05',
      name: 'T2-UF5: #client-say slots remain structurally visible (>= 40px comment, >= 20px author) across all viewports',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const [w, h] of [[375, 812], [768, 1024], [1440, 900]]) {
            await page.goto(urlFor('index.html'), { width: w, height: h });
            const data = await checkClientSayEmpty(page);
            for (const s of data.slots) {
              assert(s.commentRect.height >= 40, `@${w}px comment slot height ${s.commentRect.height} < 40px`);
              assert(s.authorRect.height >= 20, `@${w}px author slot height ${s.authorRect.height} < 20px`);
            }
          }
        });
      },
    },
    {
      id: 'T2-UF05-06',
      name: 'T2-UF5: #client-say slot label typography >= 13px and contrast >= 4.5:1',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          const res = await checkContrast(page, '#client-say');
          assertEq(res.violations.length, 0, `#client-say contrast violations: ${JSON.stringify(res.violations)}`);
          assert(res.minFontSize === null || res.minFontSize >= 13, `#client-say fontSize ${res.minFontSize} < 13px`);
        });
      },
    },

    // ======================== UF6 ========================
    {
      id: 'T2-UF06-01',
      name: 'T2-UF6: Grounded regex verification for all 5 PT. Alianz core service domains',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('services.html'), { width: 1440, height: 900 });
          const text = await page.eval(() => document.querySelector('#main-content')?.innerText || '');
          assertMatch(text, /(micro\s*banking|transaction)[\s\S]*?(syariah|conventional)/i, 'Banking domain');
          assertMatch(text, /(cloud|saas|hosting)/i, 'Cloud domain');
          assertMatch(text, /(hardware|software)/i, 'IT business solutions domain');
          assertMatch(text, /(development|consulting)/i, 'Development & consulting domain');
          assertMatch(text, /(24\/7|lan|ticketing|troubleshooting)/i, '24/7 support & LAN domain');
        });
      },
    },
    {
      id: 'T2-UF06-02',
      name: 'T2-UF6: Featured #4C1D95 bento card preserves contrast & containment at 375px & 1440px',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const [w, h] of [[375, 812], [1440, 900]]) {
            await page.goto(urlFor('services.html'), { width: w, height: h });
            const hasFeat = await page.eval(() =>
              Array.from(document.querySelectorAll('#main-content *')).some(
                (el) => getComputedStyle(el).backgroundColor === 'rgb(76, 29, 149)' && el.getBoundingClientRect().height > 40,
              ),
            );
            assert(hasFeat, `services.html@${w}px missing visible #4C1D95 card`);
            const res = await checkContrast(page, '#main-content');
            assertEq(res.violations.length, 0, `services.html@${w}px contrast fail: ${JSON.stringify(res.violations.slice(0, 2))}`);
          }
        });
      },
    },
    {
      id: 'T2-UF06-03',
      name: 'T2-UF6: Zero fabricated currency pricing tokens in services.html engagement models',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('services.html'), { width: 1440, height: 900 });
          const text = await page.eval(() => document.querySelector('#main-content')?.innerText || '');
          assertNotMatch(text, /\$\s*\d+|\brp\.?\s*\d+|\bidr\s*\d+|\/\s*mo(nth)?|\/\s*yr/i, 'Fabricated pricing detected');
        });
      },
    },
    {
      id: 'T2-UF06-04',
      name: 'T2-UF6: 100% of FAQ answers are open and visible without hidden/collapsed disclosures',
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
            const hiddenAnswers = Array.from(sec.querySelectorAll('dd, p, details > *:not(summary)')).filter((el) => {
              const st = getComputedStyle(el);
              return st.display === 'none' || st.visibility === 'hidden' || el.getBoundingClientRect().height === 0;
            }).length;
            return { found: true, closedDetails, hiddenAnswers };
          });
          assert(faq.found, 'Missing FAQ section on services.html');
          assertEq(faq.closedDetails, 0, 'Found closed <details> hiding FAQ content');
          assertEq(faq.hiddenAnswers, 0, 'Found hidden/collapsed FAQ answer elements');
        });
      },
    },
    {
      id: 'T2-UF06-05',
      name: 'T2-UF6: Services capability & engagement cards wrap cleanly without overflow at 375px',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('services.html'), { width: 375, height: 812 });
          await checkNoOverflow(page, 375);
          const overlaps = await checkNoCollisions(page);
          assertEq(overlaps.length, 0, `services.html@375px overlaps: ${JSON.stringify(overlaps)}`);
        });
      },
    },

    // ======================== UF7 ========================
    {
      id: 'T2-UF07-01',
      name: 'T2-UF7: Anti-fabrication scan rejects any phone numbers or tel: links across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const scan = await scanPageAntiFabrication(page);
            for (const h of scan.hrefs) assert(!/^tel:/i.test(h), `${route}: tel: link ${h}`);
            assertNotMatch(`${scan.bodyText}\n${scan.headText}`, ANTI_FAB_PHONE_RE, `${route}: phone number`);
          }
        });
      },
    },
    {
      id: 'T2-UF07-02',
      name: 'T2-UF7: Anti-fabrication scan rejects any fake emails or mailto: links across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const scan = await scanPageAntiFabrication(page);
            for (const h of scan.hrefs) assert(!/^mailto:/i.test(h), `${route}: mailto: link ${h}`);
            assertNotMatch(`${scan.bodyText}\n${scan.headText}`, ANTI_FAB_EMAIL_RE, `${route}: email address`);
          }
        });
      },
    },
    {
      id: 'T2-UF07-03',
      name: 'T2-UF7: Copy hygiene omits street number No. 3 and postcode 12920 across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const scan = await scanPageAntiFabrication(page);
            assertNotMatch(`${scan.bodyText}\n${scan.headText}`, ANTI_FAB_STREET_RE, `${route}: street no or postcode leaked`);
          }
        });
      },
    },
    {
      id: 'T2-UF07-04',
      name: 'T2-UF7: Anti-fabrication scan rejects coordinates, tax IDs, and vanity stats across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const scan = await scanPageAntiFabrication(page);
            assertNoFabricatedContent(scan, route);
          }
        });
      },
    },
    {
      id: 'T2-UF07-05',
      name: 'T2-UF7: about.html explicitly clarifies independence from Allianz insurance',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('about.html'), { width: 1440, height: 900 });
          const text = await page.eval(() => document.querySelector('#main-content')?.innerText || '');
          assertMatch(text, /(not\s+affiliated|independent)[\s\S]{0,80}(allianz|insurance)/i, 'Missing Allianz independence clarification');
          assertNoAllianzConflation(text, 'about.html');
        });
      },
    },

    // ======================== UF8 ========================
    {
      id: 'T2-UF08-01',
      name: 'T2-UF8: Empty form submit sets aria-invalid="true" & aria-describedby visible errors',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
          await submitContactForm(page);
          await sleep(80);
          const state = await page.eval(() => {
            const form = document.querySelector('form[data-contact-form]');
            const req = Array.from(form.querySelectorAll('[required], [aria-required="true"]'));
            return req.map((el) => {
              const descId = el.getAttribute('aria-describedby') || '';
              const descText = descId
                .split(/\s+/)
                .map((id) => document.getElementById(id)?.innerText.trim() || '')
                .join(' ')
                .trim();
              return { id: el.id || el.name, invalid: el.getAttribute('aria-invalid'), descText };
            });
          });
          const statusText = await readFormStatusText(page);
          assert(!/thank|received|submitted|success/i.test(statusText), `Fake success displayed on empty submit: ${statusText}`);
          assert(state.length >= 2, 'Expected >= 2 required fields');
          for (const f of state) {
            assertEq(f.invalid, 'true', `Field ${f.id} missing aria-invalid="true" on empty submit`);
            assert(f.descText.length > 0, `Field ${f.id} missing visible aria-describedby error message`);
          }
        });
      },
    },
    {
      id: 'T2-UF08-02',
      name: 'T2-UF8: Whitespace-only input is rejected on required text fields',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
          await fillContactForm(page, {
            name: '   ',
            email: 'valid@company.co.id',
            message: '    ',
            checkConsent: true,
          });
          await submitContactForm(page);
          await sleep(80);
          const invalids = await page.eval(() =>
            document.querySelectorAll('form[data-contact-form] [aria-invalid="true"]').length,
          );
          assert(invalids >= 2, `Expected whitespace-only name/message rejected, got ${invalids} invalid`);
        });
      },
    },
    {
      id: 'T2-UF08-03',
      name: 'T2-UF8: Malformed email variants ("not-an-email", "user@", "@domain.com", "a b@test.id") rejected',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const badEmail of ['not-an-email', 'user@', '@domain.com', 'a b@test.id']) {
            await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
            await fillContactForm(page, {
              name: 'Budi Pratama',
              email: badEmail,
              message: 'Looking for enterprise cloud services.',
              checkConsent: true,
            });
            await submitContactForm(page);
            await sleep(60);
            const emailState = await page.eval(() => {
              const form = document.querySelector('form[data-contact-form]');
              const el = form.querySelector('input[type="email"], input[name*="email" i], input[id*="email" i]');
              const descId = el?.getAttribute('aria-describedby') || '';
              const descText = descId
                .split(/\s+/)
                .map((id) => document.getElementById(id)?.innerText.trim() || '')
                .join(' ')
                .trim();
              return {
                invalid: el?.getAttribute('aria-invalid'),
                descId,
                descText,
              };
            });
            assertEq(emailState.invalid, 'true', `Malformed email ${JSON.stringify(badEmail)} was accepted`);
            assert(emailState.descText.length > 0, `Malformed email ${JSON.stringify(badEmail)} missing visible aria-describedby error`);
          }
        });
      },
    },
    {
      id: 'T2-UF08-04',
      name: 'T2-UF8: Missing Message flags Message while valid Name & Email stay valid',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
          await fillContactForm(page, {
            name: 'Siti Rahma',
            email: 'siti@bisnis.co.id',
            message: '',
            checkConsent: true,
          });
          await submitContactForm(page);
          await sleep(80);
          const res = await page.eval(() => {
            const form = document.querySelector('form[data-contact-form]');
            const msg = form.querySelector('textarea');
            const email = form.querySelector('input[type="email"]');
            return {
              msgInvalid: msg?.getAttribute('aria-invalid'),
              emailInvalid: email?.getAttribute('aria-invalid'),
            };
          });
          assertEq(res.msgInvalid, 'true', 'Missing message must set aria-invalid="true"');
          assert(res.emailInvalid !== 'true', 'Valid email should not be marked invalid');
        });
      },
    },
    {
      id: 'T2-UF08-05',
      name: 'T2-UF8: Valid correction clears stale aria-invalid & error text and confirms submit',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
          await submitContactForm(page);
          await sleep(60);
          await fillContactForm(page, {
            name: 'Dian Pertiwi',
            email: 'dian@mitra.co.id',
            message: 'Requesting architecture review for core banking integration.',
            checkConsent: true,
          });
          await submitContactForm(page);
          await sleep(80);
          const invalids = await page.eval(() =>
            document.querySelectorAll('form[data-contact-form] [aria-invalid="true"]').length,
          );
          const staleErrors = await page.eval(() => {
            const form = document.querySelector('form[data-contact-form]');
            if (!form) return ['missing-form'];
            const bad = [];
            for (const el of form.querySelectorAll('[aria-describedby]')) {
              const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
              for (const id of ids) {
                const target = document.getElementById(id);
                if (!target) continue;
                const st = getComputedStyle(target);
                if (st.display === 'none' || st.visibility === 'hidden' || target.hasAttribute('hidden')) continue;
                const txt = (target.innerText || '').trim();
                if (txt.length > 0) bad.push({ id, txt });
              }
            }
            return bad;
          });
          const status = await readFormStatusText(page);
          assertEq(invalids, 0, 'Stale aria-invalid="true" persisted after valid submit');
          assertEq(
            staleErrors.length,
            0,
            `Stale aria-describedby error text persisted after valid submit: ${JSON.stringify(staleErrors)}`,
          );
          assert(status.length > 10, 'Confirmation message missing after valid recovery');
        });
      },
    },
    {
      id: 'T2-UF08-06',
      name: 'T2-UF8: Validation error messages wrap cleanly at 375px with >= 13px font and zero overlap',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('contact.html'), { width: 375, height: 812 });
          await submitContactForm(page);
          await sleep(80);
          await checkNoOverflow(page, 375);
          const overlaps = await checkNoCollisions(page);
          assertEq(overlaps.length, 0, `375px error overlaps: ${JSON.stringify(overlaps)}`);
          const res = await checkContrast(page, 'form[data-contact-form]');
          assertEq(res.violations.length, 0, `375px error contrast fails: ${JSON.stringify(res.violations)}`);
          assert(res.minFontSize === null || res.minFontSize >= 13, `375px error font < 13px (${res.minFontSize})`);
        });
      },
    },

    // ======================== UF9 ========================
    {
      id: 'T2-UF09-01',
      name: 'T2-UF9: Reduced motion keeps all scrolled sections at opacity 1 and durations <= 0.01s',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ['index.html', 'services.html']) {
            await page.goto(urlFor(route), { width: 1440, height: 900, reducedMotion: true, settleMs: 60 });
            await page.eval(() => window.scrollTo(0, document.body.scrollHeight / 2));
            await sleep(50);
            const bad = await page.eval(() => {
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
              return Array.from(
                document.querySelectorAll(
                  '#main-content section, #main-content article, #main-content [class*="card"], #main-content a, #main-content button',
                ),
              )
                .filter((el) => {
                  const st = getComputedStyle(el);
                  const dur = Math.max(
                    maxCssTimeSec(st.animationDuration),
                    maxCssTimeSec(st.transitionDuration),
                    maxCssTimeSec(st.animationDelay),
                    maxCssTimeSec(st.transitionDelay),
                  );
                  return parseFloat(st.opacity) < 1 || dur > 0.011;
                })
                .map((el) => el.tagName);
            });
            assertEq(bad.length, 0, `${route}: elements hidden or animating under reduced-motion: ${JSON.stringify(bad)}`);
          }
        });
      },
    },
    {
      id: 'T2-UF09-02',
      name: 'T2-UF9: JS-disabled mode keeps all main content visible (no opacity: 0 traps)',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.setScriptExecutionDisabled(true);
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900, settleMs: 60 });
            const hidden = await page.eval(() =>
              Array.from(document.querySelectorAll('#main-content section, #main-content h1, #main-content h2, #main-content p'))
                .filter((el) => {
                  const st = getComputedStyle(el);
                  return st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0;
                })
                .map((el) => el.tagName),
            );
            assertEq(hidden.length, 0, `${route} JS-disabled hidden content: ${JSON.stringify(hidden)}`);
          }
        });
      },
    },
    {
      id: 'T2-UF09-03',
      name: 'T2-UF9: Hover micro-interactions never trigger horizontal overflow or sibling overlap',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ['index.html', 'services.html']) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const selectors = await page.eval(() => {
              const els = Array.from(document.querySelectorAll('#main-content a, #main-content button, #main-content article')).slice(0, 6);
              return els.map((el, i) => {
                el.dataset.e2eHover = String(i);
                return `[data-e2e-hover="${i}"]`;
              });
            });
            for (const sel of selectors) {
              await page.hover(sel);
              await checkNoOverflow(page, 1440);
            }
          }
        });
      },
    },
    {
      id: 'T2-UF09-04',
      name: 'T2-UF9: Zero scroll-snap or scroll-jacking traps on html/body/main/sections',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ['index.html', 'services.html']) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const snap = await page.eval(() => {
              const snaps = Array.from(document.querySelectorAll('html, body, main, section')).map(
                (el) => getComputedStyle(el).scrollSnapType,
              );
              window.scrollTo({ top: 650, behavior: 'instant' });
              return { snaps, scrollY: window.scrollY };
            });
            assert(snap.snaps.every((s) => s === 'none'), `${route}: scroll-snap-type detected: ${JSON.stringify(snap.snaps)}`);
            assert(Math.abs(snap.scrollY - 650) <= 10, `${route}: scroll rebound/hijack detected (${snap.scrollY})`);
          }
        });
      },
    },
    {
      id: 'T2-UF09-05',
      name: 'T2-UF9: Slow 4x CPU load settles hero h1 and CTA cleanly without blocking',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.setCPUThrottling(4);
          await page.goto(urlFor('index.html'), { width: 1440, height: 900, settleMs: 120 });
          const hero = await page.eval(() => {
            const h1 = document.querySelector('#main-content h1');
            const cta = document.querySelector('#main-content section a[href*="contact.html"]');
            return {
              h1Op: h1 ? getComputedStyle(h1).opacity : '0',
              ctaPe: cta ? getComputedStyle(cta).pointerEvents : 'none',
            };
          });
          assertEq(hero.h1Op, '1', 'Hero h1 invisible under 4x CPU throttling');
          assert(hero.ctaPe !== 'none', 'Hero CTA pointer-events blocked under 4x CPU');
        });
      },
    },

    // ======================== UF10 ========================
    {
      id: 'T2-UF10-01',
      name: 'T2-UF10: Full-scroll collision check at 375x812 across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 375, height: 812 });
            const totalH = await page.eval(() => document.body.scrollHeight);
            for (let y = 0; y <= totalH; y += 600) {
              await page.eval((pos) => window.scrollTo(0, pos), y);
              await sleep(20);
              const overlaps = await checkNoCollisions(page);
              assertEq(overlaps.length, 0, `${route}@375px y=${y} overlaps: ${JSON.stringify(overlaps)}`);
            }
          }
        });
      },
    },
    {
      id: 'T2-UF10-02',
      name: 'T2-UF10: Full-scroll collision check at 768x1024 across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 768, height: 1024 });
            const totalH = await page.eval(() => document.body.scrollHeight);
            for (let y = 0; y <= totalH; y += 750) {
              await page.eval((pos) => window.scrollTo(0, pos), y);
              await sleep(20);
              const overlaps = await checkNoCollisions(page);
              assertEq(overlaps.length, 0, `${route}@768px y=${y} overlaps: ${JSON.stringify(overlaps)}`);
            }
          }
        });
      },
    },
    {
      id: 'T2-UF10-03',
      name: 'T2-UF10: Full-scroll collision check & symmetric outer gutters at 1440x900 across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const totalH = await page.eval(() => document.body.scrollHeight);
            for (let y = 0; y <= totalH; y += 800) {
              await page.eval((pos) => window.scrollTo(0, pos), y);
              await sleep(20);
              const overlaps = await checkNoCollisions(page);
              assertEq(overlaps.length, 0, `${route}@1440px y=${y} overlaps: ${JSON.stringify(overlaps)}`);
            }
            const sym = await page.eval(() => {
              const hdrInner = document.querySelector('.site-header > div');
              if (!hdrInner) return 0;
              const r = hdrInner.getBoundingClientRect();
              return Math.abs(r.left - (window.innerWidth - r.right));
            });
            assert(sym <= 4, `${route}@1440px header container horizontal asymmetry ${sym}px > 4px`);
          }
        });
      },
    },
    {
      id: 'T2-UF10-04',
      name: 'T2-UF10: Extreme narrow 320x640 width zero horizontal overflow across all 4 pages',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 320, height: 640 });
            await checkNoOverflow(page, 320);
            const overlaps = await checkNoCollisions(page);
            assertEq(overlaps.length, 0, `${route}@320px overlaps: ${JSON.stringify(overlaps)}`);
          }
        });
      },
    },
    {
      id: 'T2-UF10-05',
      name: 'T2-UF10: Fixed header scroll-margin clearance on #main-content and #client-say',
      async run() {
        await withPage(ctx.browser, async (page) => {
          for (const [w, h] of [[1440, 900], [375, 812]]) {
            await page.goto(urlFor('index.html'), { width: w, height: h });
            await page.eval(() => {
              window.location.hash = '#client-say';
            });
            await sleep(60);
            const clear = await page.eval(() => {
              const hdr = document.querySelector('.site-header')?.getBoundingClientRect();
              const target = document.querySelector('#client-say')?.getBoundingClientRect();
              return { hdrBottom: hdr?.bottom || 0, targetTop: target?.top || 0 };
            });
            assert(
              clear.targetTop >= clear.hdrBottom - 2,
              `@${w}px #client-say occluded behind fixed header (targetTop=${clear.targetTop}, hdrBottom=${clear.hdrBottom})`,
            );
          }
        });
      },
    },
    {
      id: 'T2-UF10-06',
      name: 'T2-UF10: Production dist/ parity, < 2000ms DCL, CLS <= 0.1, zero bloat',
      async run() {
        const serveDir = resolveDistServeDir(ctx.rootDir);
        const deps = checkZeroExternalDeps(ctx.rootDir);
        assert(!deps.hasNodeModules && deps.depsCount === 0 && deps.devDepsCount === 0, 'External dependencies detected');

        const srv = await startStaticServer(serveDir);
        try {
          await withPage(ctx.browser, async (page) => {
            for (const route of ROUTES) {
              await page.goto(`${srv.baseUrl}/${route}`, { width: 1440, height: 900, disableCache: true });
              const m = await page.getNavigationMetrics();
              assert(m.domContentLoadedMs < 2000, `dist/${route} DCL ${m.domContentLoadedMs}ms >= 2000ms`);
              assert(m.cls <= 0.1, `dist/${route} CLS ${m.cls} > 0.1`);
              assertEq(page.logs.localHttpErrors.length, 0, `dist/${route} HTTP errors`);
              assertEq(page.logs.pageErrors.length, 0, `dist/${route} page errors`);
            }
          });
        } finally {
          await srv.close();
        }
      },
    },
  ];
}
