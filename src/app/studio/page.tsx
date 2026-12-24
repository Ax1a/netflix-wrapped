import type { Metadata } from 'next';
import { StudioScreen } from '@/features/studio/StudioScreen';
import { PAGES, pageMetadata } from '../seo';

export const metadata: Metadata = pageMetadata(PAGES.studio);

export default function Page() {
  return <StudioScreen />;
}
