import type { Metadata, Viewport } from 'next';
import '@fontsource/bebas-neue/400.css';
import '@fontsource-variable/fraunces/index.css';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@fontsource-variable/figtree/index.css';
import '@fontsource/space-mono/400.css';
import '@fontsource/space-mono/700.css';
import './globals.css';
import { SessionProvider } from '@/features/recap/SessionProvider';
import { PAGES, SITE_NAME, SITE_URL } from './seo';

/**
 * Defaults for every route, the 404 page included, so nothing page-specific belongs here: a canonical
 * or an `index` rule set at this level would also apply to pages that must not have one.
 */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: { default: PAGES.home.title, template: `%s · ${SITE_NAME}` },
  description: PAGES.home.description,
  referrer: 'no-referrer',
};

export const viewport: Viewport = {
  themeColor: '#141414',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
