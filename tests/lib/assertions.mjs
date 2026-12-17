import fs from 'node:fs';
import path from 'node:path';

export const ROUTES = ['index.html', 'services.html', 'about.html', 'contact.html'];

export const DUMMY_NAME_RE =
  /\b(john\s+doe|jane\s+doe|jane\s+smith|alice|bob|sarah|michael|budi|andi|acme|example\s+corp|pt\.?\s*contoh|lorem\s+corp|ceo|cto|founder|director)\b/i;

export const PLACEHOLDER_RE =
  /lorem|ipsum|placeholder|sample|dummy|\btbd\b|to\s+be\s+added|coming\s+soon|your\s+(name|comment)|\[[^\]]+\]|<[^>]+>|\bxxx\b/i;

export const QUOTE_GLYPH_RE = /["“”«»]/;
export const STAR_RATING_RE = /[★☆]|5\s*\/\s*5/;

export const ANTI_FAB_PHONE_RE =
  /\+62[\s-]?\d|\(021\)|\b021[\s-]?\d{3}[\s-]?\d{3,}\b|\b08\d{2}[\s-]?\d{3,4}[\s-]?\d{3,4}\b|555-01\d{2}|\+\d{1,3}[\s-]?\d{3}[\s-]?\d{3,}/;
export const ANTI_FAB_EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
export const ANTI_FAB_STREET_RE = /\bno\.?\s*3\b|\brt\.?\s*5\s*\/\s*rw\.?\s*4\b|\b12920\b/i;
export const ANTI_FAB_COORDS_RE = /-6\.\d{3,}\s*,\s*106\.\d{3,}/;
export const ANTI_FAB_TAX_RE = /\b(npwp|siup|nib|vat)\b[^.\n]{0,20}\d{4,}/i;
export const ANTI_FAB_STATS_RE = /\b(500\+|1000\+|99\.99%)\s+(clients|customers|awards)/i;
export const ALLIANZ_CONFLATION_RE =
  /\ballianz\s+insurance\s+(?:partner|group|subsidiary|affiliate|division|branch|company)\b|\b(?:partner|subsidiary|affiliate|part)\s+of\s+allianz\s+insurance\b/i;

export const TEMPLATE_LEFTOVER_RE = /\b(AirLume|boarding\s+pass|passenger|flight|hotel)\b|\bTRAVEL\b/;
export const GENERIC_CTA_RE = /^(learn more|read more|click here|discover)$/i;
export const CONTACT_SUBMIT_SELECTOR =
  'button[type="submit"], input[type="submit"], button:not([type="button"]):not([type="reset"])';

export function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

export function assertEq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || 'Expected equal'}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

export function assertMatch(str, regex, msg) {
  if (!regex.test(String(str ?? ''))) {
    throw new Error(`${msg || 'Regex mismatch'}: ${regex} did not match ${JSON.stringify(String(str ?? '').slice(0, 180))}`);
  }
}

export function assertNotMatch(str, regex, msg) {
  const m = String(str ?? '').match(regex);
  if (m) {
    throw new Error(`${msg || 'Unexpected match'}: matched ${JSON.stringify(m[0])} for ${regex}`);
  }
}

export function parseCssColor(str) {
  if (!str) return null;
  const s = String(str).trim().toLowerCase();
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (s.startsWith('#')) {
    let hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      hex = hex.split('').map((c) => c + c).join('');
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }
  }
  const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/);
  if (!m) return null;
  let a = 1;
  if (m[4] !== undefined) {
    a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  }
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
}

export function compositeColor(fg, bg) {
  const a = fg.a ?? 1;
  if (a >= 0.999) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
  const ba = bg.a ?? 1;
  const outA = a + ba * (1 - a);
  if (outA <= 0) return { r: 255, g: 255, b: 255, a: 1 };
  return {
    r: (fg.r * a + bg.r * ba * (1 - a)) / outA,
    g: (fg.g * a + bg.g * ba * (1 - a)) / outA,
    b: (fg.b * a + bg.b * ba * (1 - a)) / outA,
    a: outA,
  };
}

