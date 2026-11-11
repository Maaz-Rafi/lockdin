import { CommunityFeed } from '@/components/learning/CommunityFeed';
import { Suspense } from 'react';
export default function ToppersPage() {
  return <Suspense fallback={<p>Loading advice…</p>}><CommunityFeed kind="topper" /></Suspense>;
}
