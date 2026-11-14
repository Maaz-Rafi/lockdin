'use client';

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { CommunityMedia } from './Media';
import { asText, button, card, field, hubFetch, Label, primary } from './ui';
import type { Settings, Space } from '@/lib/hub/shared';

type ManagedSpace=Pick<Space,'id'|'name'|'kind'|'description'|'visibility'|'capacity'|'subject_id'|'category'|'slug'|'posting'>&{archived_at:string|null;sort_order:number};
type Report={id:string;space_id:string;reason:string;status:string;created_at:string;message_id:string|null;media_id:string|null};
type ReportDetail=Report&{details:string;snapshot:{message?:{body:string;author_id:string|null};media?:{filename:string;kind:'image'|'pdf'|'voice'}};media_pages?:number};
type Info={
  spaces:ManagedSpace[];reports:Report[];settings?:Settings;
  subjects?:{id:string;name:string}[];
  audit?:{id:number;actor:string;action:string;target:string;created_at:string}[];
  usage?:{channels:number;rooms:number;messages:number;bytes:number;pending:number;failed:number;open_reports:number};
  mediaQueue?:{oldest:string|null;worker:{last_seen_at:string;supported_mimes:string[]}|null};
  moderators?:{student_id:string}[];
  students?:{id:string;nickname:string|null;full_name:string|null;email:string;role:string}[];
  restrictions?:{student_id:string;blocked:boolean;muted_until:string|null;reason:string}[];
};
type Save=(data:Record<string,unknown>,message?:string)=>Promise<boolean>;
type Tab='Reports'|'Channels'|'Study Rooms'|'Access and media'|'Moderators and restrictions'|'Audit';
const tabs:Tab[]=['Reports','Channels','Study Rooms','Access and media','Moderators and restrictions','Audit'];

