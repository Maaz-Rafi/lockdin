'use client';

import Link from 'next/link';
import { Shimmer } from '@/components/ui/Shimmer';
import { useSearchParams } from 'next/navigation';
import { Bell, Hash, MessageSquare, PanelLeft, PanelRight, Search, Settings2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePrivateSignal } from '@/components/updates/realtime';
import { useAIAvailability } from '@/components/ai/use-ai-availability';
import type { Discussion, Message, Overview, Person, Space } from '@/lib/hub/shared';
import { LazyGuideMarkdown as GuideMarkdown } from '@/components/guide/LazyGuideMarkdown';
import { Composer } from './Composer';
import { ChatMessage } from './Messages';
import { Rooms, RoomControls, type Change } from './Rooms';
import { asText, button, card, field, HubError, hubFetch, Label, primary } from './ui';

const api='/api/student/community';
type View='channels'|'chat'|'activity';
type Activity='details'|'rooms'|'notifications'|'preferences';
const views=[['channels','Channels',PanelLeft],['chat','Chat',MessageSquare],['activity','Activity',PanelRight]] as const;

export function Workspace() {
  const params=useSearchParams();
  const requestedRoom=params.get('room');
  const token=params.get('invite');
  const [roomRequest,setRoomRequest]=useState(requestedRoom);
  const [overview,setOverview]=useState<Overview|null>(null);
  const [blocked,setBlocked]=useState<HubError|null>(null);
  const [spaceId,setSpaceId]=useState(params.get('space')??requestedRoom??'');
  const [mobile,setMobile]=useState<View>('chat');
  const [left,setLeft]=useState(true);
  const [right,setRight]=useState(true);
  const [activity,setActivity]=useState<Activity>('details');
  const [filter,setFilter]=useState('');
  const [error,setError]=useState('');
  const [joining,setJoining]=useState(false);
  const current=overview?.spaces.find(item=>item.id===spaceId);
  const fallback=overview?.spaces.find(item=>item.kind==='channel');
  const space=current&&(current.kind==='channel'||current.joined)?current:(!spaceId?fallback:undefined);

  const refresh=useCallback(async(signal?:AbortSignal)=>{
    try {
      const data=await hubFetch<Overview>(api,undefined,signal);
      if(signal?.aborted)return;
      setOverview(data);setBlocked(null);
    } catch(problem) {
      if(signal?.aborted)return;
      if(problem instanceof HubError&&[401,403].includes(problem.status)){setBlocked(problem);setOverview(null);}
      else setError(problem instanceof Error?problem.message:'Community is unavailable.');
    }
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    queueMicrotask(()=>{if(!controller.signal.aborted)void refresh(controller.signal);});
    const update=()=>{if(!document.hidden)void refresh(controller.signal);};
    const timer=window.setInterval(update,20000);
    window.addEventListener('focus',update);window.addEventListener('inbox-updated',update);
    return()=>{controller.abort();window.clearInterval(timer);window.removeEventListener('focus',update);window.removeEventListener('inbox-updated',update);};
  },[refresh]);

  const open=useCallback((id:string)=>{
    setSpaceId(id);setMobile('chat');setActivity('details');setRoomRequest(null);setError('');
  },[]);
  const markRead=useCallback((space:string)=>{
    setOverview(current=>current&&{...current,spaces:current.spaces.map(item=>item.id===space?{...item,unread:0}:item)});
    window.dispatchEvent(new Event('inbox-refresh'));
  },[]);
  const change:Change=useCallback(async<T,>(input:Record<string,unknown>)=>{
    try {
      const result=await hubFetch<T>(api,input);
      setError('');
      if(!['delete','vote','react','pin','mediaRemove','report'].includes(String(input.action)))await refresh();
      if(['mute','hide','preferences'].includes(String(input.action)))window.dispatchEvent(new Event('inbox-refresh'));
      return result;
    }catch(problem){
      setError(problem instanceof Error?problem.message:'Community action failed.');
      if(problem instanceof HubError&&[401,403,404].includes(problem.status))void refresh();
      return null;
    }
  },[refresh]);
  const [target,setTarget]=useState<{space:string;id:string}|null>(()=>{
    const space=params.get('space'),id=params.get('message');
    return space&&id?{space,id}:null;
  });
  const showActivity=(next:Activity)=>{setActivity(next);setMobile('activity');setRight(true);};
  const tryJoin=async(id:string,invite?:string)=>{
    setJoining(true);
    const joined=await change<{id:string}>({action:'join',space:id,token:invite});
    setJoining(false);
    if(joined){
      open(joined.id);
      if(invite) window.history.replaceState(null,'',window.location.pathname);
    }
  };
  const channels=(overview?.spaces??[]).filter(item=>item.kind==='channel'&&
    [item.name,item.description,item.category].some(value=>value.toLowerCase().includes(filter.trim().toLowerCase())));

  return <div className="mx-auto max-w-[105rem] space-y-3">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">Community</h1>
      {overview&&<div className="flex flex-wrap items-center gap-2">
        {overview.staff&&<Link className={button} href="/community/moderation">Moderation</Link>}
        <button className={button+' flex items-center gap-1'} onClick={()=>showActivity('notifications')}><Bell size={14}/> Notifications {overview.notifications.length>0&&'('+overview.notifications.length+')'}</button>
        <button className={button+' flex items-center gap-1'} onClick={()=>showActivity('preferences')}><Settings2 size={14}/> Preferences</button>
      </div>}
    </header>
    {error&&<div className="flex flex-wrap items-center gap-2 text-sm text-[var(--danger)]" role="alert">{error}
      <button className={button} onClick={()=>{setError('');void refresh();}}>Refresh Community</button></div>}
    {blocked&&<section className={card}><p>{blocked.message}</p>
      <div className="mt-3 flex gap-2">{/subscri/i.test(blocked.message)&&<Link href="/subscription-required" className={primary}>View subscription access</Link>}
        <button className={button} onClick={()=>void refresh()}>Check access</button></div>
    </section>}
    {!overview&&!blocked&&!error&&<Shimmer label="Loading Community…" kind="chat" />}
    {overview&&<>
      <nav className="grid grid-cols-3 gap-1 xl:hidden" aria-label="Community panels">
        {views.map(([view,label,Icon])=><button className={button+' flex items-center justify-center gap-1'} key={view} aria-pressed={mobile===view} onClick={()=>setMobile(view)}><Icon size={14}/>{label}</button>)}
      </nav>
      <div className="flex min-w-0 gap-2 xl:h-[calc(100dvh-10rem)] xl:min-h-[32rem]">
        <aside className={(mobile==='channels'?'block':'hidden')+' w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] xl:block xl:shrink-0 '+(left?'xl:w-56':'xl:w-11')}>
          <button type="button" className="m-2 hidden rounded-md p-2 hover:bg-[var(--surface-3)] xl:inline-flex" title={left?'Collapse channels':'Expand channels'} aria-label={left?'Collapse channels':'Expand channels'} aria-expanded={left} onClick={()=>setLeft(!left)}><PanelLeft size={17}/></button>
          <div className={'space-y-3 overflow-auto p-3 xl:max-h-[calc(100%-3rem)] '+(!left?'xl:hidden':'')}>
            <button className={primary+' w-full'} onClick={()=>showActivity('rooms')}>Browse Study Rooms</button>
            <Label text="Find a channel"><input className={field} value={filter} onChange={event=>setFilter(event.target.value)} placeholder="Channel or category"/></Label>
            {[...new Set(channels.map(item=>item.category))].map(category=><details key={category} open>
              <summary className="mb-1 cursor-pointer text-xs font-semibold uppercase tracking-wide text-[var(--text-2)]">{category}</summary>
              {channels.filter(item=>item.category===category).map(item=><button key={item.id}
                className={'flex w-full items-center gap-1.5 rounded-md px-2 py-2 text-left text-sm hover:bg-[var(--surface-3)] '+(space?.id===item.id?'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold':'')}
                aria-current={space?.id===item.id?'true':undefined} onClick={()=>open(item.id)}><Hash size={14} className="shrink-0"/>
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {item.muted&&<span className="text-xs text-[var(--text-2)]">Muted</span>}
                {!!item.unread&&!item.muted&&<span aria-label={item.unread+' unread'} className="rounded-full bg-[var(--accent)] px-1.5 text-xs font-semibold text-[var(--on-accent)]">{Math.min(99,item.unread)}</span>}</button>)}
            </details>)}
            {!channels.length&&<p className="text-sm text-[var(--text-2)]">No matching channels.</p>}
            {overview.spaces.some(item=>item.kind==='room'&&item.joined)&&<div>
              <h2 className="mb-1 text-xs font-semibold uppercase text-[var(--text-2)]">Joined rooms</h2>
              {overview.spaces.filter(item=>item.kind==='room'&&item.joined).map(item=><button key={item.id}
                className="block w-full truncate rounded-md px-2 py-2 text-left text-sm hover:bg-[var(--surface-3)]" aria-current={space?.id===item.id?'true':undefined} onClick={()=>open(item.id)}>{item.name}{item.unread&&!item.muted?' ('+item.unread+')':''}</button>)}
            </div>}
          </div>
        </aside>
        {space?<DiscussionPanel key={space.id} space={space} overview={overview} change={change} refresh={refresh} markRead={markRead} activity={activity}
          mobile={mobile} right={right} setRight={setRight} open={open} showActivity={showActivity}
          target={target?.space===space.id?target.id:null} setTarget={setTarget}/>:<>
          <section className={(mobile==='chat'?'block':'hidden')+' min-w-0 flex-1 self-start '+card+' xl:block'}>
            {roomRequest&&token?<><h2 className="font-semibold">Private Study Room invitation</h2>
              <p className="my-3 text-sm text-[var(--text-2)]">Redeem the invitation with your signed-in account.</p>
              <button className={primary} disabled={joining} onClick={()=>void tryJoin(roomRequest,token)}>{joining?'Joining…':'Join Study Room'}</button></>:
              current?.kind==='room'?<><h2 className="font-semibold">{current.name}</h2><p className="my-3 break-words text-sm">{current.description}</p>
                <button className={primary} disabled={joining} onClick={()=>void tryJoin(current.id)}>Join Study Room</button></>:
                <p className="text-sm text-[var(--text-2)]">Choose a channel or browse Study Rooms.</p>}
            {!!spaceId&&<button className={button+' ml-2'} onClick={()=>open(fallback?.id??'')}>Back to channels</button>}
          </section>
          <ActivityPanel mobile={mobile} right={right} setRight={setRight} activity={activity} showActivity={showActivity} overview={overview}
            open={open} change={change} setTarget={setTarget}/>
        </>}
      </div>
    </>}
  </div>;
}

