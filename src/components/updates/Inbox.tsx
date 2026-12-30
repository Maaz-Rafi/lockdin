'use client';

import Link from 'next/link';
import {DocumentLink} from '@/components/layout/DocumentLink';
import {Bell,BookOpen,CalendarDays,MessageCircle,Swords,X} from 'lucide-react';
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {button,card,hubFetch} from '@/components/hub/ui';
import {usePrivateSignal} from './realtime';
import type {InboxItem} from '@/lib/student-updates';

const api='/api/student/notifications';
type InboxPage={items:InboxItem[];unread:number};
type InboxState=InboxPage&{error:string;refresh:()=>Promise<void>;mark:(action:string,key?:string)=>Promise<boolean>};
const InboxContext=createContext<InboxState|null>(null);

async function claimToast(owner:string,key:string) {
  const claim=()=>{
    if(document.hidden||!document.hasFocus())return false;
    const storage='lockdin-notification-toasts:'+owner;
    try {
      const parsed:unknown=JSON.parse(localStorage.getItem(storage)??'[]');
      const seen=Array.isArray(parsed)?parsed:[];
      if(seen.includes(key))return false;
      localStorage.setItem(storage,JSON.stringify([...seen.slice(-199),key]));
    } catch {}
    return true;
  };
  return navigator.locks?navigator.locks.request('lockdin-toast:'+owner,claim):claim();
}

export function InboxProvider({children,owner}:{children:ReactNode;owner:string}) {
  const [state,setState]=useState<InboxPage>({items:[],unread:0});
  const [error,setError]=useState('');
  const [queue,setQueue]=useState<InboxItem[]>([]);
  const [toast,setToast]=useState<InboxItem|null>(null);
  const [battle,setBattle]=useState(false);
  const known=useRef<Set<string>|null>(null);
  const version=useRef(0);
  const lastFetchAt=useRef(0);
  const refresh=useCallback(async()=>{
    if(document.hidden)return;
    lastFetchAt.current=Date.now();
    const request=++version.current;
    try{
      const data=await hubFetch<InboxPage>(api);
      if(request!==version.current)return;
      const recent=data.items.slice(0,30);
      const unseen=known.current?recent.filter(item=>!item.read_at&&!known.current?.has(item.key)):[];
      known.current=new Set([...(known.current??[]),...recent.map(item=>item.key)].slice(-300));
      setState({items:recent,unread:data.unread});setError('');
      if(unseen.length){setQueue(items=>[...items,...unseen.reverse()].slice(-8));window.dispatchEvent(new Event('inbox-data-changed'));}
    }catch(problem){if(request===version.current){setError(problem instanceof Error?problem.message:'Notifications unavailable.');setState({items:[],unread:0});setQueue([]);setToast(null);}}
  },[]);
  // The list was just read when the live line opens, so it is not read twice on every page load.
  usePrivateSignal('inbox:'+owner,reason=>{if(reason==='changed'||Date.now()-lastFetchAt.current>8000)void refresh();});
  useEffect(()=>{
    const run=()=>void refresh();
    const passive=()=>{if(Date.now()-lastFetchAt.current>=15000)void refresh();};
    const phase=(event:Event)=>setBattle((event as CustomEvent<boolean>).detail===true);
    const initial=window.setTimeout(run,0);
    // Realtime is the primary update path; polling is only a bounded fallback.
    const interval=window.setInterval(run,60000);
    window.addEventListener('focus',passive);window.addEventListener('inbox-refresh',run);window.addEventListener('battle-question',phase);
    document.addEventListener('visibilitychange',passive);
    return()=>{window.clearTimeout(initial);window.clearInterval(interval);window.removeEventListener('focus',passive);
      window.removeEventListener('inbox-refresh',run);window.removeEventListener('battle-question',phase);document.removeEventListener('visibilitychange',passive);};
  },[refresh]);
  useEffect(()=>{
    if(battle||toast||!queue.length||document.hidden)return;
    let active=true;
    const next=queue[0];
    const show=async()=>{
      if(document.hidden||!document.hasFocus()||!active)return;
      const won=await claimToast(owner,next.key).catch(()=>false);
      if(!active)return;
      setQueue(items=>items.filter(item=>item.key!==next.key));
      if(won&&state.items.some(item=>item.key===next.key&&!item.read_at))setToast(next);
    };
    const timer=window.setTimeout(()=>void show(),150);
    const focus=()=>void show();
    window.addEventListener('focus',focus);
    return()=>{active=false;window.clearTimeout(timer);window.removeEventListener('focus',focus);};
  },[battle,owner,queue,state.items,toast]);
  useEffect(()=>{
    if(!toast)return;
    const timer=window.setTimeout(()=>setToast(null),6000);
    return()=>window.clearTimeout(timer);
  },[toast]);
  const mark=useCallback(async(action:string,key?:string)=>{
    try{
      await hubFetch(api,{action,key,cutoff:state.items[0]?.created_at});
      await refresh();
      window.dispatchEvent(new Event('inbox-updated'));
      return true;
    }catch(problem){setError(problem instanceof Error?problem.message:'Notification could not be updated.');return false;}
  },[refresh,state.items]);
  const visible=toast&&!battle&&state.items.some(item=>item.key===toast.key&&!item.read_at);
  return <InboxContext.Provider value={{...state,error,refresh,mark}}>
    {children}
    {visible&&<div className={card+' fixed right-3 top-[4.5rem] z-50 w-[min(23rem,calc(100vw-1.5rem))] shadow-xl motion-safe:animate-in motion-safe:fade-in'} role="status">
      <div className="flex justify-between gap-3"><span className="flex items-center gap-2 font-semibold text-[var(--text)]"><Icon kind={toast.kind}/>{toast.title}</span>
        <button type="button" aria-label="Close notification popup" onClick={()=>setToast(null)}><X size={17}/></button></div>
      <p className="mt-2 line-clamp-2 break-words text-sm text-[var(--text-2)]">{toast.description}</p>
      {toast.href&&<DocumentLink href={toast.href} className="mt-2 inline-block text-xs text-[var(--accent-text)]" onClick={()=>{setToast(null);void mark('read',toast.key);}}>Open notification</DocumentLink>}
    </div>}
  </InboxContext.Provider>;
}

