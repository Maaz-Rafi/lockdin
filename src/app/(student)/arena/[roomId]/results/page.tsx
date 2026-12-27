import {PageShell} from '@/components/layout/PageShell';
import {BattleRoom} from '@/components/battles/Battles';

export default async function BattleResultsPage({params}:{params:Promise<{roomId:string}>}){
  const {roomId}=await params;
  return <PageShell bleed><BattleRoom id={roomId} showResults/></PageShell>;
}