function DiscussionPanel({space,overview,change,refresh,markRead,activity,mobile,right,setRight,open,showActivity,target,setTarget}:{
  space:Space;overview:Overview;change:Change;refresh:(signal?:AbortSignal)=>Promise<void>;activity:Activity;mobile:View;right:boolean;setRight:(value:boolean)=>void;
  open:(id:string)=>void;showActivity:(view:Activity)=>void;target:string|null;setTarget:(item:{space:string;id:string}|null)=>void;
  markRead:(space:string)=>void;
}) {
  const [discussion,setDiscussion]=useState<Discussion|null>(null);
  const [older,setOlder]=useState<Message[]>([]);
  const [olderCursor,setOlderCursor]=useState<string|null>(null);
  const [loadingMore,setLoadingMore]=useState(false);
  const [reply,setReply]=useState<Message|null>(null);
  const [search,setSearch]=useState('');
  const [query,setQuery]=useState('');
  const [outbox,setOutbox]=useState<Parameters<React.ComponentProps<typeof Composer>['onSend']>[0][]>([]);
  const [acknowledged,setAcknowledged]=useState<Message[]>([]);
  const [error,setError]=useState('');
  const [accessLost,setAccessLost]=useState(false);
  const lastRead=useRef<string|null>(null);
  const lastWindow=useRef<{url:string;newest:string}|null>(null);
  const lastTyping=useRef(0);
  const request=useRef(0);
  const jumpPending=useRef<string|null>(null);
  const list=useRef<HTMLUListElement>(null);
  const first=useRef(true);
  const anchor=target;
  const chatVisible=mobile==='chat';
  const historyUrl=useCallback((cursor?:string)=>{
    const params=new URLSearchParams({space:space.id});
    if(query)params.set('q',query);
    if(anchor)params.set('around',anchor);
    if(cursor)params.set('before',cursor);
    return api+'?'+params;
  },[space.id,query,anchor]);

  const load=useCallback(async(signal?:AbortSignal)=>{
    const version=++request.current;
    try{
      const data=await hubFetch<Discussion>(historyUrl(),undefined,signal);
      if(signal?.aborted||version!==request.current)return;
      const stick=first.current||Boolean(list.current&&list.current.scrollHeight-list.current.scrollTop-list.current.clientHeight<110);
      const newest=data.messages.at(-1)?.id;
      const previous=lastWindow.current;
      if(previous?.url===historyUrl() && data.cursor && !data.messages.some(message=>message.id===previous.newest)) {
        setOlder([]);setOlderCursor(null);
      }
      lastWindow.current=newest?{url:historyUrl(),newest}:null;
      setDiscussion(data);setError('');setAccessLost(false);
      const confirmed=new Set(data.messages.map(message=>message.id));
      const confirmedRequests=new Set(data.messages.map(message=>message.request_id).filter(Boolean));
      setAcknowledged(items=>items.filter(message=>!confirmed.has(message.id)));
      setOutbox(items=>items.filter(item=>!confirmedRequests.has(item.id)));
      if(anchor&&jumpPending.current!==anchor){
        jumpPending.current=anchor;
        requestAnimationFrame(()=>{
          const node=document.getElementById(`hub-msg-${anchor}`);
          node?.scrollIntoView({block:'center'});node?.focus({preventScroll:true});
        });
      }
      else if(stick){first.current=false;requestAnimationFrame(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight;});}
      if(!query&&!anchor&&newest&&newest!==lastRead.current&&!document.hidden&&(chatVisible||window.matchMedia('(min-width: 1280px)').matches)){
        lastRead.current=newest;
        void hubFetch(api,{action:'read',space:space.id}).then(()=>markRead(space.id)).catch(()=>{lastRead.current=null;});
      }
    }catch(problem){
      if(signal?.aborted||version!==request.current)return;
      setError(problem instanceof Error?problem.message:'Discussion failed to load.');
      if(problem instanceof HubError&&[401,403,404].includes(problem.status)){
        setDiscussion(null);setOlder([]);setOlderCursor(null);setReply(null);setAcknowledged([]);setOutbox([]);setAccessLost(true);void refresh();
      }
    }
  },[historyUrl,query,anchor,space.id,refresh,chatVisible,markRead]);
  useEffect(()=>{
    const controller=new AbortController();
    queueMicrotask(()=>{if(!controller.signal.aborted)void load(controller.signal);});
    const update=()=>{if(!document.hidden)void load(controller.signal);};
    const timer=window.setInterval(update,15000);
    window.addEventListener('focus',update);
    window.addEventListener('online',update);
    return()=>{controller.abort();window.clearInterval(timer);window.removeEventListener('focus',update);window.removeEventListener('online',update);};
  },[load]);

  const topic=discussion?.topic;
  const realtimeStatus=usePrivateSignal(topic??null,()=>void load());

  const presence=overview.preference.presence;
  const heartbeat=useCallback((typing=false)=>{
    if(accessLost||presence==='hidden'||document.hidden)return;
    if(typing&&Date.now()-lastTyping.current<3900)return;
    if(typing)lastTyping.current=Date.now();
    void hubFetch(api,{action:'presence',space:space.id,typing}).catch(()=>{});
  },[accessLost,presence,space.id]);
  useEffect(()=>{
    heartbeat();
    const timer=window.setInterval(()=>heartbeat(),30000);
    return()=>window.clearInterval(timer);
  },[heartbeat]);

  const more=async()=>{
    const cursor=olderCursor??discussion?.cursor;
    if(!cursor||loadingMore)return;
    const version=request.current;
    setLoadingMore(true);
    try {
      const data=await hubFetch<Discussion>(historyUrl(cursor));
      if(version!==request.current)return;
      const top=list.current?.scrollHeight??0;
      setOlder(items=>[...data.messages,...items]);
      setOlderCursor(data.cursor??'');
      requestAnimationFrame(()=>{if(list.current)list.current.scrollTop+=list.current.scrollHeight-top;});
    }catch(problem){setError(problem instanceof Error?problem.message:'Earlier messages are unavailable.');}
    finally{setLoadingMore(false);}
  };
  const messages=[...new Map([...older,...(!query&&!anchor?acknowledged:[]),...(discussion?.messages??[])].map(item=>[item.id,item])).values()]
    .sort((left,right)=>left.created_at.localeCompare(right.created_at)||left.id.localeCompare(right.id));
  const reset=()=>{setOlder([]);setOlderCursor(null);first.current=true;};
  const jumpTo=(id:string)=>{
    const node=document.getElementById(`hub-msg-${id}`);
    if(node&&!query&&!anchor){node.scrollIntoView({block:'center'});node.focus({preventScroll:true});return;}
    reset();setQuery('');setSearch('');setTarget({space:space.id,id});
  };
  const clearTarget=()=>{reset();jumpPending.current=null;setTarget(null);};
  function updateOutbox(entry:Parameters<React.ComponentProps<typeof Composer>['onSend']>[0]){
    if(entry.state==='saved'){
      setOutbox(items=>items.filter(item=>item.id!==entry.id));
      const message=entry.message;
      if(message)setAcknowledged(items=>[...items.filter(item=>item.id!==message.id),message]);
      else void load();
    }else{
      setOutbox(items=>[...items.filter(item=>item.id!==entry.id),entry]);
    }
    if(!query&&!anchor)requestAnimationFrame(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight;});
  }
  const changeMessage=async(input:Record<string,unknown>)=>{
    const result=await change(input);
    if(result){
      const id=input.message;
      if(input.action==='delete'||input.action==='hide'||input.action==='vote'||input.action==='react'){
        if(input.action==='hide')reset();
        else setOlder(items=>items.filter(item=>item.id!==id));
      }
      await load();
    }
    return Boolean(result);
  };
  return <>
    <section aria-label={space.name+' discussion'} className={(mobile==='chat'?'flex':'hidden')+' min-h-[63dvh] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] xl:flex xl:min-h-0'}>
      <header className="grid gap-2 border-b border-[var(--line)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="min-w-0 break-words font-semibold">{space.kind==='channel'?'# ':''}{space.name}</h2>
          <button className={button} onClick={()=>void change({action:'mute',space:space.id,muted:!space.muted})}>{space.muted?'Unmute':'Mute notifications'}</button></div>
        <form className="flex gap-1" role="search" onSubmit={event=>{event.preventDefault();clearTarget();setQuery(search.trim());}}>
          <input className={field} aria-label="Search this discussion" placeholder="Search this discussion" value={search} onChange={event=>setSearch(event.target.value)} maxLength={100}/>
          <button className={button} aria-label="Search messages"><Search size={16}/></button>
          {query&&<button type="button" className={button} onClick={()=>{setSearch('');setQuery('');reset();}}>Clear</button>}
        </form>
        {anchor&&<button className={button+' justify-self-start'} onClick={clearTarget}>Back to latest messages</button>}
      </header>
      <p className="px-3 pt-2 text-xs text-[var(--text-2)]" role="status" aria-live="polite">
        {realtimeStatus==='connected'?'Live updates connected':realtimeStatus==='reconnecting'?'Live updates reconnecting; server refresh is active':realtimeStatus==='unavailable'?'Live updates unavailable; server refresh is active':'Connecting to live updates…'}
      </p>
      {error&&<p className="px-3 pt-2 text-sm text-[var(--danger)]" role="alert">{error}</p>}
      <ul ref={list} className="min-h-[14rem] flex-1 space-y-1 overflow-y-auto p-3 max-xl:max-h-[58dvh]" aria-label="Messages">
        {(olderCursor??discussion?.cursor)&&<li><button className={button} disabled={loadingMore} onClick={()=>void more()}>{loadingMore?'Loading…':'Load earlier messages'}</button></li>}
        {!discussion&&!error&&<li><Shimmer label="Loading messages…" kind="chat" /></li>}
        {discussion&&messages.length===0&&<li className="text-sm text-[var(--text-2)]">{query?'No messages match your search.':anchor?'This message is unavailable.':'No messages here yet.'}</li>}
        {messages.map(message=><ChatMessage key={message.id} space={space} message={message}
          reply={messages.find(item=>item.id===message.parent_id)} highlight={message.id===anchor} onReply={()=>setReply(message)}
          onParent={()=>jumpTo(message.parent_id??message.id)} change={changeMessage}/>)}
        {outbox.filter(entry=>!messages.some(message=>message.request_id===entry.id)).map(entry=><li key={entry.id} className="ml-auto max-w-[85%] rounded-md bg-[var(--surface-2)] p-2 text-sm">
          <p className="whitespace-pre-wrap break-words">{entry.body}</p>
          <span role="status" className="text-xs text-[var(--text-2)]">{entry.state==='sending'?'Sending…':'Could not send'}</span>
          {entry.retry&&<button type="button" className={button+' ml-2'} onClick={entry.retry}>Retry</button>}
        </li>)}
      </ul>
      {!accessLost&&discussion&&<>
        {discussion.people.some(person=>person.typing)&&<p className="px-3 pb-2 text-xs text-[var(--text-2)]">{discussion.people.filter(person=>person.typing).map(person=>person.name).join(', ')} typing…</p>}
        <Composer space={space} reply={reply} clearReply={()=>setReply(null)} onTyping={()=>heartbeat(true)}
          onSend={updateOutbox}/>
      </>}
    </section>
    <ActivityPanel mobile={mobile} right={right} setRight={setRight} activity={activity} showActivity={showActivity} overview={overview}
      space={accessLost?undefined:space} discussion={discussion??undefined} open={open} change={change} setTarget={setTarget} openThread={jumpTo}/>
  </>;
}

