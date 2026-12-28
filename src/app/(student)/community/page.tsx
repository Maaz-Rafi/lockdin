import { Suspense } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { Workspace } from '@/components/hub/Workspace';
import { PageShell } from '@/components/layout/PageShell';

export default function CommunityPage() {
  return <PageShell workspace><Suspense fallback={<Shimmer label="Loading Community…" kind="chat" />}><Workspace/></Suspense></PageShell>;
}
