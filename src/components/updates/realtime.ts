'use client';

import {useEffect,useRef,useState} from 'react';
import {createClient} from '@/lib/supabase/client';

export function usePrivateSignal(topic:string|null,onChange:()=>void) {
  const [status,setStatus]=useState<'connecting'|'connected'|'reconnecting'|'unavailable'>('connecting');
  const current=useRef(onChange);
  useEffect(()=>{current.current=onChange;},[onChange]);
  useEffect(()=>{
    if(!topic)return;
    const client=createClient();
    let alive=true;
    let timer:number|undefined;
    const connecting=window.setTimeout(()=>{if(alive)setStatus('connecting');},0);
    const invalidate=()=>{window.clearTimeout(timer);timer=window.setTimeout(()=>current.current(),100);};
    const channel=client.channel(topic,{config:{private:true}});
    const {data:{subscription}}=client.auth.onAuthStateChange((_event,session)=>{
      if(session)void client.realtime.setAuth(session.access_token);
      else if(alive){setStatus('unavailable');void client.removeChannel(channel);}
    });
    void client.auth.getSession().then(async({data})=>{
      if(!data.session||!alive){if(alive)setStatus('unavailable');return;}
      await client.realtime.setAuth(data.session.access_token);
      if(!alive)return;
      channel.on('broadcast',{event:'changed'},invalidate).subscribe(next=>{
        if(!alive)return;
        if(next==='SUBSCRIBED'){setStatus('connected');invalidate();}
        else if(next==='CHANNEL_ERROR'||next==='TIMED_OUT'){setStatus('reconnecting');invalidate();}
        else if(next==='CLOSED')setStatus('unavailable');
      });
    }).catch(()=>{if(alive)setStatus('unavailable');});
    return()=>{alive=false;subscription.unsubscribe();window.clearTimeout(connecting);window.clearTimeout(timer);void client.removeChannel(channel);};
  },[topic]);
  return status;
}
