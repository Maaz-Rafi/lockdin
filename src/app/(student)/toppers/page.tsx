import { CommunityFeed } from '@/components/learning/CommunityFeed';
import { Shimmer } from '@/components/ui/Shimmer';
import { Suspense } from 'react';
export default function ToppersPage() {
  return <Suspense fallback={<Shimmer label="Loading advice…" className="p-6" />}><CommunityFeed kind="topper" /></Suspense>;
}