export function Management({admin}:{admin:boolean}) {
  const api=admin?'/api/admin/community':'/api/student/community/moderation';
  const [info,setInfo]=useState<Info|null>(null);
  const [tab,setTab]=useState<Tab>('Reports');
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const [reportId,setReportId]=useState('');
  const [includeClosed,setIncludeClosed]=useState(false);
  const refresh=useCallback(async(signal?:AbortSignal)=>{
    try { const result=await hubFetch<Info>(api,undefined,signal);if(!signal?.aborted)setInfo(result); }
    catch(problem){if(!signal?.aborted){setInfo(null);setError(problem instanceof Error?problem.message:'Management is unavailable.');}}
  },[api]);
  useEffect(()=>{
    const controller=new AbortController();
    queueMicrotask(()=>{if(!controller.signal.aborted)void refresh(controller.signal);});
    return()=>controller.abort();
  },[refresh]);
  const save:Save=async(input,message='Changes saved.')=>{
    setBusy(true);setError('');setStatus('');
    try{await hubFetch(api,input);await refresh();setStatus(message);return true;}
    catch(problem){setError(problem instanceof Error?problem.message:'This change could not be saved.');return false;}
    finally{setBusy(false);}
  };
  const reports=info?.reports.filter(item=>includeClosed||item.status==='open')??[];
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">{admin?'Community Management':'Community Moderation'}</h1>
      <button className={button} disabled={busy} onClick={()=>{setError('');void refresh();}}>Refresh</button></div>
    {error&&<p role="alert" className="text-sm text-[#FF9B88]">{error}</p>}
    {status&&<p role="status" className="text-sm text-[#B6F36A]">{status}</p>}
    {!info&&!error&&<p role="status">Loading Community Management…</p>}
    {info&&<>
      {info.usage&&<dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {Object.entries({'Channels':info.usage.channels,'Study Rooms':info.usage.rooms,'Messages':info.usage.messages,
          'Media stored':(info.usage.bytes/1048576).toFixed(1)+' MB','Pending jobs':info.usage.pending,'Failed jobs':info.usage.failed,'Open reports':info.usage.open_reports}).map(([label,value])=>
          <div className={card+' p-3'} key={label}><dt className="text-xs text-[#BFC0CC]">{label}</dt><dd className="mt-1 text-lg font-semibold">{value}</dd></div>)}
      </dl>}
      {info.mediaQueue&&<section className={card+' grid gap-1 text-sm'} aria-label="Media processing">
        <h2 className="font-semibold">Media processing</h2>
        <p>Oldest waiting upload: {info.mediaQueue.oldest?new Date(info.mediaQueue.oldest).toLocaleString('en-IN'):'None'}</p>
        <p>{info.mediaQueue.worker?`Worker last checked in ${new Date(info.mediaQueue.worker.last_seen_at).toLocaleString('en-IN')} · Voice ${info.mediaQueue.worker.supported_mimes.includes('audio/mp4')?'supported':'unavailable'}`:'No Community worker check-in yet.'}</p>
        <p className="text-xs text-[#BFC0CC]">Run the LOCKD.IN Document Processor in GitHub Actions to process the staging queue, then refresh this page.</p>
      </section>}
      {admin&&<nav className="flex flex-wrap gap-1" aria-label="Community management sections">{tabs.map(item=>
        <button className={button+' '+(tab===item?'border-[#B6F36A] text-[#B6F36A]':'')} key={item} aria-pressed={tab===item} onClick={()=>setTab(item)}>{item}</button>)}</nav>}
      {tab==='Reports'&&<section className="grid items-start gap-3 lg:grid-cols-[minmax(12rem,22rem)_1fr]">
        <div className={card+' grid gap-2'}><h2 className="font-semibold">Reports</h2>
          <label className="text-xs"><input type="checkbox" checked={includeClosed} onChange={event=>setIncludeClosed(event.target.checked)}/> Include closed reports</label>
          {!reports.length&&<p className="text-sm text-[#BFC0CC]">No {includeClosed?'':'open '}reports.</p>}
          {reports.map(item=><button className={button+' text-left'} key={item.id} aria-pressed={reportId===item.id} onClick={()=>setReportId(item.id)}>
            {info.spaces.find(space=>space.id===item.space_id)?.name??'Archived discussion'} · {item.reason} · {item.status}</button>)}
        </div>
        {reportId&&<ReportPanel key={reportId} id={reportId} api={api} info={info} busy={busy} save={save} onClose={()=>setReportId('')}/>}
      </section>}
      {tab==='Channels'&&<Channels info={info} api={api} busy={busy} save={save}/>}
      {tab==='Study Rooms'&&<RoomManagement spaces={info.spaces} busy={busy} save={save}/>}
      {tab==='Access and media'&&info.settings&&<Configuration settings={info.settings} busy={busy} save={save}/>}
      {tab==='Moderators and restrictions'&&<StudentManagement info={info} busy={busy} save={save}/>}
      {tab==='Audit'&&<section className={card+' space-y-2'}><h2 className="font-semibold">Moderation audit</h2>
        {!info.audit?.length&&<p className="text-sm text-[#BFC0CC]">No moderation activity.</p>}
        {info.audit?.map(item=><p key={item.id} className="break-all text-xs"><time>{new Date(item.created_at).toLocaleString()}</time> · {item.actor} · {item.action} · {item.target}</p>)}
      </section>}
    </>}
  </div>;
}

