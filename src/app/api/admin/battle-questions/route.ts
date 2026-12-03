import { adminContext,body,failure,json,LearningError } from '@/lib/learning/server';
import {oneOf,uuid,value} from '@/lib/hub/server';
import {battleFields,criteria,proposeBattleQuestions} from '@/lib/learning/battles';

export const maxDuration=165;
export async function GET(request:Request){
  try{
    const {db}=await adminContext(request);
    const params=new URL(request.url).searchParams;
    if(params.has('rooms'))return json({rooms:value(await db.from('ranked_battles')
      .select('id,status,visibility,timer,difficulty,question_count,host_score,guest_score,created_at,subjects(name)')
      .order('created_at',{ascending:false}).limit(100))});
    const status=params.get('status');
    const questions=db.from('battle_bank').select(battleFields).order('created_at',{ascending:false}).limit(100);
    if(status)questions.eq('status',oneOf(status,['draft','approved','retired'],'status'));
    const [bank,reports,subjects,chapters,topics,approvedRows]=await Promise.all([questions,
      db.from('ranked_battle_reports').select('battle_id,round,reason,created_at').order('created_at',{ascending:false}).limit(50),
      db.from('subjects').select('id,name').eq('status','published').order('sort_order'),
      db.from('units').select('id,name,subject_id').eq('status','published').order('sort_order'),
      db.from('topics').select('id,name,unit_id').eq('status','published').eq('chapter_coverage',false).order('sort_order'),
      db.from('battle_bank').select('chapter_id,difficulty').eq('status','approved').limit(5000)]);
    const reportRows=value(reports)??[];
    const ids=[...new Set(reportRows.map(row=>row.battle_id))];
    const snapshots=ids.length?value(await db.from('ranked_battle_questions').select('battle_id,round,question_id,snapshot').in('battle_id',ids))??[]:[];
    const coverage:Record<string,{easy:number;medium:number;hard:number}>={};
    for(const row of value(approvedRows)??[]){
      const entry=coverage[row.chapter_id]??={easy:0,medium:0,hard:0};
      if(row.difficulty==='easy'||row.difficulty==='medium'||row.difficulty==='hard'){
        entry[row.difficulty as 'easy'|'medium'|'hard']+=1;
      }
    }
    return json({bank:value(bank),reports:reportRows.map(row=>({...row,question:snapshots.find(question=>
      question.battle_id===row.battle_id&&question.round===row.round)})),subjects:value(subjects),chapters:value(chapters),topics:value(topics),coverage});
  }catch(error){return failure(error);}
}
export async function POST(request:Request){
  try{
    const {db,actor}=await adminContext(request);
    const input=await body(request,3500);
    const action=oneOf(input.action,['generate','approve','retire'],'review action');
    if(action==='generate')return json(await proposeBattleQuestions(db,criteria(input),actor,request.signal));
    const id=uuid(input.id,'question');
    const result=value(await db.rpc('review_battle_question',{p_id:id,p_action:action,p_actor:actor}));
    if(!result)throw new LearningError(409,'The question or its source changed. Refresh the question bank.');
    return json({id});
  }catch(error){return failure(error);}
}
