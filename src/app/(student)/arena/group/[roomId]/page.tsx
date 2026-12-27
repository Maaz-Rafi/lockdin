import { PageShell } from '@/components/layout/PageShell';
import { GroupBattleRoom } from '@/components/battles/GroupBattles';

export default async function GroupBattleRoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  return (
    <PageShell bleed>
      <GroupBattleRoom roomId={roomId} />
    </PageShell>
  );
}
