import type { Metadata } from 'next';
import { StudioScreen } from '@/features/studio/StudioScreen';

export const metadata: Metadata = { title: 'Make a post · After Credits' };

export default function Page() {
  return <StudioScreen />;
}
