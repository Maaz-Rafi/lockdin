import { Suspense } from 'react';
import { Workspace } from '@/components/hub/Workspace';
import { PageShell } from '@/components/layout/PageShell';

export default function CommunityPage() {
  return <PageShell workspace><Suspense fallback={<p role="status">Loading Community…</p>}><Workspace/></Suspense></PageShell>;
}
