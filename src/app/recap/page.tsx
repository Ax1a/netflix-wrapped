import type { Metadata } from 'next';
import { RecapScreen } from '@/features/recap/RecapScreen';

export const metadata: Metadata = { title: 'My season · Wrapflix' };

export default function Page() {
  return <RecapScreen />;
}
