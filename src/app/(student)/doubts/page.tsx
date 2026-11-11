import { CommunityFeed } from '@/components/learning/CommunityFeed';
import { Suspense } from 'react';
export default function DoubtsPage() {
  return <Suspense fallback={<p>Loading doubts…</p>}><CommunityFeed kind="doubt" /></Suspense>;
}