function useInbox(){
  const value=useContext(InboxContext);
  if(!value)throw Error('Notifications require the student layout.');
  return value;
}
function Icon({kind}:{kind:string}){
  const Item=kind==='academic'?BookOpen:kind==='event'?CalendarDays:(kind==='community'||kind==='feedback')?MessageCircle:kind==='battle'?Swords:Bell;
  return <Item size={16} aria-hidden="true" className="shrink-0 text-[var(--accent-text)]"/>;
}
function relative(time:string){
  const mins=Math.max(0,Math.floor((Date.now()-Date.parse(time))/60000));
  return mins<1?'Just now':mins<60?mins+'m ago':mins<1440?Math.floor(mins/60)+'h ago':Math.floor(mins/1440)+'d ago';
}

function Items({items}:{items:InboxItem[]}){
  const {mark}=useInbox();
  return <ul className="space-y-2">{items.map(item=><li key={item.key}
    className={'rounded-lg border p-2 '+(item.read_at?'border-[var(--line)]':'border-[var(--accent)] bg-[var(--accent-soft)]')}>
    <div className="flex items-start gap-2"><Icon kind={item.kind}/><div className="min-w-0 flex-1">
      {item.href?<DocumentLink href={item.href} className="break-words text-sm font-semibold hover:text-[var(--accent-text)]" onClick={()=>void mark('read',item.key)}>{item.title}</DocumentLink>:
        <p className="break-words text-sm font-semibold">{item.title}</p>}
      <p className="mt-1 whitespace-pre-wrap break-words text-xs text-[var(--text-2)]">{item.description}</p>
      <time className="text-xs text-[var(--text-3)]" dateTime={item.created_at}>{relative(item.created_at)}</time>
    </div></div>
    <div className="mt-2 flex flex-wrap gap-1">
      {!item.read_at&&<button type="button" className={button} onClick={()=>void mark('read',item.key)}>Mark read</button>}
      <button type="button" className={button} onClick={()=>void mark('dismiss',item.key)}>Dismiss</button>
    </div>
  </li>)}</ul>;
}

