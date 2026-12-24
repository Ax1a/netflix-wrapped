import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PAGES, SITE_URL, homeJsonLd, pageMetadata } from '@/app/seo';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';

const root = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const pages = Object.values(PAGES);

describe('page metadata', () => {
  it('gives every page its own title and description, short enough for a search result', () => {
    expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
    expect(new Set(pages.map((p) => p.description)).size).toBe(pages.length);
    for (const page of pages) {
      expect(page.title.length, page.path).toBeLessThanOrEqual(60);
      expect(page.description.length, page.path).toBeLessThanOrEqual(160);
    }
  });

  it('points every canonical at an existing route, without a file extension', () => {
    for (const page of pages) {
      expect(pageMetadata(page).alternates?.canonical).toBe(page.path);
      expect(page.path).not.toMatch(/\.html$|.\/$/);
      expect(existsSync(root(`src/app${page.path === '/' ? '' : page.path}/page.tsx`)), page.path).toBe(true);
    }
  });

  it('keeps the session-only screens out of search and leaves the rest indexable', () => {
    const hidden = pages.filter((p) => pageMetadata(p).robots).map((p) => p.path);
    expect(hidden).toEqual(['/recap', '/studio']);
  });

  it('declares the real size of the social image', () => {
    const [image] = pageMetadata(PAGES.home).openGraph!.images as { url: string; width: number; height: number }[];
    const png = readFileSync(root(`public${image!.url}`));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([image!.width, image!.height]);
  });
});

describe('crawler files', () => {
  it('lists only indexable pages in the sitemap', () => {
    expect(sitemap().map((entry) => entry.url)).toEqual([`${SITE_URL}/`, `${SITE_URL}/help`, `${SITE_URL}/privacy`]);
  });

  it('links the sitemap and does not block the noindex pages, so crawlers can read their tag', () => {
    expect(robots()).toEqual({ rules: { userAgent: '*', allow: '/' }, sitemap: `${SITE_URL}/sitemap.xml` });
  });
});

describe('structured data', () => {
  it('is valid JSON, safe inside a script element, and claims no ratings', () => {
    const json = homeJsonLd();
    expect(json).not.toContain('<');
    expect(JSON.parse(json)['@graph'].map((node: { '@type': string }) => node['@type'])).toEqual(['WebSite', 'WebApplication']);
    expect(json).not.toMatch(/aggregateRating|reviewCount|"Review"/);
  });
});