function ActivityPanel({mobile,right,setRight,activity,showActivity,overview,space,discussion,open,change,setTarget,openThread}:{
  mobile:View;right:boolean;setRight:(value:boolean)=>void;activity:Activity;showActivity:(view:Activity)=>void;overview:Overview;
  space?:Space;discussion?:Discussion;open:(id:string)=>void;change:Change;setTarget:(item:{space:string;id:string})=>void;openThread?:(id:string)=>void;
}) {
  return <aside className={(mobile==='activity'?'block':'hidden')+' w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] xl:block xl:shrink-0 '+(right?'xl:w-[19rem]':'xl:w-11')}>
    <button type="button" className="m-2 hidden rounded-md p-2 hover:bg-[var(--surface-3)] xl:inline-flex" aria-label={right?'Collapse activity':'Expand activity'} aria-expanded={right} onClick={()=>setRight(!right)}><PanelRight size={17}/></button>
    <div className={'grid gap-3 overflow-auto p-3 xl:max-h-[calc(100%-3rem)] '+(!right?'xl:hidden':'')}>
      <div className="flex flex-wrap gap-1">
        {([['details','Details'],['rooms','Study Rooms'],['notifications','Notifications'],['preferences','Preferences']] as const).map(([id,label])=>
          <button key={id} className={button} aria-pressed={activity===id} onClick={()=>showActivity(id)}>{label}</button>)}
      </div>
      {activity==='rooms'&&<Rooms spaces={overview.spaces} mayCreate={overview.mayCreate} open={open} change={change}/>}
      {activity==='preferences'&&<Preferences preference={overview.preference} change={change}/>}
      {activity==='notifications'&&<section className="grid gap-2"><h2 className="font-semibold">Replies and mentions</h2>
        {!overview.notifications.length&&<p className="text-sm text-[var(--text-2)]">No new notifications.</p>}
        {overview.notifications.map(item=><button className={button+' text-left'} key={item.message_id+'-'+item.kind} onClick={()=>{
          open(item.space_id);setTarget({space:item.space_id,id:item.message_id});
          void hubFetch('/api/student/notifications',{action:'read',key:'c:'+item.message_id}).then(()=>{
            window.dispatchEvent(new Event('inbox-refresh'));window.dispatchEvent(new Event('inbox-updated'));
          }).catch(()=>{});
        }}>{item.kind==='mention'?'You were mentioned':'New reply'} · {overview.spaces.find(value=>value.id===item.space_id)?.name??'Discussion'}</button>)}
      </section>}
      {activity==='details'&&<section className="grid gap-3">
        {space?<><div><h2 className="break-words font-semibold">{space.name}</h2>
          {space.description&&<p className="mt-1 whitespace-pre-wrap break-words text-sm text-[var(--text-2)]">{space.description}</p>}</div>
          <div className="grid gap-1"><h3 className="text-sm font-semibold">Pinned messages</h3>
            {!discussion?.pins.length&&<p className="text-xs text-[var(--text-2)]">No pinned messages.</p>}
            {discussion?.pins.map(item=><button key={item.id} className={button+' break-words text-left'} onClick={()=>{openThread?.(item.id);open(space.id);}}>{item.body.slice(0,150)||'Pinned attachment'}</button>)}</div>
          <div className="grid gap-1"><h3 className="text-sm font-semibold">Shared presence</h3>
            {!discussion?.people.length&&<p className="text-xs text-[var(--text-2)]">No visible members right now.</p>}
            {discussion?.people.map(item=><p key={item.id} className="break-words text-xs">{item.name} {item.handle?'@'+item.handle:''} · {item.status==='dnd'?'Do Not Disturb':item.status==='away'?'Away':'Online'}</p>)}</div>
          {space.kind==='room'&&discussion&&<RoomControls space={space} discussion={discussion} change={change}/>}
          <DiscussionAISummary spaceId={space.id} />
        </>:<p className="text-sm text-[var(--text-2)]">Choose a discussion to see its details.</p>}
      </section>}
    </div>
  </aside>;
}

