import { PageShell } from '@/components/layout/PageShell';
import { WatchInsteadView } from '@/components/guide/WatchInsteadView';
import { studentContext } from '@/lib/learning/server';

export const dynamic = 'force-dynamic';

export default async function WatchInsteadPage() {
  await studentContext();
  return (
    <PageShell>
      <WatchInsteadView />
    </PageShell>
  );
}