export function relativeLuminance({ r, g, b }) {
  const toLin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export async function checkContrast(page, selectorScope = null) {
  return page.eval((scopeSel) => {
    function parseCol(str) {
      if (!str) return null;
      const s = String(str).trim().toLowerCase();
      if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
      const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/);
      if (!m) return null;
      let a = 1;
      if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
    }
    function comp(fg, bg) {
      const a = fg.a ?? 1;
      if (a >= 0.999) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
      const ba = bg.a ?? 1;
      const outA = a + ba * (1 - a);
      if (outA <= 0) return { r: 255, g: 255, b: 255, a: 1 };
      return {
        r: (fg.r * a + bg.r * ba * (1 - a)) / outA,
        g: (fg.g * a + bg.g * ba * (1 - a)) / outA,
        b: (fg.b * a + bg.b * ba * (1 - a)) / outA,
        a: outA,
      };
    }
    function lum({ r, g, b }) {
      const lin = (c) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    }
    function ratio(c1, c2) {
      const l1 = lum(c1);
      const l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    function isHidden(el) {
      let cur = el;
      while (cur && cur.nodeType === 1) {
        if (cur.hasAttribute('hidden') || cur.getAttribute('aria-hidden') === 'true') return true;
        const st = getComputedStyle(cur);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return true;
        if (st.clip === 'rect(0px, 0px, 0px, 0px)' || st.clipPath === 'inset(50%)') return true;
        const r = cur.getBoundingClientRect();
        if (r.width <= 1 && r.height <= 1 && st.overflow === 'hidden') return true;
        if (
          cur.matches('[data-nav-drawer]') &&
          (r.width === 0 || r.height === 0 || r.right <= 0 || r.left >= window.innerWidth || r.bottom <= 0 || r.top >= window.innerHeight)
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return true;
      if (r.right <= 0 || r.left >= window.innerWidth) return true;
      return false;
    }
    function resolveBgs(el) {
      const chain = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        chain.push(cur);
        cur = cur.parentElement;
      }
      chain.reverse();
      let bgs = [{ r: 255, g: 255, b: 255, a: 1 }];
      for (const node of chain) {
        const st = getComputedStyle(node);
        const col = parseCol(st.backgroundColor);
        if (col && col.a > 0) {
          bgs = bgs.map((b) => comp(col, b));
        }
        if (st.backgroundImage && st.backgroundImage.includes('gradient')) {
          const matches = st.backgroundImage.match(
            /rgba?\(\s*[\d.]+\s*[,\s]\s*[\d.]+\s*[,\s]\s*[\d.]+(?:\s*[,/]\s*[\d.]+%?)?\s*\)/g,
          );
          if (matches && matches.length > 0) {
            const stopCols = [];
            for (const m of matches) {
              const gcol = parseCol(m);
              if (gcol && gcol.a > 0) stopCols.push(gcol);
            }
            if (stopCols.length > 0) {
              const next = [];
              for (const b of bgs) {
                for (const gcol of stopCols) {
                  next.push(comp(gcol, b));
                }
              }
              const seen = new Set();
              bgs = [];
              for (const c of next) {
                const key = `${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)}`;
                if (!seen.has(key)) {
                  seen.add(key);
                  bgs.push(c);
                }
              }
            }
          }
        }
      }
      return bgs;
    }

    const root = scopeSel ? document.querySelector(scopeSel) : document.body;
    if (!root) return { totalChecked: 0, violations: [{ reason: `Scope not found: ${scopeSel}` }], minNormalRatio: 0, minLargeRatio: 0, minFontSize: 0 };

    const candidates = root.querySelectorAll(
      'h1,h2,h3,h4,h5,h6,p,a,button,label,li,span,dt,dd,th,td,strong,em,small,input,textarea,select,div',
    );
    const violations = [];
    let totalChecked = 0;
    let minNormalRatio = Infinity;
    let minLargeRatio = Infinity;
    let minFontSize = Infinity;

    for (const el of candidates) {
      const isControl = el.matches('input,textarea,select');
      const hasDirectText = Array.from(el.childNodes).some(
        (n) => n.nodeType === 3 && n.textContent.trim().length > 0,
      );
      if (!hasDirectText && !isControl) continue;
      if (isHidden(el)) continue;

      const st = getComputedStyle(el);
      const fontSize = parseFloat(st.fontSize) || 0;
      const fontWeight = parseInt(st.fontWeight, 10) || 400;
      if (fontSize > 0 && fontSize < minFontSize) minFontSize = fontSize;

      const bgs = resolveBgs(el);
      const fgRaw = parseCol(st.color) || { r: 0, g: 0, b: 0, a: 1 };
      let r = Infinity;
      let worstBg = bgs[0];
      for (const bg of bgs) {
        const fg = comp(fgRaw, bg);
        const cr = ratio(fg, bg);
        if (cr < r) {
          r = cr;
          worstBg = bg;
        }
      }
      const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
      const required = isLarge ? 3.0 : 4.5;

      totalChecked++;
      if (isLarge) {
        if (r < minLargeRatio) minLargeRatio = r;
      } else {
        if (r < minNormalRatio) minNormalRatio = r;
      }

      if (r < required) {
        violations.push({
          tag: el.tagName.toLowerCase(),
          text: (el.innerText || el.value || el.getAttribute('placeholder') || '').trim().slice(0, 60),
          fontSize,
          fontWeight,
          isLarge,
          ratio: Number(r.toFixed(2)),
          required,
          fg: st.color,
          bg: `rgb(${Math.round(worstBg.r)}, ${Math.round(worstBg.g)}, ${Math.round(worstBg.b)})`,
        });
      }
    }

    return {
      totalChecked,
      violations,
      minNormalRatio: minNormalRatio === Infinity ? null : Number(minNormalRatio.toFixed(2)),
      minLargeRatio: minLargeRatio === Infinity ? null : Number(minLargeRatio.toFixed(2)),
      minFontSize: minFontSize === Infinity ? null : Number(minFontSize.toFixed(2)),
    };
  }, selectorScope);
}

export async function getElementResolvedBgs(page, selectorOrHandleFn) {
  return page.eval((sel) => {
    function parseCol(str) {
      if (!str) return null;
      const s = String(str).trim().toLowerCase();
      if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
      const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/);
      if (!m) return null;
      let a = 1;
      if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
    }
    function comp(fg, bg) {
      const a = fg.a ?? 1;
      if (a >= 0.999) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
      const ba = bg.a ?? 1;
      const outA = a + ba * (1 - a);
      if (outA <= 0) return { r: 255, g: 255, b: 255, a: 1 };
      return {
        r: (fg.r * a + bg.r * ba * (1 - a)) / outA,
        g: (fg.g * a + bg.g * ba * (1 - a)) / outA,
        b: (fg.b * a + bg.b * ba * (1 - a)) / outA,
        a: outA,
      };
    }
    function resolveBgs(el) {
      const chain = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        chain.push(cur);
        cur = cur.parentElement;
      }
      chain.reverse();
      let bgs = [{ r: 255, g: 255, b: 255, a: 1 }];
      for (const node of chain) {
        const st = getComputedStyle(node);
        const col = parseCol(st.backgroundColor);
        if (col && col.a > 0) bgs = bgs.map((b) => comp(col, b));
        if (st.backgroundImage && st.backgroundImage.includes('gradient')) {
          const matches = st.backgroundImage.match(
            /rgba?\(\s*[\d.]+\s*[,\s]\s*[\d.]+\s*[,\s]\s*[\d.]+(?:\s*[,/]\s*[\d.]+%?)?\s*\)/g,
          );
          if (matches && matches.length > 0) {
            const stopCols = matches.map(parseCol).filter((c) => c && c.a > 0);
            if (stopCols.length > 0) {
              const next = [];
              for (const b of bgs) for (const gcol of stopCols) next.push(comp(gcol, b));
              const seen = new Set();
              bgs = [];
              for (const c of next) {
                const key = `${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)}`;
                if (!seen.has(key)) {
                  seen.add(key);
                  bgs.push(c);
                }
              }
            }
          }
        }
      }
      return bgs;
    }

    const form = document.querySelector(sel);
    if (!form) return [];
    return Array.from(form.querySelectorAll('input:not([type="checkbox"]), select, textarea')).map((el) => ({
      id: el.id || el.name,
      borderColor: getComputedStyle(el).borderColor,
      parentBgs: resolveBgs(el.parentElement || el),
    }));
  }, selectorOrHandleFn);
}

