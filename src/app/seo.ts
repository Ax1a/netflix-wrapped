import type { Metadata } from 'next';

/** The production address. Canonicals, the sitemap and social previews are all built from it. */
export const SITE_URL = 'https://wrapflix.pages.dev';
export const SITE_NAME = 'Wrapflix';

const SOCIAL_IMAGE = {
  url: '/social-card.png',
  width: 1200,
  height: 630,
  alt: 'The Wrapflix wordmark over a red and amber barcode, with the line “Your Netflix year, played back as a season.”',
};

interface PageSeo {
  /** Extensionless, because Cloudflare Pages redirects `/help.html` to `/help`. */
  path: '/' | `/${string}`;
  title: string;
  description: string;
  /** False for screens that only show the visitor's own session: a crawler would index an empty page. */
  index: boolean;
}

export const PAGES = {
  home: {
    path: '/',
    title: 'Wrapflix · Your Netflix year, wrapped (unofficial)',
    description:
      'Turn your Netflix viewing history into a year in review that plays like a TV season, then share it as a poster. Free, unofficial and read on your device.',
    index: true,
  },
  help: {
    path: '/help',
    title: 'How to download your Netflix viewing history',
    description:
      'Download your Netflix viewing history as a CSV in about a minute, on a phone or computer, and see which file to choose if you want playback hours.',
    index: true,
  },
  privacy: {
    path: '/privacy',
    title: 'Privacy: your file stays on this device',
    description:
      'What Wrapflix keeps in your browser, which title names it looks up for artwork and genres, how the ratings counter works, and how to clear your data.',
    index: true,
  },
  recap: {
    path: '/recap',
    title: 'My season',
    description: 'Play your Netflix year as a season of short episodes, see all the stats behind it, and manage the data saved in this browser.',
    index: false,
  },
  studio: {
    path: '/studio',
    title: 'Make a post',
    description: 'Pick an episode, a color theme and a size, then save your Netflix year as a poster drawn on your device.',
    index: false,
  },
} as const satisfies Record<string, PageSeo>;

/**
 * A page's full metadata. Next replaces nested objects such as `openGraph` instead of merging them
 * with the layout's, so every page gets the complete set from here.
 */
export function pageMetadata(page: PageSeo): Metadata {
  const { path, title, description, index } = page;
  // The home title already carries the name; the layout's template adds it to the others.
  const home = path === '/';
  const social = home ? title : `${title} · ${SITE_NAME}`;
  return {
    title: home ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    ...(index ? {} : { robots: { index: false, follow: true } }),
    openGraph: { type: 'website', siteName: SITE_NAME, locale: 'en_US', url: path, title: social, description, images: [SOCIAL_IMAGE] },
    twitter: { card: 'summary_large_image', title: social, description, images: [SOCIAL_IMAGE] },
  };
}

/** Structured data for the home page. It states only what the site itself says: no ratings or reviews. */
export function homeJsonLd(): string {
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, url: `${SITE_URL}/`, name: SITE_NAME, inLanguage: 'en' },
      {
        '@type': 'WebApplication',
        '@id': `${SITE_URL}/#app`,
        url: `${SITE_URL}/`,
        name: SITE_NAME,
        description: PAGES.home.description,
        image: `${SITE_URL}${SOCIAL_IMAGE.url}`,
        applicationCategory: 'EntertainmentApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        isPartOf: { '@id': `${SITE_URL}/#website` },
      },
    ],
  };
  // Escaped so no string can ever close the script element early.
  return JSON.stringify(graph).replace(/</g, '\\u003c');
}
