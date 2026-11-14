import { WrittenExam } from '@/components/rescue/StudentRescue';

export default async function AttemptPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{subject?:string}>}){
  const [{id},{subject}]=await Promise.all([params,searchParams]);
  return <WrittenExam id={id} subject={typeof subject==='string'?subject:''}/>;
}
