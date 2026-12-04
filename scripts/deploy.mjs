// Deploys out/ to the `wrapflix` Cloudflare Pages project, then checks that the new deployment's
// functions can reach their bindings. A deployment once came up unable to read its D1 database
// even though code and config were unchanged, so Home silently lost its ratings.
//
//   node scripts/deploy.mjs                  deploy (production) and check
//   node scripts/deploy.mjs --check <url>    check an existing deployment only
//
// The check calls the deployment's own URL, not wrapflix.pages.dev, because production answers
// /api/stats from a one-minute edge cache that an older deployment may have filled.
import { spawn } from 'node:child_process';

const ATTEMPTS = 6;
const WAIT_MS = 5000;

/** What each endpoint must answer with for the site to work. */
const CHECKS = [
  { path: '/api/stats', name: 'Ratings counter (D1 binding STATS_DB)' },
  { path: '/api/artwork', name: 'Poster artwork (secret TMDB_READ_ACCESS_TOKEN)' },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs wrangler, echoing its output, and returns the unique deployment URL it prints. */
function deploy() {
  return new Promise((resolve, reject) => {
    const child = spawn('npx --yes wrangler@4 pages deploy --branch main', { shell: true, stdio: ['inherit', 'pipe', 'inherit'] });
    let output = '';
    child.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      output += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`wrangler exited with code ${code}`));
      const url = output.match(/https:\/\/[a-z0-9-]+\.wrapflix\.pages\.dev/)?.[0];
      if (!url) return reject(new Error('Could not find the deployment URL in the wrangler output.'));
      resolve(url);
    });
  });
}

/** One endpoint, retried while the new deployment warms up. Returns an error message, or null when it is healthy. */
async function check(base, { path, name }) {
  let last = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const response = await fetch(new URL(path, base), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      const body = await response.json().catch(() => null);
      if (response.ok && body?.available === true) return null;
      last = `HTTP ${response.status}, ${body ? JSON.stringify(body).slice(0, 80) : 'no JSON'}`;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    if (attempt < ATTEMPTS) await sleep(WAIT_MS);
  }
  return `${name}: ${path} is not available (${last})`;
}

async function main() {
  const index = process.argv.indexOf('--check');
  const base = index >= 0 ? process.argv[index + 1] : await deploy();
  if (!base) throw new Error('Usage: node scripts/deploy.mjs --check <deployment url>');

  console.log(`\nChecking ${base} …`);
  const failures = (await Promise.all(CHECKS.map((c) => check(base, c)))).filter(Boolean);
  if (failures.length) {
    console.error(`\n✖ Deployment check failed:\n  ${failures.join('\n  ')}`);
    console.error('\nThe deployment is live anyway. Run `pnpm run deploy` again; if it keeps failing, check the bindings and secrets in wrangler.jsonc and the Cloudflare dashboard.');
    process.exit(1);
  }
  for (const c of CHECKS) console.log(`✔ ${c.name}`);
}

main().catch((error) => {
  console.error(`\n✖ ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
