import { PageShell } from '@/components/layout/PageShell';
import { Vault } from '@/components/learning/Vault';

export default async function VaultPage({ searchParams }: {
  searchParams: Promise<{ subject?: string; resource?: string; item?: string; page?: string }>;
}) {
  const query = await searchParams;
  const page = Number(query.page);
  return (
    <PageShell>
      <Vault key={`${query.resource ?? query.item ?? 'vault'}:${query.page ?? ''}`} subject={query.subject}
        open={query.resource} page={Number.isInteger(page) && page > 0 ? page : 1} item={query.item} />
    </PageShell>
  );
}