function DiscussionAISummary({ spaceId }: { spaceId: string }) {
  const ai = useAIAvailability();
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const blocked = ai.loaded && !ai.enabled;
  return <div className="grid gap-1.5 border-t border-[var(--line)] pt-2">
    <h3 className="text-sm font-semibold">AI Discussion Summary</h3>
    <button type="button" className={button} disabled={busy || blocked} onClick={async () => {
      setBusy(true); setError('');
      try {
        const res = await hubFetch<{ summary: string }>(api, { action: 'aiSummary', space: spaceId });
        setSummary(res.summary);
      } catch (problem) { setError(problem instanceof Error ? problem.message : 'AI summary unavailable.'); }
      finally { setBusy(false); }
    }}>{busy ? 'Summarizing…' : blocked ? 'AI Summary Unavailable' : 'Summarize Discussion (AI)'}</button>
    {blocked && <p className="text-xs text-[var(--warning-text)]">{ai.message ?? 'AI summary is temporarily unavailable.'}</p>}
    {error && <p role="alert" className="text-xs text-[var(--danger-text)]">{error}</p>}
    {summary && <div className="max-h-[50dvh] overflow-y-auto rounded-lg border border-[var(--line)] bg-[var(--surface-2)] p-3 text-sm text-[var(--text)]"><GuideMarkdown content={summary} /></div>}
  </div>;
}

