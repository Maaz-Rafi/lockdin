import {body,failure,json,LearningError,workerContext} from '@/lib/learning/server';
import {checked,rescueBucket} from '@/lib/rescue/server';
import {id,int} from '@/lib/rescue/validation';
import {randomUUID} from 'node:crypto';

export async function POST(request:Request){
  try{
    const {db}=await workerContext(request);
    const input=await body(request,8000);
    const storage=db.storage.from(rescueBucket);
    const now=new Date().toISOString();
    if(input.action==='claim'){
      const job=checked(await db.from('rescue_files').select('id,size,render_state').eq('purpose','quiz').eq('verified',true)
        .or('render_state.eq.queued,and(render_state.eq.processing,render_until.lt.'+now+')').order('created_at').limit(1).maybeSingle());
      if(!job)return json({job:null});
      const lease=randomUUID();
      const claimed=checked(await db.from('rescue_files').update({render_state:'processing',render_lease:lease,render_until:new Date(Date.now()+180000).toISOString()})
        .eq('id',job.id).or('render_state.eq.queued,and(render_state.eq.processing,render_until.lt.'+now+')').select('id').maybeSingle());
      if(!claimed)return json({job:null});
      const download=checked(await storage.createSignedUrl(job.id,90));
      return json({job:{id:job.id,bytes:job.size,lease,download:download?.signedUrl}});
    }
    const file=id(input.id), lease=id(input.lease);
    const current=checked(await db.from('rescue_files').select('id').eq('id',file).eq('render_lease',lease)
      .eq('render_state','processing').gt('render_until',now).maybeSingle());
    if(!current)throw new LearningError(409,'This render job expired.');
    if(input.action==='fail'){
      checked(await db.from('rescue_files').update({render_state:'failed'}).eq('id',file).eq('render_lease',lease));
      return json({ok:true});
    }
    const pages=int(input.pages,1,40), prefix=file+'/'+lease;
    if(input.action==='tickets'){
      const tickets=await Promise.all(Array.from({length:pages},(_,index)=>storage.createSignedUploadUrl(prefix+'/'+(index+1)+'.jpg',{upsert:false})
        .then(result=>checked(result)?.signedUrl)));
      return json({tickets});
    }
    if(input.action==='complete'){
      const objects=checked(await storage.list(prefix,{limit:41}))??[];
      if(objects.length!==pages||objects.some(object=>!/^\d+\.jpg$/.test(object.name)||!Number(object.metadata?.size))||
        Array.from({length:pages},(_,i)=>i+1).some(page=>!objects.some(object=>object.name===page+'.jpg'))||
        objects.reduce((sum,object)=>sum+Number(object.metadata?.size),0)>10*1024*1024)
        throw new LearningError(409,'Rendered files are incomplete.');
      checked(await db.from('rescue_files').update({render_state:'ready',page_count:pages}).eq('id',file).eq('render_lease',lease));
      return json({ok:true});
    }
    throw new LearningError(400,'Invalid worker action.');
  }catch(error){return failure(error);}
}