export async function inspectActiveFocusContrast(page) {
  return page.eval(() => {
    function parseCol(str) {
      if (!str) return null;
      const s = String(str).trim().toLowerCase();
      if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
      const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/);
      if (!m) return null;
      let a = 1;
      if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
    }
    function comp(fg, bg) {
      const a = fg.a ?? 1;
      if (a >= 0.999) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
      const ba = bg.a ?? 1;
      const outA = a + ba * (1 - a);
      if (outA <= 0) return { r: 255, g: 255, b: 255, a: 1 };
      return {
        r: (fg.r * a + bg.r * ba * (1 - a)) / outA,
        g: (fg.g * a + bg.g * ba * (1 - a)) / outA,
        b: (fg.b * a + bg.b * ba * (1 - a)) / outA,
        a: outA,
      };
    }
    function resolveBgs(el) {
      const chain = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        chain.push(cur);
        cur = cur.parentElement;
      }
      chain.reverse();
      let bgs = [{ r: 255, g: 255, b: 255, a: 1 }];
      for (const node of chain) {
        const st = getComputedStyle(node);
        const col = parseCol(st.backgroundColor);
        if (col && col.a > 0) bgs = bgs.map((b) => comp(col, b));
        if (st.backgroundImage && st.backgroundImage.includes('gradient')) {
          const matches = st.backgroundImage.match(
            /rgba?\(\s*[\d.]+\s*[,\s]\s*[\d.]+\s*[,\s]\s*[\d.]+(?:\s*[,/]\s*[\d.]+%?)?\s*\)/g,
          );
          if (matches && matches.length > 0) {
            const stopCols = matches.map(parseCol).filter((c) => c && c.a > 0);
            if (stopCols.length > 0) {
              const next = [];
              for (const b of bgs) for (const gcol of stopCols) next.push(comp(gcol, b));
              const seen = new Set();
              bgs = [];
              for (const c of next) {
                const key = `${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)}`;
                if (!seen.has(key)) {
                  seen.add(key);
                  bgs.push(c);
                }
              }
            }
          }
        }
      }
      return bgs;
    }

    const ae = document.activeElement;
    if (!ae || ae === document.body) return null;
    const st = getComputedStyle(ae);
    return {
      tag: ae.tagName,
      id: ae.id || ae.getAttribute('name') || ae.getAttribute('href') || '',
      inHeader: Boolean(ae.closest('.site-header')),
      inForm: Boolean(ae.closest('form[data-contact-form]')),
      outlineWidth: parseFloat(st.outlineWidth) || 0,
      outlineStyle: st.outlineStyle || 'none',
      outlineColor: st.outlineColor || '',
      boxShadow: st.boxShadow || 'none',
      outsideBgs: resolveBgs(ae.parentElement || ae),
      insideBgs: resolveBgs(ae),
    };
  });
}

