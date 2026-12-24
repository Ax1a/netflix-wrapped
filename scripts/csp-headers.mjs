// Post-build: writes out/_headers for Cloudflare Pages (plan §6, §8).
// Hashes every inline script in the exported HTML so the Content Security Policy can stay strict
// (same-origin scripts, workers, fonts and media; no framing; no object embedding).
// Each page gets a policy with only its own hashes: Pages silently ignores any line over 2,000
// characters, and one policy with every page's hashes does not fit.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const MAX_LINE = 2000;

const out = join(process.cwd(), 'out');
const htmlFiles = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name.endsWith('.html')) htmlFiles.push(p);
  }
};
walk(out);

const inline = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
const scriptHashes = (file) => {
  const hashes = new Set();
  for (const m of readFileSync(file, 'utf8').matchAll(inline)) {
    if (m[1]) hashes.add(`'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  }
  return [...hashes];
};

/** The address Pages serves a file at: `help.html` is `/help` and `index.html` is `/`. */
const pagePath = (file) => `/${relative(out, file).split(sep).join('/')}`.replace(/(?<=\/)index\.html$|\.html$/, '');

const policy = (hashes) =>
  [
    "default-src 'self'",
    ['script-src', "'self'", ...hashes].join(' '),
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');

// Any address without a page of its own is answered with 404.html, so its policy is the default.
const notFound = join(out, '404.html');
// Matching rules add up, so each page drops the default policy before setting its own.
const pageRules = htmlFiles
  .filter((file) => file !== notFound)
  .map((file) => ({ path: pagePath(file), hashes: scriptHashes(file) }))
  .filter((page) => page.hashes.length)
  .map(({ path, hashes }) => `${path}\n  ! Content-Security-Policy\n  Content-Security-Policy: ${policy(hashes)}\n`);

const headers = `/*
  Content-Security-Policy: ${policy(scriptHashes(notFound))}
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()

/*.html
  Cache-Control: public, max-age=0, must-revalidate

/_next/static/*
  Cache-Control: public, max-age=31536000, immutable

/sample/*
  Cache-Control: public, max-age=86400

${pageRules.join('\n')}`;

const longest = Math.max(...headers.split('\n').map((line) => line.length));
if (longest > MAX_LINE) {
  throw new Error(`out/_headers has a ${longest}-character line. Cloudflare Pages ignores lines over ${MAX_LINE}, which would drop the policy.`);
}
writeFileSync(join(out, '_headers'), headers);
console.log(`Wrote out/_headers with ${pageRules.length + 1} page policies; longest line ${longest} of ${MAX_LINE} characters.`);