function ReportPanel({id,api,info,busy,save,onClose}:{id:string;api:string;info:Info;busy:boolean;save:Save;onClose:()=>void}) {
  const [report,setReport]=useState<ReportDetail|null>(null);
  const [error,setError]=useState('');
  const [hours,setHours]=useState(24);
  useEffect(()=>{
    const controller=new AbortController();
    void hubFetch<{report:ReportDetail}>(api+'?report='+id,undefined,controller.signal).then(data=>setReport(data.report))
      .catch(problem=>{if(!controller.signal.aborted)setError(problem.message);});
    return()=>controller.abort();
  },[id,api]);
  const space=info.spaces.find(item=>item.id===report?.space_id);
  const act=async(operation:string,label:string)=>{
    if(!window.confirm(label+'?'))return;
    if(await save({action:'report',report:id,operation,hours},'Report updated.'))onClose();
  };
  return <article className={card+' min-w-0 space-y-3'}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{space?.name??'Reported item'}</h2><button className={button} onClick={onClose}>Close report</button></div>
    {error&&<p role="alert" className="text-sm text-[#FF9B88]">{error}</p>}
    {!report&&!error&&<p>Loading report…</p>}
    {report&&<>
      <p className="text-sm">{space?.kind==='room'?(space.visibility==='private'?'Private Study Room':'Public Study Room'):'Channel'} · {report.reason} · {report.status}</p>
      {report.details&&<p className="whitespace-pre-wrap break-words text-sm text-[#BFC0CC]">{report.details}</p>}
      {report.snapshot.message&&<blockquote className="whitespace-pre-wrap break-words rounded-md bg-[#13151a] p-3 text-sm">{report.snapshot.message.body||'Attachment or Vault reference'}</blockquote>}
      {report.snapshot.media&&<CommunityMedia media={{...report.snapshot.media,page_count:report.media_pages??1}} url={api+'?report='+id+'&media=1'}/>}
      <div className="flex flex-wrap gap-2">
        <Action disabled={busy} run={()=>act('dismiss','Dismiss this report')}>Dismiss</Action>
        {report.message_id&&<Action disabled={busy} run={()=>act('removeMessage','Remove the reported message')}>Remove message</Action>}
        {report.media_id&&<Action disabled={busy} run={()=>act('removeMedia','Remove the reported attachment')}>Remove attachment</Action>}
        {space?.kind==='room'&&<Action disabled={busy||Boolean(space.archived_at)} run={()=>act('closeRoom','Close this Study Room')}>Close room</Action>}
        {report.snapshot.message?.author_id&&<Action disabled={busy} run={()=>act('restrict','Restrict the author’s Community access')}>Restrict author</Action>}
      </div>
      {report.snapshot.message?.author_id&&<div className="flex flex-wrap items-end gap-2">
        <Label text="Mute author (hours)"><input className={field} type="number" min={1} max={168} value={hours} onChange={event=>setHours(Number(event.target.value))}/></Label>
        <Action disabled={busy||hours<1||hours>168} run={()=>act('mute','Mute the author for '+hours+' hours')}>Mute author</Action>
      </div>}
    </>}
  </article>;
}
function Action({children,run,disabled}:{children:ReactNode;run:()=>void;disabled?:boolean}) {
  return <button type="button" className={button} onClick={run} disabled={disabled}>{children}</button>;
}
function Choice({label,name,options,value}:{label:string;name:string;options:[string,string][];value?:string}) {
  return <Label text={label}><select className={field} name={name} defaultValue={value}>
    {options.map(([key,text])=><option key={key} value={key}>{text}</option>)}
  </select></Label>;
}
const accessOptions:[string,string][]=[['subscribers','Active subscribers'],['students','All eligible students']];
const visibilityOptions:[string,string][]=[['students','Community members'],['subscribers','Subscribers only']];
const roomOptions:[string,string][]=[['students','Public'],['private','Private']];
const postingOptions:[string,string][]=[['members','Members can post'],['staff','Staff announcements only']];

