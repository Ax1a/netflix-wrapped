import type { Metadata } from 'next';
import { RecapScreen } from '@/features/recap/RecapScreen';

export const metadata: Metadata = { title: 'Your recap · After Credits' };

export default function Page() {
  return <RecapScreen />;
}
