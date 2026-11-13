import { createClient } from '@supabase/supabase-js';
import { failure,json,LearningError } from '@/lib/learning/server';

export async function GET() {
  try{
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if(!url||!key)throw new LearningError(503,'Announcements are unavailable.');
    const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(url,init)=>
      fetch(url,{...init,cache:'no-store',signal:AbortSignal.timeout(8000)})}});
    const result=await db.rpc('public_announcement');
    if(result.error)throw result.error;
    return json({items:result.data??[]});
  }catch(error){return failure(error);}
}
