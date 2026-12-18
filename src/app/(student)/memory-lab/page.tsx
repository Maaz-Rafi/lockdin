import { PageShell } from '@/components/layout/PageShell';
import { MemoryLabView } from '@/components/guide/MemoryLabView';
import { studentContext } from '@/lib/learning/server';

export const dynamic = 'force-dynamic';

export default async function MemoryLabPage() {
  await studentContext();
  return (
    <PageShell>
      <MemoryLabView />
    </PageShell>
  );
}