export async function checkNoOverflow(page, expectedWidth) {
  const m = await page.eval(() => ({
    innerWidth: window.innerWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  assertEq(m.innerWidth, expectedWidth, `Viewport width mismatch (missing viewport meta?)`);
  assert(
    m.scrollWidth <= m.clientWidth,
    `Horizontal overflow detected: scrollWidth=${m.scrollWidth} > clientWidth=${m.clientWidth}`,
  );
  return m;
}

export async function checkNoCollisions(page) {
  return page.eval(() => {
    function isHidden(el, ignoreAriaHidden = false) {
      let cur = el;
      while (cur && cur.nodeType === 1) {
        if (cur.classList && cur.classList.contains('sr-only')) return true;
        if (cur.hasAttribute('hidden') || (!ignoreAriaHidden && cur.getAttribute('aria-hidden') === 'true')) return true;
        const st = getComputedStyle(cur);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return true;
        if (st.clip === 'rect(0px, 0px, 0px, 0px)' || st.clipPath === 'inset(50%)') return true;
        const r = cur.getBoundingClientRect();
        if (r.width <= 1 && r.height <= 1 && st.overflow === 'hidden') return true;
        if (
          cur.matches('[data-nav-drawer]') &&
          (r.width === 0 || r.height === 0 || r.right <= 0 || r.left >= window.innerWidth || r.bottom <= 0 || r.top >= window.innerHeight)
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    }
    function isInsideFixed(el) {
      let cur = el;
      while (cur && cur.nodeType === 1) {
        if (getComputedStyle(cur).position === 'fixed') return cur;
        cur = cur.parentElement;
      }
      return null;
    }

    const boxes = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.textContent || !node.textContent.trim()) continue;
      const el = node.parentElement;
      if (!el || isHidden(el)) continue;
      const er = el.getBoundingClientRect();
      if (er.width <= 0 || er.height <= 0 || er.right <= 0 || er.left >= window.innerWidth) continue;

      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = range.getClientRects();
      const fixedRoot = isInsideFixed(el);
      for (const rect of rects) {
        if (rect.width < 2 || rect.height < 2) continue;
        boxes.push({
          el,
          fixedRoot,
          text: node.textContent.trim().slice(0, 40),
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
        });
      }
    }

    const mediaBoxes = [];
    for (const el of document.querySelectorAll('img, svg')) {
      if (el.tagName.toLowerCase() === 'svg' && el.parentElement?.closest('svg')) continue;
      if (isHidden(el, true)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.right <= 0 || r.left >= window.innerWidth) continue;
      const rawCls = typeof el.className === 'string' ? el.className : el.className?.baseVal || '';
      const cls = rawCls.trim().split(/\s+/).filter(Boolean).join('.');
      mediaBoxes.push({
        el,
        fixedRoot: isInsideFixed(el),
        text: `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`,
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
      });
    }

    const overlaps = [];
    const atTop = window.scrollY <= 2;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        // Fixed header naturally overlaps scrolled body content when scrollY > 0
        if (!atTop && a.fixedRoot !== b.fixedRoot) continue;
        // Same parent inline flow spans can touch within 1-2px of line-height; require >3px overlap in both axes
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 3 && oy > 3) {
          overlaps.push({
            a: a.text,
            b: b.text,
            ox: Math.round(ox),
            oy: Math.round(oy),
          });
          if (overlaps.length >= 10) return overlaps;
        }
      }
    }

    for (const m of mediaBoxes) {
      for (const t of boxes) {
        if (m.el === t.el || m.el.contains(t.el) || t.el.contains(m.el)) continue;
        if (!atTop && m.fixedRoot !== t.fixedRoot) continue;
        const ox = Math.min(m.right, t.right) - Math.max(m.left, t.left);
        const oy = Math.min(m.bottom, t.bottom) - Math.max(m.top, t.top);
        if (ox > 3 && oy > 3) {
          overlaps.push({
            a: m.text,
            b: t.text,
            ox: Math.round(ox),
            oy: Math.round(oy),
          });
          if (overlaps.length >= 10) return overlaps;
        }
      }
    }
    return overlaps;
  });
}

