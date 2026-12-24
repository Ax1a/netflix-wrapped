import type { MetadataRoute } from 'next';
import { PAGES, SITE_URL } from './seo';

// Required by `output: 'export'` so the route is written out as a file.
export const dynamic = 'force-static';

/** Indexable pages only. No `lastModified`: the build date would claim changes that never happened. */
export default function sitemap(): MetadataRoute.Sitemap {
  return Object.values(PAGES)
    .filter((page) => page.index)
    .map((page) => ({ url: `${SITE_URL}${page.path}` }));
}
