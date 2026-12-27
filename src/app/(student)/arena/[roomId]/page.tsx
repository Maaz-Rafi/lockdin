import {PageShell} from '@/components/layout/PageShell';
import {BattleRoom} from '@/components/battles/Battles';

export default async function BattlePage({params}:{params:Promise<{roomId:string}>}){
  const {roomId}=await params;
  return <PageShell bleed><BattleRoom id={roomId}/></PageShell>;
}
