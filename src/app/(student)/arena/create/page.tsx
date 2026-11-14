import {PageShell} from '@/components/layout/PageShell';
import {CreateBattle} from '@/components/battles/Battles';

export default async function CreateBattlePage({searchParams}:{searchParams:Promise<{subject?:string;count?:string}>}){
  const {subject,count}=await searchParams;
  return <PageShell><CreateBattle initialSubject={typeof subject==='string'?subject:''} initialCount={count==='10'?'10':'5'}/></PageShell>;
}
