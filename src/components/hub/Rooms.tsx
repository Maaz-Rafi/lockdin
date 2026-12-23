'use client';

import { useEffect, useState } from 'react';
import { useLearningCatalog } from '@/components/learning/use-learning';
import type { Discussion, Space } from '@/lib/hub/shared';
import { remainingStudySeconds } from '@/lib/hub/timer.mjs';
import { ReportForm } from './Messages';
import { asText, button, card, field, Label, primary } from './ui';

export type Change = <T=Record<string,never>>(input:Record<string,unknown>)=>Promise<T|null>;

export function Rooms({spaces,mayCreate,open,change}:{spaces:Space[];mayCreate:boolean;open:(id:string)=>void;change:Change}) {
  const {data}=useLearningCatalog();
  const [view,setView]=useState('public');
  const [subject,setSubject]=useState('');
  const [creating,setCreating]=useState(false);
  const [busy,setBusy]=useState(false);
  const [newSubject,setNewSubject]=useState('');
  const visible=spaces.filter(room=>room.kind==='room'&&(!subject||room.subject_id===subject)&&
    (view==='owned'?room.own:view==='joined'?room.joined:room.visibility!=='private'));
  return <section className="grid gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Study Rooms</h2>
      {mayCreate&&<button className={button} onClick={()=>setCreating(!creating)}>{creating?'Cancel':'Create room'}</button>}</div>
    {creating&&<form className="grid gap-2" onSubmit={async event=>{
      event.preventDefault();
      const f=new FormData(event.currentTarget);
      setBusy(true);
      const result=await change<{id:string}>({action:'createRoom',name:asText(f,'name'),description:asText(f,'description'),
        subject:newSubject,chapter:asText(f,'chapter'),visibility:asText(f,'visibility'),capacity:Number(f.get('capacity'))});
      setBusy(false);
      if(result){setCreating(false);open(result.id);}
    }}>
      <Label text="Room name"><input className={field} name="name" required maxLength={80}/></Label>
      <Label text="Subject"><select className={field} required value={newSubject} onChange={event=>setNewSubject(event.target.value)}><option value="">Choose a subject</option>
        {data?.subjects.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
      <Label text="Chapter"><select className={field} name="chapter" key={newSubject}><option value="">Any chapter</option>
        {data?.chapters.filter(item=>item.subject_id===newSubject).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
      <RoomFields/>
      <button className={primary} disabled={busy}>{busy?'Creating…':'Create Study Room'}</button>
    </form>}
    <div className="flex flex-wrap gap-1" aria-label="Room views">
      {['public','joined','owned'].map(item=><button className={button} key={item} aria-pressed={view===item} onClick={()=>setView(item)}>{item[0].toUpperCase()+item.slice(1)}</button>)}
    </div>
    <Label text="Filter rooms by subject"><select className={field} value={subject} onChange={event=>setSubject(event.target.value)}><option value="">All subjects</option>
      {data?.subjects.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
    {visible.length===0&&<p className="text-sm text-[var(--text-2)]">No rooms in this view.</p>}
    {visible.map(room=><article key={room.id} className={card}>
      <h3 className="break-words font-semibold">{room.name}</h3>
      <p className="mt-1 break-words text-xs text-[var(--accent-text)]">{data?.subjects.find(item=>item.id===room.subject_id)?.name}{room.chapter_id&&data?.chapters.find(item=>item.id===room.chapter_id)?' · '+data.chapters.find(item=>item.id===room.chapter_id)?.name:''}</p>
      <p className="mt-1 break-words text-xs text-[var(--text-2)]">{room.description}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-xs">{room.members}/{room.capacity} members</span>
        <button className={button} disabled={busy||(!room.joined&&room.members>=(room.capacity??0))} onClick={async()=>{
          if(room.joined){open(room.id);return;}
          setBusy(true);
          const result=await change({action:'join',space:room.id});
          setBusy(false);
          if(result) open(room.id);
        }}>{room.joined?'Open room':'Join room'}</button></div>
    </article>)}
  </section>;
}

function RoomFields({space}:{space?:Space}) {
  return <>
    <Label text="Study objective"><textarea className={field} name="description" required maxLength={1200} defaultValue={space?.description}/></Label>
    <div className="grid grid-cols-2 gap-2">
      <Label text="Visibility"><select className={field} name="visibility" defaultValue={space?.visibility??'students'}><option value="students">Public</option><option value="private">Private</option></select></Label>
      <Label text="Capacity"><input className={field} name="capacity" type="number" min={2} max={30} required defaultValue={space?.capacity??8}/></Label>
    </div>
  </>;
}

export function RoomControls({space,discussion,change}:{space:Space;discussion:Discussion;change:Change}) {
  const [busy,setBusy]=useState(false);
  const [invite,setInvite]=useState('');
  const [copied,setCopied]=useState(false);
  const [member,setMember]=useState('');
  const [report,setReport]=useState(false);
  const [duration,setDuration]=useState(1500);
  const [timerOverride,setTimerOverride]=useState<{base:string|null;value:NonNullable<Discussion['roomTimer']>;offset:number}|null>(null);
  const [serverOffset,setServerOffset]=useState(0);
  const [now,setNow]=useState(0);
  const serverTimer=timerOverride?.base===(discussion.roomTimer?.serverNow??null)?timerOverride.value:discussion.roomTimer;
  const offset=timerOverride?.base===(discussion.roomTimer?.serverNow??null)?timerOverride.offset:serverOffset;
  const timerServerNow=discussion.roomTimer?.serverNow;
  const seconds=serverTimer?remainingStudySeconds(serverTimer,now+offset):0;
  useEffect(()=>{
    if(!timerServerNow)return;
    const timer=window.setTimeout(()=>setServerOffset(Date.parse(timerServerNow)-Date.now()),0);
    return()=>window.clearTimeout(timer);
  },[timerServerNow]);
  useEffect(()=>{const start=window.setTimeout(()=>setNow(Date.now()),0);const timer=window.setInterval(()=>setNow(Date.now()),500);return()=>{window.clearTimeout(start);window.clearInterval(timer);};},[]);
  const run=async<T,>(operation:string,fields:Record<string,unknown>={})=>{
    setBusy(true);
    try{return await change<T>({action:'room',space:space.id,operation,...fields});}finally{setBusy(false);}
  };
  const runTimer=async(operation:'start'|'pause'|'resume'|'reset',durationSeconds?:number)=>{
    setBusy(true);
    try{
      const next=await change<NonNullable<Discussion['roomTimer']>>({action:'roomTimer',space:space.id,operation,duration:durationSeconds});
      if(next)setTimerOverride({base:discussion.roomTimer?.serverNow??null,value:next,offset:Date.parse(next.serverNow)-Date.now()});
      return next;
    }
    finally{setBusy(false);}
  };
  return <section className="grid gap-3 border-t border-[var(--line)] pt-3">
    <h2 className="font-semibold">Room controls</h2>
    <section className="grid gap-2 rounded-lg border border-[var(--line-strong)] p-3" aria-label="Shared study timer">
      <h3 className="font-medium">Shared study timer</h3>
      {!serverTimer?<p className="text-sm text-[var(--text-2)]">{discussion.roomTimerStatus==='migration-required'
        ?'The shared timer needs the Study Room timer database migration before it can be used.'
        :'The shared timer is temporarily unavailable. Room messages remain available; refresh to retry.'}</p>:<>
        <p role="timer" className="font-mono text-2xl" aria-label="Remaining study time">{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</p>
        <p className="text-xs text-[var(--text-2)]">{serverTimer.state==='running'&&seconds===0?'Complete':serverTimer.state[0].toUpperCase()+serverTimer.state.slice(1)} · synchronized from the server</p>
        {space.own&&<div className="flex flex-wrap items-center gap-2">
          {serverTimer.state==='idle'||serverTimer.state==='completed'?<>
            <Label text="Duration"><select className={field} value={duration} onChange={event=>setDuration(Number(event.target.value))}>
              <option value={900}>15 minutes</option><option value={1500}>25 minutes</option><option value={3000}>50 minutes</option><option value={3600}>60 minutes</option>
            </select></Label>
            <button type="button" className={primary} disabled={busy} onClick={()=>void runTimer('start',duration)}>Start timer</button>
          </>:<>
            {serverTimer.state==='running'?<button type="button" className={button} disabled={busy} onClick={()=>void runTimer('pause')}>Pause</button>
              :<button type="button" className={primary} disabled={busy} onClick={()=>void runTimer('resume')}>Resume</button>}
            <button type="button" className={button} disabled={busy} onClick={()=>void runTimer('reset')}>Reset</button>
          </>}
        </div>}
      </>}
    </section>
    <form className="grid gap-2" onSubmit={event=>{
      event.preventDefault();const f=new FormData(event.currentTarget);
      void run('goal',{goal:asText(f,'goal'),completed:f.get('completed')==='on'});
    }}>
      <Label text="Personal goal (only you can see this)"><textarea className={field} name="goal" maxLength={300} defaultValue={discussion.goal?.goal??''}/></Label>
      <label className="text-xs"><input type="checkbox" name="completed" defaultChecked={discussion.goal?.goal_completed}/> Goal completed</label>
      <button className={button} disabled={busy}>Save goal</button>
    </form>
    {space.own?<details className="space-y-2">
      <summary className="cursor-pointer text-sm">Manage room</summary>
      <form className="grid gap-2" onSubmit={event=>{
        event.preventDefault();const f=new FormData(event.currentTarget);
        void run('edit',{name:asText(f,'name'),description:asText(f,'description'),visibility:asText(f,'visibility'),capacity:Number(f.get('capacity'))});
      }}>
        <Label text="Room name"><input className={field} name="name" required maxLength={80} defaultValue={space.name}/></Label>
        <RoomFields space={space}/><button className={button} disabled={busy}>Save room settings</button>
      </form>
      {space.visibility==='private'&&<>
        <button className={button} disabled={busy} onClick={async()=>{
          if(invite&&!window.confirm('Replace the current invitation link?'))return;
          const result=await run<{invite:string}>('invite');
          if(result){setInvite(new URL(result.invite,window.location.origin).href);setCopied(false);}
        }}>Create or rotate invitation</button>
        {invite&&<div className="grid gap-1"><Label text="Invitation link (expires after 24 hours)"><input className={field} value={invite} readOnly/></Label>
          <button className={button} onClick={()=>void navigator.clipboard.writeText(invite).then(()=>setCopied(true)).catch(()=>setCopied(false))}>{copied?'Copied':'Copy link'}</button></div>}
      </>}
      <Label text="Member"><select className={field} value={member} onChange={event=>setMember(event.target.value)}><option value="">Choose a member</option>
        {discussion.members.filter(person=>person.id!==space.owner_id).map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></Label>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy||!member} onClick={()=>window.confirm('Remove this member?')&&void run('remove',{student:member})}>Remove member</button>
        <button className={button} disabled={busy||!member} onClick={()=>window.confirm('Transfer room ownership to this member?')&&void run('transfer',{student:member})}>Transfer ownership</button>
        <button className={button} disabled={busy} onClick={()=>window.confirm('Archive this room and close access for members?')&&void run('archive')}>Archive room</button>
      </div>
      <p className="text-xs text-[var(--text-2)]">To leave, transfer ownership or archive the room.</p>
    </details>:<button className={button} disabled={busy} onClick={()=>window.confirm('Leave this room?')&&void run('leave')}>Leave room</button>}
    <button className={button} onClick={()=>setReport(!report)}>Report room</button>
    {report&&<ReportForm busy={busy} onCancel={()=>setReport(false)} onSend={async(reason,details)=>{
      setBusy(true);try{if(await change({action:'report',space:space.id,reason,details}))setReport(false);}finally{setBusy(false);}
    }}/>}
  </section>;
}
