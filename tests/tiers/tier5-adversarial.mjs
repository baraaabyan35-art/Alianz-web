import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';
import { withPage, sleep } from '../lib/cdp-runner.mjs';
import {
  ROUTES,
  assert,
  assertEq,
  parseCssColor,
  compositeColor,
  contrastRatio,
  checkContrast,
  inspectActiveFocusContrast,
  checkNoOverflow,
  checkNoCollisions,
  checkClientSayEmpty,
  fillContactForm,
  submitContactForm,
  readFormStatusText,
} from '../lib/assertions.mjs';

function assertFocusIndicator(info, label) {
  const olCol = parseCssColor(info.outlineColor);
  const hasOutline = info.outlineStyle !== 'none' && info.outlineWidth >= 1 && olCol && olCol.a > 0;
  const hasShadow = Boolean(info.boxShadow && info.boxShadow !== 'none');
  assert(hasOutline || hasShadow, `${label}: missing visible focus indicator on ${info.tag}#${info.id}`);
  if (hasOutline) {
    for (const bgCol of info.outsideBgs) {
      const compOl = compositeColor(olCol, bgCol);
      const ratio = contrastRatio(compOl, bgCol);
      assert(
        ratio >= 3.0,
        `${label}: focus outline contrast ${ratio.toFixed(2)} < 3.0 on ${info.tag}#${info.id}`,
      );
    }
  }
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function listFilesRecursive(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFilesRecursive(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

export function getTier5Tests(ctx) {
  const urlFor = (route) => `${ctx.baseUrl}/${route}`;

  return [
    {
      id: 'T5-ADV-01',
      name: 'T5-ADV-01: Mobile drawer focus trap / inert, 767->768 breakpoint resize, and same-frame double-toggle',
      async run() {
        await withPage(ctx.browser, async (page) => {
          await page.goto(urlFor('index.html'), { width: 375, height: 812 });
          await page.click('[data-nav-toggle]');
          await sleep(240);

          const openInert = await page.eval(() => ({
            mainInert: Boolean(document.querySelector('main')?.inert),
            footerInert: Boolean(document.querySelector('footer')?.inert),
            drawerHidden: Boolean(document.querySelector('[data-nav-drawer]')?.hidden),
          }));
          assert(!openInert.drawerHidden, 'Drawer should be open');
          assert(openInert.mainInert && openInert.footerInert, 'main and footer must be inert when drawer is open');

          // Focus toggle then Tab 12 times: focus must stay trapped between toggle and drawer links
          await page.eval(() => document.querySelector('[data-nav-toggle]')?.focus());
          const visited = new Set();
          for (let i = 0; i < 12; i++) {
            await page.pressKey('Tab', 'Tab', 9);
            const step = await page.eval(() => {
              const ae = document.activeElement;
              return {
                isBody: ae === document.body,
                isToggle: Boolean(ae?.matches('[data-nav-toggle]')),
                inDrawer: Boolean(ae?.closest('[data-nav-drawer]')),
                inMain: Boolean(ae?.closest('main')),
                inFooter: Boolean(ae?.closest('footer')),
                id: `${ae?.tagName}:${ae?.className || ''}:${ae?.getAttribute('href') || ''}`,
              };
            });
            assert(!step.isBody && !step.inMain && !step.inFooter, `Tab ${i + 1} escaped drawer: ${JSON.stringify(step)}`);
            assert(step.isToggle || step.inDrawer, `Tab ${i + 1} focused element outside trap: ${JSON.stringify(step)}`);
            visited.add(step.id);
          }
          assert(visited.size >= 6, `Expected Tab trap to cycle through toggle + 5 drawer items, saw ${visited.size}`);

          // Shift+Tab from toggle must wrap cleanly to last focusable inside drawer
          await page.eval(() => document.querySelector('[data-nav-toggle]')?.focus());
          await page.pressKey('Tab', 'Tab', 9, 8);
          const shiftTab1 = await page.eval(() => {
            const ae = document.activeElement;
            return {
              inDrawer: Boolean(ae?.closest('[data-nav-drawer]')),
              isLastCta: Boolean(ae?.matches('.nav-drawer__cta')),
            };
          });
          assert(shiftTab1.inDrawer && shiftTab1.isLastCta, `Shift+Tab trap wrap failed: ${JSON.stringify(shiftTab1)}`);

          await page.pressKey('Tab', 'Tab', 9, 8);
          const shiftTab2 = await page.eval(() => ({
            inDrawer: Boolean(document.activeElement?.closest('[data-nav-drawer]')),
            isLink: Boolean(document.activeElement?.matches('.nav-drawer__link')),
          }));
          assert(shiftTab2.inDrawer && shiftTab2.isLink, `Second Shift+Tab escaped drawer: ${JSON.stringify(shiftTab2)}`);

          // Breakpoint resize 767 -> 768 while drawer is open
          await page.setViewport(767, 812);
          await sleep(60);
          const at767 = await page.eval(() => ({
            hidden: Boolean(document.querySelector('[data-nav-drawer]')?.hidden),
            mainInert: Boolean(document.querySelector('main')?.inert),
          }));
          assert(!at767.hidden && at767.mainInert, `Drawer closed prematurely at 767px: ${JSON.stringify(at767)}`);

          await page.setViewport(768, 1024);
          await sleep(100);
          const at768 = await page.eval(() => ({
            hidden: Boolean(document.querySelector('[data-nav-drawer]')?.hidden),
            expanded: document.querySelector('[data-nav-toggle]')?.getAttribute('aria-expanded'),
            locked: document.body.classList.contains('nav-locked'),
            mainInert: Boolean(document.querySelector('main')?.inert),
            footerInert: Boolean(document.querySelector('footer')?.inert),
            navWidth: document.querySelector('nav[aria-label="Primary"]')?.getBoundingClientRect().width || 0,
          }));
          assert(at768.hidden && at768.expanded === 'false', `Drawer remained open at 768px: ${JSON.stringify(at768)}`);
          assert(!at768.locked && !at768.mainInert && !at768.footerInert, `Lock/inert stuck at 768px: ${JSON.stringify(at768)}`);
          assert(at768.navWidth > 100, 'Desktop primary nav not visible at 768px');

          // Same-frame double-toggle and triple-toggle rAF race checks at 375x812
          await page.setViewport(375, 812);
          await sleep(60);
          await page.eval(() => {
            const btn = document.querySelector('[data-nav-toggle]');
            btn.click();
            btn.click();
          });
          await sleep(80);
          const afterDouble = await page.eval(() => {
            const drawer = document.querySelector('[data-nav-drawer]');
            return {
              hidden: drawer.hidden,
              hasIsOpen: drawer.classList.contains('is-open'),
              expanded: document.querySelector('[data-nav-toggle]')?.getAttribute('aria-expanded'),
              mainInert: Boolean(document.querySelector('main')?.inert),
              locked: document.body.classList.contains('nav-locked'),
            };
          });
          assert(
            afterDouble.hidden && !afterDouble.hasIsOpen && afterDouble.expanded === 'false' && !afterDouble.mainInert && !afterDouble.locked,
            `Same-frame double-toggle left inconsistent state: ${JSON.stringify(afterDouble)}`,
          );

          await page.eval(() => {
            const btn = document.querySelector('[data-nav-toggle]');
            btn.click();
            btn.click();
            btn.click();
          });
          await sleep(80);
          const afterTriple = await page.eval(() => {
            const drawer = document.querySelector('[data-nav-drawer]');
            return {
              hidden: drawer.hidden,
              hasIsOpen: drawer.classList.contains('is-open'),
              expanded: document.querySelector('[data-nav-toggle]')?.getAttribute('aria-expanded'),
              mainInert: Boolean(document.querySelector('main')?.inert),
            };
          });
          assert(
            !afterTriple.hidden && afterTriple.hasIsOpen && afterTriple.expanded === 'true' && afterTriple.mainInert,
            `Same-frame triple-toggle left inconsistent state: ${JSON.stringify(afterTriple)}`,
          );
        });
      },
    },
    {
      id: 'T5-ADV-02',
      name: 'T5-ADV-02: Exhaustive :focus-visible >= 3.0:1, :hover >= 4.5:1 contrast & non-occlusion across all pages & drawer',
      async run() {
        await withPage(ctx.browser, async (page) => {
          // 1. Exhaustive Tab sweep across all 4 routes at 1440x900
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            let firstKey = null;
            let checked = 0;
            for (let i = 0; i < 45; i++) {
              await page.pressKey('Tab', 'Tab', 9);
              const info = await inspectActiveFocusContrast(page);
              if (!info) continue;
              const key = `${info.tag}:${info.id}:${info.inHeader}:${info.inForm}`;
              if (firstKey === null) firstKey = key;
              else if (checked >= 5 && key === firstKey) break;

              const isSkip = await page.eval(() => Boolean(document.activeElement?.matches('.skip-link')));
              if (isSkip) {
                const hdrBg = await page.eval(() => {
                  const hdr = document.querySelector('.site-header');
                  return hdr ? getComputedStyle(hdr).backgroundColor : '';
                });
                const hdrCol = parseCssColor(hdrBg);
                if (hdrCol) info.outsideBgs = [hdrCol];
              }
              assertFocusIndicator(info, `${route}@1440px step ${i + 1}`);

              const occ = await page.eval(() => {
                const ae = document.activeElement;
                const hdr = document.querySelector('.site-header')?.getBoundingClientRect();
                if (!ae || !hdr || ae.closest('.site-header') || ae.matches('.skip-link')) return { skip: true };
                const r = ae.getBoundingClientRect();
                return { skip: false, top: r.top, bottom: r.bottom, hdrBottom: hdr.bottom };
              });
              if (!occ.skip) {
                assert(
                  occ.bottom > 0 && occ.top >= occ.hdrBottom - 2,
                  `${route}: focused ${info.tag}#${info.id} occluded under header (top=${occ.top}, hdrBottom=${occ.hdrBottom})`,
                );
              }
              checked++;
            }
            assert(checked >= 5, `${route}: expected >= 5 Tab stops, checked ${checked}`);
          }

          // 2. Drawer focus contrast at 375x812
          await page.goto(urlFor('index.html'), { width: 375, height: 812 });
          await page.click('[data-nav-toggle]');
          await sleep(240);
          await page.eval(() => document.querySelector('[data-nav-toggle]')?.focus());
          let drawerChecked = 0;
          for (let i = 0; i < 6; i++) {
            await page.pressKey('Tab', 'Tab', 9);
            const info = await inspectActiveFocusContrast(page);
            if (info) {
              assertFocusIndicator(info, `drawer@375px step ${i + 1}`);
              drawerChecked++;
            }
          }
          assert(drawerChecked >= 5, `Expected >= 5 drawer focus checks, got ${drawerChecked}`);

          // 3. :hover contrast across button/link/card variants
          const hoverTargets = [
            { route: 'index.html', sel: '.site-nav__link:not([aria-current="page"])' },
            { route: 'index.html', sel: '.site-header__cta' },
            { route: 'index.html', sel: '.hero .btn--primary' },
            { route: 'index.html', sel: '.hero .btn--secondary' },
            { route: 'index.html', sel: '.link-underline' },
            { route: 'index.html', sel: '.site-footer__link' },
            { route: 'services.html', sel: '.bento-card--featured .bento-card__link' },
            { route: 'services.html', sel: '.bento-card:not(.bento-card--featured) .bento-card__link' },
            { route: 'services.html', sel: '.tier-card:not(.tier-card--featured) .btn--secondary' },
            { route: 'services.html', sel: '.tier-card--featured .btn--primary' },
            { route: 'contact.html', sel: 'form[data-contact-form] button[type="submit"]' },
          ];
          let currentRoute = null;
          for (const item of hoverTargets) {
            if (currentRoute !== item.route) {
              await page.goto(urlFor(item.route), { width: 1440, height: 900 });
              currentRoute = item.route;
            }
            await page.hover(item.sel);
            const hc = await checkContrast(page);
            assertEq(
              hc.violations.length,
              0,
              `${item.route} hover(${item.sel}) contrast violations: ${JSON.stringify(hc.violations.slice(0, 2))}`,
            );
          }
        });
      },
    },
    {
      id: 'T5-ADV-03',
      name: 'T5-ADV-03: Fragment clearances, 13-viewport sweep (320-1440) with media collisions, and WCAG 1.4.12 text-spacing',
      async run() {
        await withPage(ctx.browser, async (page) => {
          // 1. Fragment anchor clearances across 1440px and 375px
          const fragments = [
            'index.html#client-say',
            'services.html#banking',
            'services.html#cloud',
            'services.html#solutions',
            'services.html#consulting',
            'services.html#support',
            'services.html#engagement',
            'services.html#faq',
            'contact.html#inquiry-form',
          ];
          let lastRoute = '';
          for (const [w, h] of [[1440, 900], [375, 812]]) {
            for (const fragUrl of fragments) {
              const [fragRoute, fragId] = fragUrl.split('#');
              if (lastRoute === fragRoute) {
                await page.goto('about:blank', { settleMs: 10 });
              }
              await page.goto(urlFor(fragUrl), { width: w, height: h, settleMs: 100 });
              lastRoute = fragRoute;
              const clear = await page.eval((id) => {
                const hdr = document.querySelector('.site-header')?.getBoundingClientRect();
                const target = document.getElementById(id)?.getBoundingClientRect();
                return {
                  hasTarget: Boolean(target),
                  hdrBottom: hdr?.bottom || 0,
                  top: target?.top ?? -999,
                };
              }, fragId);
              assert(clear.hasTarget, `Missing fragment target #${fragId} on ${fragUrl}`);
              assert(
                clear.top >= clear.hdrBottom - 2,
                `${fragUrl}@${w}px occluded by header (top=${clear.top}, hdrBottom=${clear.hdrBottom})`,
              );
            }
          }

          // 2. 13-viewport responsive sweep across all 4 routes (with media-to-text collision detection)
          const widths = [320, 360, 375, 480, 639, 640, 767, 768, 1023, 1024, 1200, 1280, 1440];
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 320, height: 900 });
            for (const w of widths) {
              await page.setViewport(w, 900);
              await sleep(25);
              await checkNoOverflow(page, w);
              const overlaps = await checkNoCollisions(page);
              assertEq(overlaps.length, 0, `${route}@${w}px collisions: ${JSON.stringify(overlaps.slice(0, 3))}`);
            }
          }

          // 3. WCAG 1.4.12 Text Spacing stress check across all 4 routes at 1440px and 375px
          for (const [w, h] of [[1440, 900], [375, 812]]) {
            for (const route of ROUTES) {
              await page.goto(urlFor(route), { width: w, height: h });
              await page.eval(() => {
                const style = document.createElement('style');
                style.textContent =
                  '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important} p{margin-bottom:2em!important}';
                document.head.appendChild(style);
              });
              await sleep(40);
              await checkNoOverflow(page, w);
              const overlaps = await checkNoCollisions(page);
              assertEq(overlaps.length, 0, `${route}@${w}px WCAG 1.4.12 collisions: ${JSON.stringify(overlaps.slice(0, 3))}`);
            }
          }
        });
      },
    },
    {
      id: 'T5-ADV-04',
      name: 'T5-ADV-04: JS-disabled native validation, strict email dots, single-field boundaries, and post-success empty resubmit',
      async run() {
        await withPage(ctx.browser, async (page) => {
          // Phase A: JS-disabled native constraint validation
          await page.setScriptExecutionDisabled(true);
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900, settleMs: 60 });
          const noJsForm = await page.eval(() => {
            const form = document.querySelector('form[data-contact-form]');
            const btn = form?.querySelector('button[type="submit"]');
            if (btn) btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            const r = btn?.getBoundingClientRect();
            return {
              hasNovalidateAttr: Boolean(form?.hasAttribute('novalidate')),
              validWhenEmpty: form ? form.checkValidity() : true,
              btnX: r ? r.left + r.width / 2 : 0,
              btnY: r ? r.top + r.height / 2 : 0,
            };
          });
          assert(!noJsForm.hasNovalidateAttr, 'contact.html must not hardcode novalidate attribute');
          assert(!noJsForm.validWhenEmpty, 'Empty form should fail native HTML5 checkValidity() when JS is disabled');
          await page.mouseClickAt(noJsForm.btnX, noJsForm.btnY);
          await sleep(120);
          const urlAfterNoJsSubmit = await page.getUrl();
          assert(
            urlAfterNoJsSubmit.endsWith('/contact.html') && !urlAfterNoJsSubmit.includes('?'),
            `JS-disabled empty submit bypassed native validation: ${urlAfterNoJsSubmit}`,
          );

          // Phase B: JS-enabled adversarial email & single-field boundaries
          await page.setScriptExecutionDisabled(false);
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
          const jsNoValidate = await page.eval(() => Boolean(document.querySelector('form[data-contact-form]')?.noValidate));
          assert(jsNoValidate, 'scripts/contact-form.js did not set form.noValidate = true progressively');

          for (const badEmail of ['user@domain..com', 'user@.domain.com', 'user@domain.com.', 'user@domain.c']) {
            await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
            await fillContactForm(page, {
              name: 'Siti Aminah',
              email: badEmail,
              message: 'Evaluating enterprise software and 24/7 support.',
            });
            await submitContactForm(page);
            await sleep(40);
            const emailRes = await page.eval(() => ({
              invalid: document.querySelector('input[name="email"]')?.getAttribute('aria-invalid'),
              errText: document.querySelector('#contact-email-error')?.textContent?.trim() || '',
              errHidden: Boolean(document.querySelector('#contact-email-error')?.hidden),
            }));
            assertEq(emailRes.invalid, 'true', `Email "${badEmail}" should be rejected`);
            assert(!emailRes.errHidden && emailRes.errText.length > 0, `Missing visible email error for "${badEmail}"`);
          }

          // Single-field exact boundary isolation
          const boundaryCases = [
            { label: 'name 1-char', data: { name: 'A', email: 'valid@company.co.id', serviceIndex: 0, message: 'Valid inquiry text 123.' }, expected: ['name'] },
            { label: 'message 9-char', data: { name: 'Valid User', email: 'valid@company.co.id', serviceIndex: 0, message: '123456789' }, expected: ['message'] },
            { label: 'empty service', data: { name: 'Valid User', email: 'valid@company.co.id', serviceIndex: null, message: 'Valid inquiry text 123.' }, expected: ['service'] },
          ];
          for (const bc of boundaryCases) {
            await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
            await fillContactForm(page, bc.data);
            await submitContactForm(page);
            await sleep(40);
            const invalids = await page.eval(() =>
              Array.from(document.querySelectorAll('form[data-contact-form] [aria-invalid="true"]')).map((el) =>
                el.getAttribute('name'),
              ),
            );
            assertEq(
              JSON.stringify(invalids),
              JSON.stringify(bc.expected),
              `Single-field boundary "${bc.label}" flagged unexpected fields`,
            );
          }

          // Post-success empty resubmit recovery
          await page.goto(urlFor('contact.html'), { width: 1440, height: 900 });
          await fillContactForm(page, {
            name: 'Rina Kusuma',
            email: 'rina@korporat.co.id',
            serviceIndex: 1,
            message: 'Requesting core banking integration assessment.',
          });
          await submitContactForm(page);
          await sleep(60);
          const successState = await page.eval(() => {
            const st = document.querySelector('[data-form-status]');
            return {
              hasSuccess: Boolean(st?.classList.contains('form-status--success')),
              hasError: Boolean(st?.classList.contains('form-status--error')),
            };
          });
          assert(successState.hasSuccess && !successState.hasError, 'Initial valid submission did not succeed');

          // Immediately resubmit reset empty form
          await submitContactForm(page);
          await sleep(60);
          const statusAfterEmpty = await readFormStatusText(page);
          const afterEmptyResubmit = await page.eval(() => {
            const st = document.querySelector('[data-form-status]');
            return {
              hasSuccess: Boolean(st?.classList.contains('form-status--success')),
              hasError: Boolean(st?.classList.contains('form-status--error')),
              invalidCount: document.querySelectorAll('form[data-contact-form] [aria-invalid="true"]').length,
            };
          });
          assert(
            afterEmptyResubmit.hasError && !afterEmptyResubmit.hasSuccess && afterEmptyResubmit.invalidCount === 4,
            `Post-success empty resubmit did not recover to error state: ${JSON.stringify(afterEmptyResubmit)}`,
          );
          assert(/4\s+highlighted\s+fields/i.test(statusAfterEmpty), `Unexpected status text: ${statusAfterEmpty}`);
        });
      },
    },
    {
      id: 'T5-ADV-05',
      name: 'T5-ADV-05: Isolated build fault rejection, dist/ SHA-256 parity, HTML/security hygiene & #client-say/collision guards',
      async run() {
        const repoRoot = fs.existsSync(path.join(ctx.rootDir, 'scripts', 'build.mjs'))
          ? ctx.rootDir
          : path.resolve(import.meta.dirname, '..', '..');
        const buildScript = path.join(repoRoot, 'scripts', 'build.mjs');
        assert(fs.existsSync(buildScript), `Missing scripts/build.mjs in ${repoRoot}`);

        // 1. Negative scripts/build.mjs fault injection in isolated os.tmpdir() copy
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alianz-t5-build-'));
        try {
          for (const f of ['index.html', 'services.html', 'about.html', 'contact.html', 'package.json']) {
            fs.copyFileSync(path.join(repoRoot, f), path.join(tmpDir, f));
          }
          for (const dir of ['styles', 'scripts', 'assets']) {
            fs.cpSync(path.join(repoRoot, dir), path.join(tmpDir, dir), { recursive: true });
          }

          // Baseline build in isolated temp copy must pass
          execFileSync(process.execPath, [path.join(tmpDir, 'scripts', 'build.mjs')], {
            cwd: tmpDir,
            stdio: 'pipe',
          });

          // Fault A: broken CSS url()
          const baseCssPath = path.join(tmpDir, 'styles', 'base.css');
          const origBaseCss = fs.readFileSync(baseCssPath, 'utf8');
          fs.writeFileSync(baseCssPath, origBaseCss.replace('geist-sans.woff2', 'nonexistent-font.woff2'));
          const faultCss = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: tmpDir, encoding: 'utf8' });
          assert(faultCss.status !== 0, 'build.mjs must fail non-zero on broken CSS url()');
          fs.writeFileSync(baseCssPath, origBaseCss);

          // Fault B: broken HTML #fragment anchor
          const idxPath = path.join(tmpDir, 'index.html');
          const origIdx = fs.readFileSync(idxPath, 'utf8');
          fs.writeFileSync(idxPath, origIdx.replace('services.html#banking', 'services.html#nonexistent-anchor'));
          const faultFrag = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: tmpDir, encoding: 'utf8' });
          assert(faultFrag.status !== 0, 'build.mjs must fail non-zero on broken HTML #fragment anchor');
          fs.writeFileSync(idxPath, origIdx);

          // Fault C: invalid syntax in extra JS file under scripts/
          const extraJsPath = path.join(tmpDir, 'scripts', 'extra.js');
          fs.writeFileSync(extraJsPath, 'const broken = (;\n');
          const faultJs = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: tmpDir, encoding: 'utf8' });
          assert(faultJs.status !== 0, 'build.mjs must fail non-zero on syntax-broken extra JS file under scripts/');
          fs.rmSync(extraJsPath, { force: true });
        } finally {
          fs.rmSync(tmpDir, { recursive: true, force: true });
          assert(!fs.existsSync(tmpDir), `Failed to delete temp build dir: ${tmpDir}`);
        }

        // 2. dist/ SHA-256 parity check
        const distDir = path.join(repoRoot, 'dist');
        assert(fs.existsSync(distDir), `Missing dist/ directory at ${distDir}`);
        const expectedFiles = [
          ...['index.html', 'services.html', 'about.html', 'contact.html'].map((f) => ({
            rel: f,
            src: path.join(repoRoot, f),
          })),
          ...['styles', 'scripts', 'assets'].flatMap((dir) =>
            listFilesRecursive(path.join(repoRoot, dir))
              .filter((full) => full !== buildScript)
              .map((full) => ({
                rel: path.relative(repoRoot, full).replace(/\\/g, '/'),
                src: full,
              })),
          ),
        ];
        const actualDistFiles = listFilesRecursive(distDir)
          .map((full) => path.relative(distDir, full).replace(/\\/g, '/'))
          .sort();
        const expectedRels = expectedFiles.map((e) => e.rel).sort();
        assertEq(
          JSON.stringify(actualDistFiles),
          JSON.stringify(expectedRels),
          'dist/ file list diverges from source files',
        );
        for (const item of expectedFiles) {
          const distFile = path.join(distDir, item.rel);
          assertEq(sha256File(distFile), sha256File(item.src), `dist/${item.rel} SHA-256 parity mismatch`);
        }

        // 3. HTML/Security hygiene + #client-say sibling guard + media collision guard
        await withPage(ctx.browser, async (page) => {
          for (const route of ROUTES) {
            await page.goto(urlFor(route), { width: 1440, height: 900 });
            const hygiene = await page.eval(() => {
              const unsafeTargets = Array.from(document.querySelectorAll('a[target="_blank"]')).filter((a) => {
                const rel = (a.getAttribute('rel') || '').toLowerCase();
                return !rel.includes('noopener') && !rel.includes('noreferrer');
              }).length;
              const inlineScripts = Array.from(document.querySelectorAll('script')).filter(
                (s) => !s.hasAttribute('src'),
              ).length;
              const inlineStyles = document.querySelectorAll('[style]').length;
              const positiveTabindex = Array.from(document.querySelectorAll('[tabindex]')).filter(
                (el) => parseInt(el.getAttribute('tabindex') || '0', 10) > 0,
              ).length;
              const idCounts = new Map();
              for (const el of document.querySelectorAll('[id]')) {
                const id = el.getAttribute('id');
                idCounts.set(id, (idCounts.get(id) || 0) + 1);
              }
              const duplicateIds = Array.from(idCounts.entries())
                .filter(([, count]) => count > 1)
                .map(([id]) => id);
              return { unsafeTargets, inlineScripts, inlineStyles, positiveTabindex, duplicateIds };
            });
            assertEq(hygiene.unsafeTargets, 0, `${route}: target="_blank" without rel=noopener/noreferrer`);
            assertEq(hygiene.inlineScripts, 0, `${route}: inline <script> detected`);
            assertEq(hygiene.inlineStyles, 0, `${route}: inline style attribute detected`);
            assertEq(hygiene.positiveTabindex, 0, `${route}: tabindex > 0 detected`);
            assertEq(hygiene.duplicateIds.length, 0, `${route}: duplicate IDs: ${JSON.stringify(hygiene.duplicateIds)}`);
          }

          // Verify tightened checkClientSayEmpty catches unlisted sibling text inside #client-say (in-memory only)
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          await page.eval(() => {
            const slot = document.querySelector('#client-say .testimonial-slot');
            const p = document.createElement('p');
            p.className = 'testimonial-extra';
            p.textContent = 'PT Nusantara Bank deployed our ledger across 14 regional branches.';
            slot.appendChild(p);
          });
          let caughtSibling = false;
          try {
            await checkClientSayEmpty(page);
          } catch {
            caughtSibling = true;
          }
          assert(caughtSibling, 'checkClientSayEmpty failed to reject non-structural sibling text in #client-say');

          // Verify tightened checkNoCollisions catches overlapping <svg> over <h1> (in-memory only)
          await page.goto(urlFor('index.html'), { width: 1440, height: 900 });
          await page.eval(() => {
            const h1 = document.querySelector('h1');
            const r = h1.getBoundingClientRect();
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('width', '120');
            svg.setAttribute('height', '60');
            svg.style.position = 'fixed';
            svg.style.left = `${Math.round(r.left + 10)}px`;
            svg.style.top = `${Math.round(r.top + 10)}px`;
            svg.style.zIndex = '99';
            document.body.appendChild(svg);
          });
          const mediaOverlaps = await checkNoCollisions(page);
          assert(mediaOverlaps.length > 0, 'checkNoCollisions failed to detect visible <svg> overlapping <h1>');
        });
      },
    },
  ];
}