export async function getClientSayPseudoContents(page) {
  return page.eval(() => {
    const sec = document.querySelector('#client-say');
    if (!sec) return { missing: true, slotCount: 0, nonEmpty: [] };
    const isPseudoNonEmpty = (raw) => {
      if (!raw) return false;
      const s = String(raw).trim();
      if (s === 'none' || s === 'normal' || s === '' || s === '""' || s === "''") return false;
      const unwrapped = s.replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
      return unwrapped.length > 0;
    };
    const nonEmpty = [];
    for (const el of [sec, ...Array.from(sec.querySelectorAll('.testimonial-slot, .testimonial-slot *'))]) {
      for (const pseudo of ['::before', '::after']) {
        const content = getComputedStyle(el, pseudo).content;
        if (isPseudoNonEmpty(content)) {
          nonEmpty.push({
            target: el.className || el.tagName.toLowerCase(),
            pseudo,
            content: content.replace(/^(['"])([\s\S]*)\1$/, '$2').trim(),
          });
        }
      }
    }
    return {
      missing: false,
      slotCount: sec.querySelectorAll('.testimonial-slot').length,
      nonEmpty,
    };
  });
}

export async function checkClientSayEmpty(page) {
  const data = await page.eval(() => {
    const sec = document.querySelector('#client-say');
    if (!sec) return { missing: true };
    const sr = sec.getBoundingClientRect();
    const h2 = sec.querySelector('h2');
    const isPseudoNonEmpty = (raw) => {
      if (!raw) return false;
      const s = String(raw).trim();
      if (s === 'none' || s === 'normal' || s === '' || s === '""' || s === "''") return false;
      const unwrapped = s.replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
      return unwrapped.length > 0;
    };
    const pseudoViolations = [];
    for (const el of [sec, ...Array.from(sec.querySelectorAll('.testimonial-slot, .testimonial-slot *'))]) {
      for (const pseudo of ['::before', '::after']) {
        const content = getComputedStyle(el, pseudo).content;
        if (isPseudoNonEmpty(content)) {
          pseudoViolations.push({
            target: el.className || el.tagName.toLowerCase(),
            pseudo,
            content,
          });
        }
      }
    }
    const slots = Array.from(sec.querySelectorAll('.testimonial-slot')).map((slot) => {
      const comment = slot.querySelector('.testimonial-slot__comment');
      const author = slot.querySelector('.testimonial-slot__author');
      const collectAttrText = (el) => {
        if (!el) return '';
        const parts = [el.getAttribute('aria-label') || '', el.getAttribute('placeholder') || ''];
        for (const attr of Array.from(el.attributes)) {
          if (attr.name.startsWith('data-')) parts.push(attr.value);
        }
        for (const child of el.querySelectorAll('*')) {
          parts.push(child.getAttribute('aria-label') || '', child.getAttribute('placeholder') || '');
        }
        return parts.filter(Boolean).join(' ');
      };
      return {
        rect: slot.getBoundingClientRect().toJSON(),
        hasComment: Boolean(comment),
        hasAuthor: Boolean(author),
        commentText: comment ? (comment.innerText || comment.textContent || '').trim() : '',
        commentTextContent: comment ? (comment.textContent || '').trim() : '',
        commentAttrs: collectAttrText(comment),
        commentRect: comment ? comment.getBoundingClientRect().toJSON() : null,
        authorText: author ? (author.innerText || author.textContent || '').trim() : '',
        authorTextContent: author ? (author.textContent || '').trim() : '',
        authorAttrs: collectAttrText(author),
        authorRect: author ? author.getBoundingClientRect().toJSON() : null,
      };
    });
    const unexpectedTextElements = [];
    for (const el of sec.querySelectorAll('*')) {
      const hasDirectText = Array.from(el.childNodes).some(
        (n) => n.nodeType === 3 && n.textContent.trim().length > 0,
      );
      if (!hasDirectText || el.closest('[hidden]')) continue;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
      const txt = (el.innerText || el.textContent || '').trim();
      if (!txt) continue;

      const inComment = Boolean(el.closest('.testimonial-slot__comment'));
      const inAuthor = Boolean(el.closest('.testimonial-slot__author'));
      const isHeading = el.matches('h2');
      const isEyebrow = el.matches('.section-head__eyebrow');

      const allowed =
        (isHeading && /^our\s+client\s+say$/i.test(txt)) ||
        (isEyebrow && /^client\s+feedback$/i.test(txt)) ||
        (inComment && /^\s*comment\s*:?\s*$/i.test(txt)) ||
        (inAuthor && /^\s*client\s*name\s*:?\s*$/i.test(txt));

      if (!allowed) {
        unexpectedTextElements.push({
          tag: el.tagName.toLowerCase(),
          cls: typeof el.className === 'string' ? el.className : '',
          text: txt.slice(0, 80),
        });
      }
    }

    return {
      missing: false,
      secRect: sr.toJSON(),
      secText: (sec.innerText || sec.textContent || '').trim(),
      h2Text: h2 ? (h2.innerText || h2.textContent || '').trim() : '',
      pseudoViolations,
      unexpectedTextElements,
      slots,
    };
  });

  assert(!data.missing, 'Missing #client-say section on index.html');
  assert(data.secRect.height > 0, '#client-say height must be > 0');
  assertMatch(data.h2Text, /^our client say$/i, '#client-say h2 text');
  assertEq(
    data.pseudoViolations.length,
    0,
    `#client-say CSS pseudo-element non-empty content: ${JSON.stringify(data.pseudoViolations)}`,
  );
  assertEq(
    data.unexpectedTextElements.length,
    0,
    `#client-say contains disallowed non-structural text elements: ${JSON.stringify(data.unexpectedTextElements)}`,
  );
  assert(data.slots.length >= 2, `Expected >= 2 .testimonial-slot cards, got ${data.slots.length}`);
  assertNotMatch(data.secText, STAR_RATING_RE, '#client-say contains star ratings');
  assertNotMatch(data.secText, DUMMY_NAME_RE, '#client-say contains dummy name');
  assertNotMatch(data.secText, PLACEHOLDER_RE, '#client-say contains placeholder token');
  assertNotMatch(data.secText, QUOTE_GLYPH_RE, '#client-say contains quote glyph');

  for (let i = 0; i < data.slots.length; i++) {
    const s = data.slots[i];
    assert(s.hasComment, `Slot ${i} missing .testimonial-slot__comment`);
    assert(s.hasAuthor, `Slot ${i} missing .testimonial-slot__author`);

    const cCombined = `${s.commentText} ${s.commentTextContent} ${s.commentAttrs}`;
    const aCombined = `${s.authorText} ${s.authorTextContent} ${s.authorAttrs}`;

    assertNotMatch(cCombined, DUMMY_NAME_RE, `Slot ${i} comment dummy name`);
    assertNotMatch(aCombined, DUMMY_NAME_RE, `Slot ${i} author dummy name`);
    assertNotMatch(cCombined, PLACEHOLDER_RE, `Slot ${i} comment placeholder token`);
    assertNotMatch(aCombined, PLACEHOLDER_RE, `Slot ${i} author placeholder token`);
    assertNotMatch(cCombined, QUOTE_GLYPH_RE, `Slot ${i} comment quote glyphs`);

    const strippedComment = s.commentTextContent.replace(/^\s*comment\s*:?\s*$/i, '').trim();
    const strippedAuthor = s.authorTextContent.replace(/^\s*client\s*name\s*:?\s*$/i, '').trim();
    assertEq(strippedComment, '', `Slot ${i} comment must be empty (or structural label "Comment" only), got ${JSON.stringify(s.commentTextContent)}`);
    assertEq(strippedAuthor, '', `Slot ${i} author must be empty (or structural label "Client name" only), got ${JSON.stringify(s.authorTextContent)}`);
  }

  return data;
}

export async function scanPageAntiFabrication(page) {
  return page.eval(() => {
    const bodyText = document.body?.innerText || '';
    const headText = Array.from(document.head?.querySelectorAll('title, meta, script[type="application/ld+json"]') || [])
      .map((el) => el.getAttribute('content') || el.textContent || '')
      .join('\n');
    const hrefs = Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href') || '');
    return { bodyText, headText, hrefs };
  });
}

export function assertNoAllianzConflation(text, routeLabel) {
  const clauses = String(text ?? '').split(/[.!?\n;]+/);
  for (const clause of clauses) {
    if (/\b(?:not\s+affiliated|no\s+affiliation|unrelated|not\s+associated|independent\s+of|not\s+part\s+of)\b/i.test(clause)) {
      continue;
    }
    assertNotMatch(clause, ALLIANZ_CONFLATION_RE, `${routeLabel}: Allianz insurance conflation`);
  }
}

export function assertNoFabricatedContent(scan, routeLabel) {
  const combined = `${scan.bodyText}\n${scan.headText}`;
  for (const href of scan.hrefs) {
    assert(!/^tel:/i.test(href), `${routeLabel}: fabricated tel: link found (${href})`);
    assert(!/^mailto:/i.test(href), `${routeLabel}: fabricated mailto: link found (${href})`);
  }
  assertNotMatch(combined, ANTI_FAB_PHONE_RE, `${routeLabel}: fabricated phone number`);
  assertNotMatch(combined, ANTI_FAB_EMAIL_RE, `${routeLabel}: fabricated email address`);
  assertNotMatch(combined, ANTI_FAB_STREET_RE, `${routeLabel}: unhygienic street number / postcode`);
  assertNotMatch(combined, ANTI_FAB_COORDS_RE, `${routeLabel}: fabricated map coordinates`);
  assertNotMatch(combined, ANTI_FAB_TAX_RE, `${routeLabel}: fabricated tax/registration ID`);
  assertNotMatch(combined, ANTI_FAB_STATS_RE, `${routeLabel}: fabricated vanity metrics`);
  assertNoAllianzConflation(combined, routeLabel);
}

export async function readFormStatusText(page) {
  return page.eval(() => {
    const scope = document.querySelector('form[data-contact-form]') || document;
    const isVisibleWithText = (el) => {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || el.hasAttribute('hidden')) return '';
      return (el.innerText || el.textContent || '').trim();
    };
    const passes = [
      () => Array.from(scope.querySelectorAll('[data-form-status]')).concat(Array.from(document.querySelectorAll('[data-form-status]'))),
      () => Array.from(scope.querySelectorAll('[role="status"]')).concat(Array.from(document.querySelectorAll('[role="status"]'))),
      () => Array.from(scope.querySelectorAll('[aria-live]')),
    ];
    for (const getEls of passes) {
      const seen = new Set();
      for (const el of getEls()) {
        if (seen.has(el)) continue;
        seen.add(el);
        const txt = isVisibleWithText(el);
        if (txt.length > 0) return txt;
      }
    }
    return '';
  });
}

export async function inspectContactForm(page) {
  return page.eval(() => {
    const form = document.querySelector('form[data-contact-form]');
    if (!form) return { missing: true };
    const controls = Array.from(form.querySelectorAll('input, select, textarea')).map((el) => {
      const id = el.getAttribute('id') || '';
      const name = el.getAttribute('name') || '';
      const type = (el.getAttribute('type') || el.tagName).toLowerCase();
      const label = id ? form.querySelector(`label[for="${CSS.escape(id)}"]`) || document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
      const labelText = label ? label.innerText.trim() : '';
      const required = el.hasAttribute('required') || el.getAttribute('aria-required') === 'true';
      return {
        tag: el.tagName.toLowerCase(),
        id,
        name,
        type,
        required,
        hasLabel: Boolean(label),
        labelText,
        rect: el.getBoundingClientRect().toJSON(),
        ariaInvalid: el.getAttribute('aria-invalid'),
        ariaDescribedBy: el.getAttribute('aria-describedby'),
      };
    });
    const submitBtn = form.querySelector(
      'button[type="submit"], input[type="submit"], button:not([type="button"]):not([type="reset"])',
    );
    return {
      missing: false,
      controls,
      submitRect: submitBtn ? submitBtn.getBoundingClientRect().toJSON() : null,
      hasSubmit: Boolean(submitBtn),
    };
  });
}

export async function fillContactForm(page, { name, email, company = 'PT. Mitra Digital', serviceIndex = 1, message, checkConsent = true } = {}) {
  return page.eval((vals) => {
    const form = document.querySelector('form[data-contact-form]');
    if (!form) throw new Error('form[data-contact-form] not found');
    const controls = Array.from(form.querySelectorAll('input, select, textarea'));
    for (const el of controls) {
      const id = el.getAttribute('id') || '';
      const nameAttr = el.getAttribute('name') || '';
      const label = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`)?.innerText || '' : '';
      const key = `${id} ${nameAttr} ${label}`.toLowerCase();
      const tag = el.tagName.toLowerCase();
      const type = (el.getAttribute('type') || '').toLowerCase();

      if (tag === 'select') {
        const opts = Array.from(el.options).filter((o) => o.value !== '');
        if (opts.length > 0 && vals.serviceIndex !== null) {
          el.value = opts[Math.min(vals.serviceIndex, opts.length - 1)].value;
        } else if (vals.serviceIndex === null) {
          el.value = '';
        }
      } else if (type === 'checkbox') {
        el.checked = Boolean(vals.checkConsent);
      } else if (type === 'email' || key.includes('email')) {
        if (vals.email !== undefined) el.value = vals.email;
      } else if (tag === 'textarea' || key.includes('message') || key.includes('inquiry') || key.includes('detail')) {
        if (vals.message !== undefined) el.value = vals.message;
      } else if (key.includes('company') || key.includes('org')) {
        if (vals.company !== undefined) el.value = vals.company;
      } else if (key.includes('name')) {
        if (vals.name !== undefined) el.value = vals.name;
      } else if (el.hasAttribute('required') && vals.name !== undefined) {
        el.value = vals.name;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, { name, email, company, serviceIndex, message, checkConsent });
}

export async function submitContactForm(page) {
  await page.eval((submitSel) => {
    const form = document.querySelector('form[data-contact-form]');
    if (!form) throw new Error('form[data-contact-form] not found');
    const btn = form.querySelector(submitSel);
    if (btn) {
      btn.scrollIntoView({ block: 'center', behavior: 'instant' });
      btn.click();
    } else {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    }
  }, CONTACT_SUBMIT_SELECTOR);
}

export function resolveDistServeDir(rootDir) {
  const distCandidate = path.join(rootDir, 'dist');
  if (fs.existsSync(path.join(distCandidate, 'index.html'))) {
    return distCandidate;
  }
  const hasPackageJson = fs.existsSync(path.join(rootDir, 'package.json'));
  assert(
    !hasPackageJson,
    `Missing production build: ${path.join(distCandidate, 'index.html')} not found while package.json exists in ${rootDir}`,
  );
  return rootDir;
}

export function checkAssetWeights(rootDir) {
  const absRoot = path.resolve(rootDir);
  const violations = [];
  const mediaExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.mp4', '.webm']);
  let logoBytes = 0;

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'tests' || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        const size = fs.statSync(full).size;
        if (entry.name === 'alianz-logo.png') logoBytes = size;
        if (mediaExts.has(ext) && size > 1024 * 1024) {
          violations.push({ file: path.relative(absRoot, full), sizeKiB: Math.round(size / 1024) });
        }
      }
    }
  }
  walk(absRoot);
  return { violations, logoKiB: logoBytes / 1024 };
}

export function checkZeroExternalDeps(rootDir) {
  const absRoot = path.resolve(rootDir);
  const hasNodeModules = fs.existsSync(path.join(absRoot, 'node_modules'));
  const pkgPath = path.join(absRoot, 'package.json');
  let depsCount = 0;
  let devDepsCount = 0;
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    depsCount = Object.keys(pkg.dependencies || {}).length;
    devDepsCount = Object.keys(pkg.devDependencies || {}).length;
  }
  return { hasNodeModules, depsCount, devDepsCount };
}