function Configuration({settings:s,busy,save}:{settings:Settings;busy:boolean;save:Save}) {
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();const f=new FormData(event.currentTarget);
    void save({action:'settings',enabled:f.get('enabled')==='on',access:asText(f,'access'),roomCreation:asText(f,'roomCreation'),roles:f.getAll('roles'),
      kinds:f.getAll('kinds'),rate:Number(f.get('rate')),imageMb:Number(f.get('imageMb')),pdfMb:Number(f.get('pdfMb')),
      voiceMb:Number(f.get('voiceMb')),voiceSeconds:Number(f.get('voiceSeconds')),retention:Number(f.get('retention'))});
  };
  const limits=[
    ['rate','Posts per minute',1,60,s.posts_per_minute],['imageMb','Image limit (MB)',1,5,s.image_mb],['pdfMb','PDF limit (MB)',1,10,s.pdf_mb],
    ['voiceMb','Voice limit (MB)',1,4,s.voice_mb],['voiceSeconds','Voice length (seconds)',5,90,s.voice_seconds],['retention','Media retention (days)',1,90,s.retention_days],
  ] as const;
  return <form className={card+' grid max-w-3xl gap-4'} onSubmit={submit}>
    <h2 className="font-semibold">Access and media</h2>
    <label className="text-sm"><input type="checkbox" name="enabled" defaultChecked={s.enabled}/> Enable Community</label>
    <div className="grid gap-3 sm:grid-cols-2">
      <Choice label="Community access" name="access" value={s.access} options={accessOptions}/>
      <Choice label="Room creation" name="roomCreation" value={s.room_creation} options={[...accessOptions,['disabled','Disabled']]}/>
    </div>
    <fieldset className="flex flex-wrap gap-3 text-sm"><legend className="mb-1 text-xs text-[#BFC0CC]">Eligible roles</legend>
      {['student','moderator','admin'].map(role=><label key={role}><input type="checkbox" name="roles" value={role} defaultChecked={s.eligible_roles.includes(role)}/> {role}</label>)}</fieldset>
    <fieldset className="flex flex-wrap gap-3 text-sm"><legend className="mb-1 text-xs text-[#BFC0CC]">File sharing</legend>
      {([['image','JPG, PNG, WebP'],['pdf','PDF (up to 40 pages)'],['voice','Voice notes']] as const).map(([kind,label])=>
        <label key={kind}><input type="checkbox" name="kinds" value={kind} defaultChecked={s.file_kinds.includes(kind)}/> {label}</label>)}</fieldset>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{limits.map(([name,label,min,max,value])=>
      <Label key={name} text={label}><input type="number" className={field} name={name} min={min} max={max} defaultValue={value} required/></Label>)}</div>
    <button className={primary+' justify-self-start'} disabled={busy}>Save Community settings</button>
  </form>;
}

function Channels({info,api,busy,save}:{info:Info;api:string;busy:boolean;save:Save}) {
  const [selected,setSelected]=useState('');
  const [showArchived,setShowArchived]=useState(false);
  const channel=info.spaces.find(item=>item.id===selected&&item.kind==='channel');
  return <section className="grid gap-3">
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={showArchived} onChange={event=>{setSelected('');setShowArchived(event.target.checked);}}/>
      Show archived channels
    </label>
    <Label text="Channel"><select className={field} value={selected} onChange={event=>setSelected(event.target.value)}><option value="">Create a channel</option>
      {info.spaces.filter(item=>item.kind==='channel'&&(showArchived||!item.archived_at)).map(item=><option key={item.id} value={item.id}>{item.name}{item.archived_at?' (archived)':''}</option>)}</select></Label>
    {channel?.archived_at ? <ArchivedChannel key={channel.id} id={channel.id} api={api}/> : (
    <form key={selected} className={card+' grid gap-3'} onSubmit={async event=>{
      event.preventDefault();const f=new FormData(event.currentTarget);
      const form=event.currentTarget;
      const saved=await save({action:'channel',space:selected||undefined,slug:asText(f,'slug'),name:asText(f,'name'),description:asText(f,'description'),
        category:asText(f,'category'),subject:asText(f,'subject'),order:Number(f.get('order')),visibility:asText(f,'visibility'),posting:asText(f,'posting')});
      if(saved&&!selected)form.reset();
    }}>
      <h2 className="font-semibold">{channel?'Edit channel':'New channel'}</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <Label text="Name"><input className={field} required maxLength={80} name="name" defaultValue={channel?.name}/></Label>
        <Label text="Slug"><input className={field} required maxLength={60} name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={channel?.slug??''}/></Label>
        <Label text="Category"><input className={field} required name="category" maxLength={60} defaultValue={channel?.category??'Community'}/></Label>
        <Label text="Display order"><input className={field} required name="order" type="number" min={0} max={9999} defaultValue={channel?.sort_order??0}/></Label>
        <Choice label="Visibility" name="visibility" options={visibilityOptions} value={channel?.visibility}/>
        <Choice label="Posting permissions" name="posting" options={postingOptions} value={channel?.posting}/>
      </div>
      <Label text="Subject"><select name="subject" className={field} defaultValue={channel?.subject_id??''}><option value="">No subject</option>
        {info.subjects?.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></Label>
      <Label text="Description"><textarea className={field} name="description" maxLength={1200} defaultValue={channel?.description}/></Label>
      <div className="flex flex-wrap gap-2"><button className={primary} disabled={busy}>{channel?'Save channel':'Create channel'}</button>
        {channel&&<Action disabled={busy} run={async()=>{if(window.confirm('Archive this channel and keep its history?')&&await save({action:'archive',space:channel.id}))setSelected('');}}>Archive channel</Action>}
        {channel&&<Action disabled={busy} run={async()=>{
          if(window.confirm('Permanently delete this empty channel?')&&await save({action:'deleteChannel',space:channel.id}))setSelected('');
        }}>Delete empty channel</Action>}
      </div>
    </form>
    )}
    {channel&&!channel.archived_at&&<OfficialChannel key={channel.id} channel={channel} api={api} save={save} busy={busy}/>}
  </section>;
}

function ArchivedChannel({id,api}:{id:string;api:string}) {
  const [messages,setMessages]=useState<{id:string;body:string}[]|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    void hubFetch<{messages:{id:string;body:string}[]}>(`${api}?channel=1&space=${id}`,undefined,controller.signal)
      .then(result=>setMessages(result.messages))
      .catch(problem=>{if(!controller.signal.aborted)setError(problem.message);});
    return()=>controller.abort();
  },[api,id]);
  return <section className={card+' grid gap-2'}>
    <h2 className="font-semibold">Recent archived messages</h2>
    {error&&<p role="alert">{error}</p>}
    {!messages&&!error&&<p role="status">Loading history…</p>}
    {messages?.length===0&&<p>No messages in this channel.</p>}
    {messages?.map(message=><p key={message.id} className="whitespace-pre-wrap break-words text-sm">{message.body||'Attachment or Vault reference'}</p>)}
  </section>;
}

