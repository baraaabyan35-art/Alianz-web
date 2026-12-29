import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const rootDir = resolve(dirname(__filename), '..');
const distDir = join(rootDir, 'dist');

const BASE_PATH = (process.env.BASE_PATH || '').replace(/\/+$/, '');
const PREVIEW_NOINDEX = process.env.PREVIEW_NOINDEX === '1';

const REQUIRED_CSS = [
  'styles/tokens.css',
  'styles/base.css',
  'styles/components.css',
  'styles/motion.css',
];

const REQUIRED_JS = ['scripts/nav.js', 'scripts/contact-form.js', 'scripts/i18n.js', 'scripts/ui.js', 'scripts/experience.js'];

const REQUIRED_TOKENS = [
  '--bg-darkest',
  '--bg-dark-hero',
  '--bg-dark-card',
  '--bg-main',
  '--bg-surface',
  '--bg-card',
  '--purple-primary',
  '--purple-featured',
  '--purple-cta-dark',
  '--purple-tint',
  '--purple-200',
  '--gold-cta',
  '--ink-light',
  '--muted-light',
  '--ink-dark',
  '--muted-dark',
  '--focus-dark',
  '--border-control',
  '--border-control-dark',
  '--border-subtle',
];

const REQUIRED_HTML_PAGES = [
  'index.html',
  'services.html',
  'experience.html',
  'about.html',
  'contact.html',
  'privacy-policy.html',
  '404.html',
];

const CLEAN_ROUTE_SLUGS = {
  'services.html': 'services',
  'experience.html': 'experience',
  'about.html': 'about',
  'contact.html': 'contact',
  'privacy-policy.html': 'privacy-policy',
};

const ROUTE_TO_SOURCE = {
  '': 'index.html',
  './': 'index.html',
  'index.html': 'index.html',
  'services': 'services.html',
  'services/': 'services.html',
  'services.html': 'services.html',
  'experience': 'experience.html',
  'experience/': 'experience.html',
  'experience.html': 'experience.html',
  'about': 'about.html',
  'about/': 'about.html',
  'about.html': 'about.html',
  'contact': 'contact.html',
  'contact/': 'contact.html',
  'contact.html': 'contact.html',
  'privacy-policy': 'privacy-policy.html',
  'privacy-policy/': 'privacy-policy.html',
  'privacy-policy.html': 'privacy-policy.html',
};

const errors = [];
const referencedAssets = new Set();
const fail = (msg) => errors.push(msg);

