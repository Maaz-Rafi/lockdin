'use client';

import {useEffect,useRef} from 'react';
import {createClient} from '@/lib/supabase/client';

export function usePrivateSignal(topic:string|null,onChange:()=>void) {
  const current=useRef(onChange);
  useEffect(()=>{current.current=onChange;},[onChange]);
  useEffect(()=>{
    if(!topic)return;
    const client=createClient();
    let alive=true;
    let timer:number|undefined;
    const invalidate=()=>{window.clearTimeout(timer);timer=window.setTimeout(()=>current.current(),100);};
    const channel=client.channel(topic,{config:{private:true}});
    void client.auth.getSession().then(async({data})=>{
      if(!data.session||!alive)return;
      await client.realtime.setAuth(data.session.access_token);
      if(!alive)return;
      channel.on('broadcast',{event:'changed'},invalidate).subscribe(status=>{if(status==='SUBSCRIBED')invalidate();});
    }).catch(()=>{});
    return()=>{alive=false;window.clearTimeout(timer);void client.removeChannel(channel);};
  },[topic]);
}