function OfficialChannel({channel,api,save,busy}:{channel:ManagedSpace;api:string;save:Save;busy:boolean}) {
  const [announcement,setAnnouncement]=useState('');
  const [pinned,setPinned]=useState(false);
  const [messages,setMessages]=useState<{id:string;body:string;pinned:boolean}[]>([]);
  const [error,setError]=useState('');
  const load=useCallback(async(signal?:AbortSignal)=>{
    try{const data=await hubFetch<{messages:typeof messages}>(api+'?channel=1&space='+channel.id,undefined,signal);setMessages(data.messages);setError('');}
    catch(problem){if(!signal?.aborted)setError(problem instanceof Error?problem.message:'Could not load messages.');}
  },[api,channel.id]);
  useEffect(()=>{
    const controller=new AbortController();
    queueMicrotask(()=>{if(!controller.signal.aborted)void load(controller.signal);});
    return()=>controller.abort();
  },[load]);
  return <div className={card+' grid gap-3'}>
    <form className="grid gap-2" onSubmit={async event=>{
      event.preventDefault();
      if(await save({action:'announce',space:channel.id,body:announcement,pinned},'Announcement published.')){setAnnouncement('');setPinned(false);void load();}
    }}>
      <h2 className="font-semibold">Official announcement</h2>
      <Label text="Announcement"><textarea className={field} required value={announcement} maxLength={4000} onChange={event=>setAnnouncement(event.target.value)}/></Label>
      <label className="text-xs"><input type="checkbox" checked={pinned} onChange={event=>setPinned(event.target.checked)}/> Pin this announcement</label>
      <button className={primary+' justify-self-start'} disabled={busy}>Publish announcement</button>
    </form>
    <h3 className="text-sm font-semibold">Recent messages and pins</h3>
    {error&&<p className="text-sm text-[#FF9B88]" role="alert">{error}</p>}
    {messages.map(item=><div className="flex items-center gap-2" key={item.id}>
      <p className="min-w-0 flex-1 truncate text-sm">{item.body||'Attachment or Vault reference'}</p>
      <Action disabled={busy} run={async()=>{if(await save({action:'pins',space:channel.id,message:item.id,pinned:!item.pinned}))void load();}}>{item.pinned?'Unpin':'Pin'}</Action>
    </div>)}
  </div>;
}

