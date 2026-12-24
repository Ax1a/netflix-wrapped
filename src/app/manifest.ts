import type { MetadataRoute } from 'next';

// Written once at build time: the site is a static export.
export const dynamic = 'force-static';

/** Name, colors and icons for bookmarks and phone home screens. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Wrapflix',
    short_name: 'Wrapflix',
    description: 'Your Netflix year, wrapped as a TV season. An unofficial fan project that runs in your browser.',
    start_url: '/',
    display: 'browser',
    background_color: '#141414',
    theme_color: '#141414',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
