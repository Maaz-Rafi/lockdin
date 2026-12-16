import { PageShell } from '@/components/layout/PageShell';
import { CreateOrJoinGroupBattle } from '@/components/battles/GroupBattles';

export default function GroupBattleHubPage() {
  return (
    <PageShell>
      <CreateOrJoinGroupBattle />
    </PageShell>
  );
}
