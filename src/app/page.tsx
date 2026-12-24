import type { Metadata } from 'next';
import { HomeScreen } from '@/features/import/HomeScreen';
import { PAGES, homeJsonLd, pageMetadata } from './seo';

export const metadata: Metadata = pageMetadata(PAGES.home);

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: homeJsonLd() }} />
      <HomeScreen />
    </>
  );
}
