import type { Metadata, Viewport } from 'next';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource-variable/bricolage-grotesque/index.css';
import './globals.css';
import { SessionProvider } from '@/features/recap/SessionProvider';

export const metadata: Metadata = {
  title: 'After Credits · an independent recap for your Netflix viewing history',
  description:
    'Turn your Netflix viewing-history CSV into a short animated year recap and a poster for stories and feed posts. Your file stays on your device.',
  referrer: 'no-referrer',
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: '#151317',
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
