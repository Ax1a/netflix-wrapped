import type { Metadata } from 'next';
import { RecapScreen } from '@/features/recap/RecapScreen';
import { PAGES, pageMetadata } from '../seo';

export const metadata: Metadata = pageMetadata(PAGES.recap);

export default function Page() {
  return <RecapScreen />;
}
