import {PageShell} from '@/components/layout/PageShell';
import {CreateBattle} from '@/components/battles/Battles';

export default async function CreateBattlePage({searchParams}:{searchParams:Promise<{subject?:string;chapter?:string;difficulty?:string;count?:string;timer?:string}>}){
  const {subject,chapter,difficulty,count,timer}=await searchParams;
  return <PageShell bleed><CreateBattle initialSubject={typeof subject==='string'?subject:''} initialChapter={typeof chapter==='string'?chapter:''} initialDifficulty={difficulty==='easy'||difficulty==='hard'?difficulty:'medium'} initialCount={count==='10'||count==='15'?count:'5'} initialTimer={timer==='45'||timer==='60'?timer:'30'}/></PageShell>;
}
