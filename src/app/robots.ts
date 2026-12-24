import type { MetadataRoute } from 'next';
import { SITE_URL } from './seo';

// Required by `output: 'export'` so the route is written out as a file.
export const dynamic = 'force-static';

/** Everything may be crawled: a crawler has to open /recap and /studio to see their noindex tag. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
