import { CommunityFeed } from '@/components/learning/CommunityFeed';
import { Shimmer } from '@/components/ui/Shimmer';
import { Suspense } from 'react';
export default function DoubtsPage() {
  return <Suspense fallback={<Shimmer label="Loading doubts…" className="p-6" />}><CommunityFeed kind="doubt" /></Suspense>;
}