function RoomManagement({spaces,busy,save}:{spaces:ManagedSpace[];busy:boolean;save:Save}) {
  const rooms=spaces.filter(item=>item.kind==='room');
  return <section className="grid gap-3"><h2 className="font-semibold">Study Rooms</h2>
    {!rooms.length&&<p className="text-sm text-[#BFC0CC]">No Study Rooms.</p>}
    {rooms.map(room=><form className={card+' grid gap-2'} key={room.id} onSubmit={event=>{
      event.preventDefault();const f=new FormData(event.currentTarget);
      void save({action:'room',space:room.id,visibility:asText(f,'visibility'),capacity:Number(f.get('capacity'))});
    }}>
      <h3 className="break-words font-semibold">{room.name}{room.archived_at?' (archived)':''}</h3>
      <p className="break-words text-sm text-[#BFC0CC]">{room.description}</p>
      {!room.archived_at&&<>
        <div className="grid max-w-md grid-cols-2 gap-2"><Choice label="Visibility" name="visibility" value={room.visibility} options={roomOptions}/>
          <Label text="Capacity"><input className={field} type="number" name="capacity" min={2} max={30} required defaultValue={room.capacity??8}/></Label></div>
        <div className="flex flex-wrap gap-2"><button className={button} disabled={busy}>Save room settings</button>
          <Action disabled={busy} run={()=>{if(window.confirm('Close this Study Room?'))void save({action:'archive',space:room.id});}}>Close room</Action></div>
      </>}
    </form>)}
  </section>;
}

function StudentManagement({info,busy,save}:{info:Info;busy:boolean;save:Save}) {
  const [search,setSearch]=useState('');
  const [selected,setSelected]=useState('');
  const student=info.students?.find(item=>item.id===selected);
  const restriction=info.restrictions?.find(item=>item.student_id===selected);
  const moderator=info.moderators?.some(item=>item.student_id===selected);
  const users=info.students?.filter(item=>[item.nickname,item.full_name,item.email].some(value=>value?.toLowerCase().includes(search.trim().toLowerCase())))??[];
  return <section className={card+' grid max-w-2xl gap-3'}>
    <h2 className="font-semibold">Moderators and restrictions</h2>
    <Label text="Find student"><input className={field} value={search} onChange={event=>setSearch(event.target.value)}/></Label>
    <Label text="Student"><select className={field} value={selected} onChange={event=>setSelected(event.target.value)}>
      <option value="">Choose a student</option>
      {users.map(item=><option key={item.id} value={item.id}>{item.nickname||item.full_name||item.email} · {item.email}</option>)}
    </select></Label>
    {student&&<>
      <Action disabled={busy} run={()=>void save({action:'moderator',student:selected,enabled:!moderator})}>{moderator?'Remove moderator assignment':'Assign as moderator'}</Action>
      <form key={selected} className="grid gap-2" onSubmit={event=>{
        event.preventDefault();const f=new FormData(event.currentTarget);
        void save({action:'restriction',student:selected,blocked:f.get('blocked')==='on',hours:Number(f.get('hours')),reason:asText(f,'reason')});
      }}>
        <label className="text-sm"><input name="blocked" type="checkbox" defaultChecked={restriction?.blocked}/> Block Community access</label>
        {restriction?.muted_until&&
          <p className="text-xs text-[#BFC0CC]">Mute expiry: {new Date(restriction.muted_until).toLocaleString()}.</p>}
        <Label text="Mute hours (0 clears the mute)"><input className={field} name="hours" type="number" min={0} max={168} defaultValue={0} required/></Label>
        <Label text="Reason"><textarea className={field} name="reason" maxLength={500} defaultValue={restriction?.reason}/></Label>
        <button className={primary} disabled={busy}>Save restrictions</button>
      </form>
    </>}
  </section>;
}
