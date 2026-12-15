import {PageShell} from '@/components/layout/PageShell';
import {CreateBattle} from '@/components/battles/Battles';

export default async function CreateBattlePage({searchParams}:{searchParams:Promise<{subject?:string;chapter?:string;difficulty?:string;count?:string}>}){
  const {subject,chapter,difficulty,count}=await searchParams;
  return <PageShell><CreateBattle initialSubject={typeof subject==='string'?subject:''} initialChapter={typeof chapter==='string'?chapter:''} initialDifficulty={difficulty==='easy'||difficulty==='hard'?difficulty:'medium'} initialCount={count==='10'||count==='15'?count:'5'}/></PageShell>;
}
