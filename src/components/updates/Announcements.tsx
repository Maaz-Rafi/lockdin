'use client';

import {DocumentLink} from '@/components/layout/DocumentLink';
import {useEffect,useState} from 'react';
import {Megaphone,ChevronLeft,ChevronRight} from 'lucide-react';
import {button,card,hubFetch} from '@/components/hub/ui';
import type {Notice} from '@/lib/student-updates';

export function Announcements({publicHome=false}:{publicHome?:boolean}){
  const [items,setItems]=useState<Notice[]>([]);
  const [slide,setSlide]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    let lastAt=0;
    const refresh=(force=false)=>{
      const now=Date.now();
      if(!force&&now-lastAt<20000)return;
      lastAt=now;
      void hubFetch<{items:Notice[]}>(publicHome?'/api/announcements':'/api/student/notifications?announcements=1',undefined,abort.signal)
        .then(data=>{if(!abort.signal.aborted)setItems(data.items);}).catch(()=>{if(!abort.signal.aborted)setItems([]);});
    };
    const passive=()=>refresh(false);
    const forced=()=>refresh(true);
    forced();
    const timer=window.setInterval(forced,60000);
    window.addEventListener('focus',passive);window.addEventListener('inbox-updated',forced);window.addEventListener('inbox-data-changed',forced);
    return()=>{abort.abort();window.clearInterval(timer);window.removeEventListener('focus',passive);window.removeEventListener('inbox-updated',forced);
      window.removeEventListener('inbox-data-changed',forced);};
  },[publicHome]);
  const index=Math.min(slide,Math.max(0,items.length-1));
  const item=items[index];
  if(!item)return null;
  return <section className={card+' grid gap-2'} aria-label="Announcements">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Megaphone size={16} className="text-[var(--accent)]"/> What’s new</h2>
      {items.length>1&&<div className="flex items-center gap-2"><button type="button" className={button} aria-label="Previous announcement"
        onClick={()=>setSlide((index+items.length-1)%items.length)}><ChevronLeft size={14}/></button>
        <span className="text-xs" aria-live="polite">{index+1} / {items.length}</span>
        <button type="button" className={button} aria-label="Next announcement" onClick={()=>setSlide((index+1)%items.length)}><ChevronRight size={14}/></button></div>}
    </div>
    <article className="min-w-0 text-sm"><h3 className="break-words font-semibold">{item.title}</h3>
      <p className="mt-1 whitespace-pre-wrap break-words text-[var(--text-2)]">{item.body}</p>
      <time dateTime={item.sent_at} className="mr-3 text-xs text-[var(--text-3)]">{new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'}).format(new Date(item.sent_at))}</time>
      {item.destination&&<DocumentLink className="text-xs text-[var(--accent)]" href={item.destination}>Open announcement link</DocumentLink>}</article>
  </section>;
}