function Preferences({preference,change}:{preference:Overview['preference'];change:Change}) {
  const [hidden,setHidden]=useState<Person[]|null>(null);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    void hubFetch<{hidden:Person[]}>(api+'?hidden=1',undefined,controller.signal).then(data=>setHidden(data.hidden))
      .catch(problem=>{if(!controller.signal.aborted)setError(problem.message);});
    return()=>controller.abort();
  },[]);
  return <section className="grid gap-3"><h2 className="font-semibold">Preferences</h2>
    <form className="grid gap-2" onSubmit={async event=>{
      event.preventDefault();const f=new FormData(event.currentTarget);
      const result=await change({action:'preferences',handle:asText(f,'handle'),presence:asText(f,'presence'),notifications:f.get('notifications')==='on'});
      if(result)setStatus('Preferences saved.');
    }}>
      <Label text="Optional @handle"><input className={field} name="handle" maxLength={24} defaultValue={preference.handle??''}/></Label>
      <Label text="Presence"><select className={field} name="presence" defaultValue={preference.presence}>
        <option value="hidden">Hidden</option><option value="online">Online</option><option value="away">Away</option><option value="dnd">Do Not Disturb</option>
      </select></Label>
      <label className="text-xs"><input name="notifications" type="checkbox" defaultChecked={preference.notifications}/> In-app reply and mention notifications</label>
      <button className={primary}>Save preferences</button>
      {status&&<p className="text-xs" role="status">{status}</p>}
    </form>
    <h3 className="text-sm font-semibold">Hidden students</h3>
    {error&&<p className="text-xs text-[var(--danger)]" role="alert">{error}</p>}
    {hidden?.length===0&&<p className="text-xs text-[var(--text-2)]">You haven’t hidden anyone.</p>}
    {hidden?.map(person=><div key={person.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">{person.name}
      <button className={button} onClick={async()=>{if(await change({action:'hide',student:person.id,hidden:false}))setHidden(items=>items?.filter(item=>item.id!==person.id)??[]);}}>Unhide</button></div>)}
  </section>;
}
