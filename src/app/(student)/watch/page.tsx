import { PageShell } from '@/components/layout/PageShell';
import { WatchInsteadView } from '@/components/guide/WatchInsteadView';

export const dynamic = 'force-dynamic';

export default function WatchInsteadPage() {
  return (
    <PageShell>
      <WatchInsteadView />
    </PageShell>
  );
}
