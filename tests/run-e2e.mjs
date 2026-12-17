import fs from 'node:fs';
import path from 'node:path';
import { startStaticServer, launchChrome } from './lib/cdp-runner.mjs';
import { getTier1Tests } from './tiers/tier1-features.mjs';
import { getTier2Tests } from './tiers/tier2-boundaries.mjs';
import { getTier3Tests } from './tiers/tier3-pairwise.mjs';
import { getTier4Tests } from './tiers/tier4-scenarios.mjs';
import { getTier5Tests } from './tiers/tier5-adversarial.mjs';

function parseArgs(argv) {
  let tier = 'all';
  let root = path.resolve(import.meta.dirname, '..');

  for (const arg of argv) {
    if (arg.startsWith('--tier=')) {
      tier = arg.slice('--tier='.length).trim().toLowerCase();
    } else if (arg.startsWith('--root=')) {
      root = path.resolve(arg.slice('--root='.length).trim());
    }
  }

  if (!['1', '2', '3', '4', '5', 'all'].includes(tier)) {
    throw new Error(`Invalid --tier=${tier}. Expected 1, 2, 3, 4, 5, or all.`);
  }
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`Root directory does not exist: ${root}`);
  }
  return { tier, root };
}

async function main() {
  const { tier, root } = parseArgs(process.argv.slice(2));
  console.log(`Alianz E2E Suite | root=${root} | tier=${tier}`);

  const server = await startStaticServer(root);
  let browser;
  try {
    browser = await launchChrome();
  } catch (err) {
    await server.close();
    throw err;
  }

  const tierEntries = [];
  const ctx = { baseUrl: server.baseUrl, rootDir: root, browser };

  if (tier === 'all' || tier === '1') tierEntries.push({ label: 'Tier 1 (Features)', tests: getTier1Tests(ctx) });
  if (tier === 'all' || tier === '2') tierEntries.push({ label: 'Tier 2 (Boundaries)', tests: getTier2Tests(ctx) });
  if (tier === 'all' || tier === '3') tierEntries.push({ label: 'Tier 3 (Pairwise)', tests: getTier3Tests(ctx) });
  if (tier === 'all' || tier === '4') tierEntries.push({ label: 'Tier 4 (Scenarios)', tests: getTier4Tests(ctx) });
  if (tier === 'all' || tier === '5') tierEntries.push({ label: 'Tier 5 (Adversarial)', tests: getTier5Tests(ctx) });

  let totalPassed = 0;
  let totalFailed = 0;
  const summaries = [];

  try {
    for (const group of tierEntries) {
      console.log(`\n=== ${group.label} (${group.tests.length} tests) ===`);
      let passed = 0;
      let failed = 0;

      for (const tc of group.tests) {
        const t0 = performance.now();
        try {
          await tc.run();
          const ms = Math.round(performance.now() - t0);
          passed++;
          totalPassed++;
          console.log(`[PASS] ${tc.id} - ${tc.name} (${ms}ms)`);
        } catch (err) {
          const ms = Math.round(performance.now() - t0);
          failed++;
          totalFailed++;
          console.error(`[FAIL] ${tc.id} - ${tc.name} (${ms}ms)`);
          console.error(`  -> ${err?.message || String(err)}`);
        }
      }
      summaries.push({ label: group.label, passed, failed, total: group.tests.length });
    }
  } finally {
    await browser.close();
    await server.close();
  }

  console.log('\n=== Summary ===');
  for (const s of summaries) {
    console.log(`  ${s.label}: ${s.passed}/${s.total} PASS, ${s.failed} FAIL`);
  }
  const grandTotal = totalPassed + totalFailed;
  console.log(`Total: ${totalPassed}/${grandTotal} PASS, ${totalFailed} FAIL`);

  process.exitCode = totalFailed === 0 && grandTotal > 0 ? 0 : 1;
}

main().catch((err) => {
  console.error(`Fatal E2E runner error: ${err?.stack || err?.message || err}`);
  process.exit(1);
});