function stripCssComments(css) {
  let out = '';
  let i = 0;
  while (i < css.length) {
    if (css[i] === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      if (end === -1) return { stripped: out, unclosedComment: true };
      i = end + 2;
      continue;
    }
    if (css[i] === '"' || css[i] === "'") {
      const quote = css[i];
      out += quote;
      i += 1;
      while (i < css.length) {
        if (css[i] === '\\' && i + 1 < css.length) {
          out += css.slice(i, i + 2);
          i += 2;
          continue;
        }
        out += css[i];
        if (css[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    out += css[i];
    i += 1;
  }
  return { stripped: out, unclosedComment: false };
}

function stripCssCommentsAndStrings(css) {
  let out = '';
  let i = 0;
  while (i < css.length) {
    if (css[i] === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      if (end === -1) return { stripped: out, unclosedComment: true };
      i = end + 2;
      continue;
    }
    if (css[i] === '"' || css[i] === "'") {
      const quote = css[i];
      i += 1;
      while (i < css.length) {
        if (css[i] === '\\') {
          i += 2;
          continue;
        }
        if (css[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    out += css[i];
    i += 1;
  }
  return { stripped: out, unclosedComment: false };
}

function collectFilesByExt(dir, extRe) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectFilesByExt(full, extRe));
    else if (entry.isFile() && extRe.test(entry.name)) out.push(full);
  }
  return out;
}

function validateCss() {
  const cssRelSet = new Set(REQUIRED_CSS);
  for (const abs of collectFilesByExt(join(rootDir, 'styles'), /\.css$/i)) {
    cssRelSet.add(abs.slice(rootDir.length + 1).replace(/\\/g, '/'));
  }

  for (const rel of cssRelSet) {
    const abs = join(rootDir, rel);
    if (!existsSync(abs)) {
      fail(`Missing required CSS file: ${rel}`);
      continue;
    }
    const content = readFileSync(abs, 'utf8');
    const { stripped: noComments, unclosedComment } = stripCssComments(content);
    if (unclosedComment) {
      fail(`Unclosed CSS comment in ${rel}`);
      continue;
    }
    if (/@import\s+(?:url\(\s*)?['"]?https?:/i.test(noComments) || /fonts\.googleapis\.com/i.test(noComments)) {
      fail(`Forbidden external CSS @import or Google Fonts reference in ${rel}`);
    }
    for (const match of noComments.matchAll(/url\(\s*(?:['"]([^'"]+)['"]|([^)'"\s]+))\s*\)/gi)) {
      const ref = (match[1] || match[2] || '').trim();
      if (!ref || /^(?:data:|https?:|#|\/\/)/i.test(ref)) continue;
      const cleanRef = ref.split(/[?#]/)[0];
      if (!cleanRef) continue;
      const target = cleanRef.startsWith('/')
        ? resolve(rootDir, cleanRef.replace(/^\/+/, ''))
        : resolve(dirname(abs), cleanRef);
      if (!existsSync(target)) {
        fail(`${rel}: broken CSS url("${ref}")`);
      } else {
        const relAsset = target.slice(rootDir.length + 1).replace(/\\/g, '/');
        if (relAsset.startsWith('assets/')) referencedAssets.add(relAsset);
      }
    }

    const { stripped } = stripCssCommentsAndStrings(content);
    let depth = 0;
    for (const ch of stripped) {
      if (ch === '{') depth += 1;
      if (ch === '}') depth -= 1;
      if (depth < 0) {
        fail(`Unbalanced '}' in ${rel}`);
        break;
      }
    }
    if (depth > 0) fail(`Unbalanced '{' (${depth} unclosed) in ${rel}`);
  }

  const tokensPath = join(rootDir, 'styles/tokens.css');
  if (existsSync(tokensPath)) {
    const tokensCss = readFileSync(tokensPath, 'utf8');
    const { stripped: strippedTokensCss } = stripCssCommentsAndStrings(tokensCss);
    for (const token of REQUIRED_TOKENS) {
      const re = new RegExp(`${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:`);
      if (!re.test(strippedTokensCss)) {
        fail(`Missing required design token ${token} in styles/tokens.css`);
      }
    }
  }
}

function validateAssets() {
  const logoRel = 'assets/img/alianz-logo.png';
  const logoAbs = join(rootDir, logoRel);
  if (!existsSync(logoAbs)) {
    fail(`Missing required logo asset: ${logoRel}`);
  } else {
    const buf = readFileSync(logoAbs);
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buf.length < 24 || !buf.subarray(0, 8).equals(pngMagic)) {
      fail(`Invalid PNG header in ${logoRel}`);
    }
  }

  for (const fontRel of [
    'assets/fonts/bricolage-grotesque-latin.woff2',
    'assets/fonts/hanken-grotesk-latin.woff2',
  ]) {
    const fontAbs = join(rootDir, fontRel);
    if (!existsSync(fontAbs)) {
      fail(`Missing required font asset: ${fontRel}`);
    } else {
      const fontBuf = readFileSync(fontAbs);
      if (fontBuf.length < 4 || !fontBuf.subarray(0, 4).equals(Buffer.from('wOF2', 'ascii'))) {
        fail(`Invalid WOFF2 header in ${fontRel}`);
      }
    }
  }

  for (const extra of ['assets/img/og-alianz.png', 'assets/img/apple-touch-icon.png', 'assets/img/logoa.png']) {
    if (existsSync(join(rootDir, extra))) referencedAssets.add(extra);
  }
}

function validateJs() {
  const checkedAbs = new Set();
  for (const rel of ['scripts/build.mjs', ...REQUIRED_JS]) {
    const abs = join(rootDir, rel);
    if (!existsSync(abs)) fail(`Missing required JS file: ${rel}`);
    else checkedAbs.add(abs);
  }
  for (const abs of collectFilesByExt(join(rootDir, 'scripts'), /\.(?:js|mjs)$/i)) {
    checkedAbs.add(abs);
  }
  for (const abs of Array.from(checkedAbs).sort()) {
    const rel = abs.slice(rootDir.length + 1).replace(/\\/g, '/');
    try {
      execFileSync(process.execPath, ['--check', abs], { stdio: 'pipe' });
    } catch (err) {
      fail(`JS syntax error in ${rel}: ${err.stderr?.toString() || err.message}`);
    }
  }
}

function validateHtmlPages() {
  const rootEntries = readdirSync(rootDir, { withFileTypes: true });
  const htmlFiles = rootEntries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => entry.name)
    .sort();

  for (const required of REQUIRED_HTML_PAGES) {
    if (!htmlFiles.includes(required)) fail(`Missing required HTML page: ${required}`);
  }

  const htmlByFile = new Map();
  const idsByPage = new Map();
  for (const file of htmlFiles) {
    const rawHtml = readFileSync(join(rootDir, file), 'utf8');
    const html = rawHtml.replace(/<!--[\s\S]*?-->/g, '');
    htmlByFile.set(file, html);
    const ids = new Set();
    for (const m of html.matchAll(/\bid\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) {
      const idVal = (m[1] ?? m[2] ?? m[3] ?? '').trim();
      if (idVal) ids.add(idVal);
    }
    idsByPage.set(file, ids);
  }

  for (const file of htmlFiles) {
    const html = htmlByFile.get(file);
    if (!/<html\b[^>]*\blang=["'][^"']+["']/i.test(html)) fail(`${file}: missing <html lang="...">`);
    if (!/<title>[^<]+<\/title>/i.test(html)) fail(`${file}: missing non-empty <title>`);
    if (!/<main\b[^>]*\bid=["']main-content["']/i.test(html)) fail(`${file}: missing <main id="main-content">`);
    if (!/class=["'][^"']*\bskip-link\b[^"']*["']/i.test(html)) fail(`${file}: missing .skip-link`);
    if (!html.includes('assets/img/alianz-logo.png')) fail(`${file}: missing assets/img/alianz-logo.png reference`);
    if (/fonts\.googleapis\.com/i.test(html)) fail(`${file}: forbidden external Google Fonts reference`);

    const attrRe = /\b(href|src|data-hero-svg|data-experience-src)\s*=\s*["']([^"']*)["']/gi;
    for (const match of html.matchAll(attrRe)) {
      const attrName = match[1].toLowerCase();
      const rawRef = match[2].trim();
      if (!rawRef) {
        fail(`${file}: empty ${attrName} attribute`);
        continue;
      }
      if (/^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(rawRef)) continue;
      if (rawRef === '#') {
        fail(`${file}: dead "#" ${attrName}`);
        continue;
      }
      const hashIdx = rawRef.indexOf('#');
      const beforeHash = hashIdx === -1 ? rawRef : rawRef.slice(0, hashIdx);
      const frag = hashIdx === -1 ? '' : rawRef.slice(hashIdx + 1);
      const relPath = beforeHash.split('?')[0].replace(/^\/+/, '');

      let resolvedPage = null;
      if (relPath && relPath in ROUTE_TO_SOURCE) {
        resolvedPage = ROUTE_TO_SOURCE[relPath];
      } else if (relPath) {
        const targetPath = resolve(rootDir, relPath);
        if (!existsSync(targetPath)) {
          fail(`${file}: broken relative reference "${rawRef}"`);
          continue;
        }
        if (relPath.startsWith('assets/')) referencedAssets.add(relPath);
      }

      if (attrName === 'href' && hashIdx !== -1) {
        if (!frag) {
          fail(`${file}: dead empty fragment in "${rawRef}"`);
          continue;
        }
        const targetPage = resolvedPage || file;
        const targetIds = idsByPage.get(targetPage);
        if (!targetIds || !targetIds.has(frag)) {
          fail(`${file}: broken anchor fragment "${rawRef}" (missing id="${frag}" in ${targetPage})`);
        }
      }
    }

    if (file === 'index.html') {
      const clientSayMatch = html.match(/<section\b[^>]*\bid=["']client-say["'][^>]*>([\s\S]*?)<\/section>/i);
      if (!clientSayMatch) {
        fail('index.html: missing #client-say section');
      } else {
        const plain = clientSayMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (/lorem\s+ipsum|john\s+doe|jane\s+doe|sample\s+review|\[your|\[comment|\btodo\b|\btbd\b/i.test(plain)) {
          fail('index.html: #client-say contains prohibited placeholder or dummy text');
        }
      }
    }
  }

  return htmlFiles;
}

function rewritePathsForPrefix(html, prefix) {
  return html.replace(/\b(href|src|data-hero-svg|data-experience-src)="([^"]*)"/gi, (full, attr, val) => {
    if (
      !val ||
      val.startsWith('#') ||
      val.startsWith('/') ||
      /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(val)
    ) {
      return full;
    }
    if (val === './') {
      return `${attr}="${prefix}"`;
    }
    return `${attr}="${prefix}${val}"`;
  });
}

function applyPreviewRobots(html) {
  if (!PREVIEW_NOINDEX) return html;
  return html.replace(
    /<meta\s+name="robots"\s+content="index,\s*follow"\s*>/i,
    '<meta name="robots" content="noindex, nofollow">'
  );
}

function createLegacyRedirectHtml(slug) {
  const canonical = `https://alianzteknologi.com/${slug}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Redirecting to /${slug}</title>
  <meta name="robots" content="noindex, follow">
  <link rel="canonical" href="${canonical}">
  <meta http-equiv="refresh" content="0;url=${slug}/">
</head>
<body>
  <p>Moved permanently to <a href="${slug}/">/${slug}</a>.</p>
</body>
</html>
`;
}

function copyDirRecursive(srcDir, destDir, excludeFiles = new Set()) {
  let count = 0;
  let bytes = 0;
  if (!existsSync(srcDir)) return { count, bytes };
  mkdirSync(destDir, { recursive: true });
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = join(srcDir, entry.name);
    const destPath = join(destDir, entry.name);
    if (excludeFiles.has(srcPath)) continue;
    if (entry.isDirectory()) {
      const sub = copyDirRecursive(srcPath, destPath, excludeFiles);
      count += sub.count;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      copyFileSync(srcPath, destPath);
      count += 1;
      bytes += statSync(destPath).size;
    }
  }
  return { count, bytes };
}

validateCss();
validateAssets();
validateJs();
const htmlFiles = validateHtmlPages();

if (errors.length > 0) {
  console.error('[build] Validation failed:');
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

let totalFiles = 0;
let totalBytes = 0;

const writeDist = (relPath, content) => {
  const dest = join(distDir, relPath);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, content, 'utf8');
  totalFiles += 1;
  totalBytes += statSync(dest).size;
};

for (const html of htmlFiles) {
  const raw = readFileSync(join(rootDir, html), 'utf8');
  if (html === 'index.html') {
    writeDist('index.html', applyPreviewRobots(raw));
  } else if (html === '404.html') {
    const absPrefix = `${BASE_PATH}/`;
    writeDist('404.html', rewritePathsForPrefix(raw, absPrefix));
  } else if (CLEAN_ROUTE_SLUGS[html]) {
    const slug = CLEAN_ROUTE_SLUGS[html];
    const nested = applyPreviewRobots(rewritePathsForPrefix(raw, '../'));
    writeDist(`${slug}/index.html`, nested);
  } else {
    writeDist(html, applyPreviewRobots(raw));
  }
}

// Root production files
for (const rootFile of ['favicon.ico', 'sitemap.xml']) {
  const src = join(rootDir, rootFile);
  if (existsSync(src)) {
    const dest = join(distDir, rootFile);
    copyFileSync(src, dest);
    totalFiles += 1;
    totalBytes += statSync(dest).size;
  }
}

if (PREVIEW_NOINDEX) {
  writeDist('robots.txt', 'User-agent: *\nDisallow: /\n');
} else if (existsSync(join(rootDir, 'robots.txt'))) {
  copyFileSync(join(rootDir, 'robots.txt'), join(distDir, 'robots.txt'));
  totalFiles += 1;
  totalBytes += statSync(join(distDir, 'robots.txt')).size;
}

// Copy styles, scripts (excluding build.mjs), and public data JSON
const excludes = new Set([join(rootDir, 'scripts/build.mjs')]);
for (const dirName of ['styles', 'scripts', 'data']) {
  const res = copyDirRecursive(join(rootDir, dirName), join(distDir, dirName), excludes);
  totalFiles += res.count;
  totalBytes += res.bytes;
}

// Copy ONLY referenced assets so dist/ stays lean and free of unused leftovers
for (const relAsset of Array.from(referencedAssets).sort()) {
  const src = join(rootDir, relAsset);
  if (!existsSync(src)) continue;
  const dest = join(distDir, relAsset);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  totalFiles += 1;
  totalBytes += statSync(dest).size;
}

console.log(
  `[build] Success: wrote ${totalFiles} files (${(totalBytes / 1024).toFixed(2)} KiB) to dist/ (BASE_PATH="${BASE_PATH || '/'}", PREVIEW_NOINDEX=${PREVIEW_NOINDEX}).`
);
