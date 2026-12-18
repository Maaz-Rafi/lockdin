import { PageShell } from '@/components/layout/PageShell';
import { MemoryLabView } from '@/components/guide/MemoryLabView';

export const dynamic = 'force-dynamic';

export default function MemoryLabPage() {
  return (
    <PageShell>
      <MemoryLabView />
    </PageShell>
  );
}
