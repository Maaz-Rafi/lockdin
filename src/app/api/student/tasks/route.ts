import { body,failure,json,LearningError,mutationOrigin,rateLimit,studentContext } from '@/lib/learning/server';
import { oneOf,plain,uuid,value } from '@/lib/hub/server';

export async function GET() {
  try {
    const {db,profile}=await studentContext();
    const tasks=value(await db.from('student_tasks').select('id,title,description,subject_id,due_date,priority,completed')
      .eq('student_id',profile.id).is('deleted_at',null).order('position').order('id'));
    return json({tasks});
  } catch(error){return failure(error);}
}
export async function POST(request:Request) {
  try {
    mutationOrigin(request);
    const {db,profile}=await studentContext();
    await rateLimit(db,'tasks:'+profile.id,120,60);
    const input=await body(request,4096);
    const action=oneOf(input.action,['create','edit','complete','delete','restore','up','down','clear'],'task action');
    const id=action==='create'||action==='clear'?null:uuid(input.id,'task');
    const data:Record<string,unknown>={};
    if(action==='create'||action==='edit'){
      const date=input.due_date;
      if(date!=null&&date!==''&&(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
        !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))
        throw new LearningError(400,'Choose a valid due date.');
      Object.assign(data,{title:plain(input.title,160,'task title',true),description:plain(input.description,1500,'description'),
        subject_id:input.subject_id?uuid(input.subject_id,'subject'):null,due_date:date||null,
        priority:oneOf(input.priority??'medium',['low','medium','high'],'priority')});
    }
    if(action==='complete'){
      if(typeof input.completed!=='boolean')throw new LearningError(400,'Choose a valid completion state.');
      data.completed=input.completed;
    }
    return json({id:value(await db.rpc('change_student_task',{p_student:profile.id,p_action:action,p_id:id,p_data:data}))});
  } catch(error){return failure(error);}
}