export function NotificationBell() {
  const {items,unread,error,mark}=useInbox();
  const [open,setOpen]=useState(false);
  const wrapper=useRef<HTMLDivElement>(null);
  const toggle=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    const close=(event:PointerEvent)=>{if(!wrapper.current?.contains(event.target as Node))setOpen(false);};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);toggle.current?.focus();}};
    document.addEventListener('pointerdown',close);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',key);};
  },[open]);
  return <div ref={wrapper}>
    <button type="button" ref={toggle} className={button+' relative min-h-11 min-w-11'} aria-label={'Notifications'+(unread?' ('+unread+' unread)':'')}
      aria-expanded={open} aria-controls="notification-popover" onClick={()=>setOpen(!open)}><Bell size={16}/>
      {!!unread&&<span className="absolute -right-1 -top-1 rounded-full bg-[var(--accent)] px-1 text-xs font-bold text-[var(--on-accent)]">{unread>99?'99+':unread}</span>}</button>
    {open&&<section id="notification-popover" aria-label="Recent notifications"
      className={card+' absolute right-2 top-[3.75rem] z-40 grid max-h-[70dvh] w-[min(24rem,calc(100vw-1rem))] gap-2 overflow-auto shadow-xl sm:right-16'}>
      <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Notifications</h2>
        {!!unread&&<button type="button" className={button} onClick={()=>void mark('all')}>Mark all read</button>}</div>
      {error&&<p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
      {!items.length&&!error&&<p className="text-sm text-[var(--text-2)]">You’re all caught up.</p>}
      <Items items={items.slice(0,5)}/>
      <Link href="/notifications" className="text-sm text-[var(--accent-text)]" onClick={()=>setOpen(false)}>View all notifications</Link>
    </section>}
  </div>;
}

export function NotificationInbox(){
  const {items,unread,error,mark}=useInbox();
  const [older,setOlder]=useState<InboxItem[]>([]);
  const [more,setMore]=useState(true);
  const [loading,setLoading]=useState(false);
  const [pageError,setPageError]=useState('');
  const current=[...new Map([...items,...older].map(item=>[item.key,item])).values()];
  const last=current.at(-1);
  const load=async()=>{
    if(!last)return;
    setLoading(true);setPageError('');
    try{
      const data=await hubFetch<InboxPage>(api+'?'+new URLSearchParams({before:last.created_at,key:last.key}));
      setOlder(previous=>[...previous,...data.items.slice(0,30)]);setMore(data.items.length>30);
    }catch{setPageError('Older notifications could not load.');}
    finally{setLoading(false);}
  };
  useEffect(()=>{
    const reset=()=>{setOlder([]);setMore(true);};
    window.addEventListener('inbox-updated',reset);
    window.addEventListener('focus',reset);
    return()=>{window.removeEventListener('inbox-updated',reset);window.removeEventListener('focus',reset);};
  },[]);
  return <section className="mx-auto grid max-w-2xl gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-bold">Notifications</h1>
      <button type="button" className={button} disabled={!unread} onClick={()=>void mark('all')}>Mark all read</button></div>
    {(error||pageError)&&<p role="alert" className="text-sm text-[var(--danger)]">{error||pageError}</p>}
    {!current.length&&!error&&<p className={card}>You’re all caught up.</p>}
    <Items items={current}/>
    {more&&current.length>=30&&<button type="button" className={button} disabled={loading} onClick={()=>void load()}>{loading?'Loading…':'Load older notifications'}</button>}
  </section>;
}
