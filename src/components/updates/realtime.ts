'use client';

import {useEffect,useRef,useState} from 'react';
/** `open`: the live line just started, so anything sent before it may have been missed. `changed`: there is news. */
export type SignalReason='open'|'changed';

export function usePrivateSignal(topic:string|null,onChange:(reason:SignalReason)=>void) {
  const [status,setStatus]=useState<'connecting'|'connected'|'reconnecting'|'unavailable'>('connecting');
  const current=useRef(onChange);
  useEffect(()=>{current.current=onChange;},[onChange]);
  useEffect(()=>{
    if(!topic)return;
    let alive=true;
    let timer:number|undefined;
    let close=()=>{};
    const connecting=window.setTimeout(()=>{if(alive)setStatus('connecting');},0);
    const invalidate=(reason:SignalReason)=>{window.clearTimeout(timer);timer=window.setTimeout(()=>current.current(reason),100);};
    // The page is drawn and usable first. The live line is loaded after that.
    void import('@/lib/supabase/client').then(async({createClient})=>{
      if(!alive)return;
      const client=createClient();
      const channel=client.channel(topic,{config:{private:true}});
      const {data:{subscription}}=client.auth.onAuthStateChange((_event,session)=>{
        if(session)void client.realtime.setAuth(session.access_token);
        else if(alive){setStatus('unavailable');void client.removeChannel(channel);}
      });
      close=()=>{subscription.unsubscribe();void client.removeChannel(channel);};
      const {data}=await client.auth.getSession();
      if(!data.session||!alive){if(alive)setStatus('unavailable');return;}
      await client.realtime.setAuth(data.session.access_token);
      if(!alive)return;
      channel.on('broadcast',{event:'changed'},()=>invalidate('changed')).subscribe(next=>{
        if(!alive)return;
        if(next==='SUBSCRIBED'){setStatus('connected');invalidate('open');}
        else if(next==='CHANNEL_ERROR'||next==='TIMED_OUT'){setStatus('reconnecting');invalidate('open');}
        else if(next==='CLOSED')setStatus('unavailable');
      });
    }).catch(()=>{if(alive)setStatus('unavailable');});
    return()=>{alive=false;close();window.clearTimeout(connecting);window.clearTimeout(timer);};
  },[topic]);
  return status;
}
