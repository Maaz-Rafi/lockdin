'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {asText,button,card,field,hubFetch,Label,primary} from '@/components/hub/ui';
import {announcementLinks} from '@/lib/student-updates';

const api='/api/admin/notifications';
type Announcement={id:string;title:string;body:string;category:string;destination:string|null;audience:string;selected:string[];
  dashboard:boolean;public_home:boolean;status:string;publish_at:string|null;expires_at:string|null;last_error:string|null};
type Student={id:string;email:string;nickname:string|null};
type Listing={announcements:Announcement[];stats:{id:string;delivered:number;read_count:number}[]};
function kolkataInput(value:string|null|undefined){return value?new Date(Date.parse(value)+19800000).toISOString().slice(0,16):'';}

export default function NotificationManagement(){
  const [data,setData]=useState<Listing|null>(null);
  const [editing,setEditing]=useState<Announcement|null>(null);
  const [composer,setComposer]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const reload=async()=>setData(await hubFetch<Listing>(api));
  useEffect(()=>{
    const controller=new AbortController();
    void hubFetch<Listing>(api,undefined,controller.signal).then(setData).catch(problem=>{if(!controller.signal.aborted)setError(problem.message);});
    return()=>controller.abort();
  },[]);
  const submit=async(input:Record<string,unknown>)=>{
    if(busy)return;
    setBusy(true);setError('');setStatus('');
    try{
      await hubFetch(api,input);await reload();
      setComposer(false);setEditing(null);setStatus('Notification updated.');return true;
    }catch(problem){setError(problem instanceof Error?problem.message:'Notification could not be saved.');}
    finally{setBusy(false);}
  };
  return <section className="grid gap-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-bold">Notification Management</h1>
      <div className="flex gap-2"><button className={button} onClick={()=>void reload().catch(()=>setError('Notifications unavailable.'))}>Refresh</button>
      <button className={primary} onClick={()=>{setEditing(null);setComposer(true);}}>New announcement</button></div></div>
    {error&&<p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
    {status&&<p role="status" className="text-sm text-[var(--accent-text)]">{status}</p>}
    {composer&&<Composer key={editing?.id??'new'} item={editing} busy={busy} close={()=>setComposer(false)} submit={submit}/>}
    {data?.announcements.length===0&&<p className={card}>No announcements yet.</p>}
    <ul className="space-y-2">{data?.announcements.map(item=>{
      const stats=data.stats.find(row=>row.id===item.id);
      return <li key={item.id} className={card+' grid gap-2'}>
        <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="break-words font-semibold">{item.title}</h2>
          <span className="text-xs capitalize text-[var(--accent-text)]">{item.status}</span></div>
        <p className="whitespace-pre-wrap break-words text-sm text-[var(--text-2)]">{item.body}</p>
        <p className="text-xs text-[var(--text-3)]">{stats?.delivered??0} delivered · {stats?.read_count??0} read
          {item.publish_at&&' · '+kolkataInput(item.publish_at).replace('T',' ')+' IST'}
          {item.last_error&&' · Delivery status '+item.last_error}</p>
        <div className="flex flex-wrap gap-2">
          {['draft','scheduled'].includes(item.status)&&<button className={button} onClick={()=>{setEditing(item);setComposer(true);}}>Edit</button>}
          {item.status==='scheduled'&&<button className={button} disabled={busy} onClick={()=>void submit({action:'cancel',id:item.id})}>Cancel schedule</button>}
          {item.status==='failed'&&<button className={button} disabled={busy} onClick={()=>void submit({action:'retry',id:item.id})}>Retry delivery</button>}
          {['draft','sent','failed','cancelled'].includes(item.status)&&<button className={button} disabled={busy} onClick={()=>void submit({action:'archive',id:item.id})}>Archive</button>}
          <button className="inline-flex min-h-8 items-center rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-medium text-[var(--danger-text)] transition hover:opacity-90 disabled:opacity-50" disabled={busy} onClick={()=>{if(window.confirm('Permanently delete this announcement? This cannot be undone.'))void submit({action:'delete',id:item.id});}}>Delete</button>
        </div>
      </li>;
    })}</ul>
  </section>;
}

function Composer({item,busy,close,submit}:{item:Announcement|null;busy:boolean;close:()=>void;submit:(input:Record<string,unknown>)=>Promise<unknown>}){
  const [audience,setAudience]=useState(item?.audience??'all');
  const [delivery,setDelivery]=useState(item?.status==='scheduled'?'schedule':'send');
  const [search,setSearch]=useState('');
  const [students,setStudents]=useState<Student[]>([]);
  const [selected,setSelected]=useState<string[]>(item?.selected??[]);
  const [known,setKnown]=useState<Record<string,string>>({});
  const [error,setError]=useState('');
  useEffect(()=>{
    if(audience!=='selected'||search.trim().length<2)return;
    const controller=new AbortController();
    const timer=window.setTimeout(()=>{
      void hubFetch<{students:Student[]}>(api+'?'+new URLSearchParams({students:search.trim()}),undefined,controller.signal).then(data=>{
        if(controller.signal.aborted)return;
        setStudents(data.students);setError('');
        setKnown(labels=>({...labels,...Object.fromEntries(data.students.map(user=>[user.id,user.email]))}));
      }).catch(problem=>{if(!controller.signal.aborted)setError(problem.message);});
    },250);
    return()=>{controller.abort();window.clearTimeout(timer);};
  },[search,audience]);
  function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const f=new FormData(event.currentTarget);
    const action=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='draft'?'draft':delivery;
    void submit({action,id:item?.id,title:asText(f,'title'),body:asText(f,'body'),category:asText(f,'category'),
      destination:asText(f,'destination'),audience,selected,publish_at:asText(f,'publish'),expires_at:asText(f,'expiry'),
      dashboard:f.get('dashboard')==='on',public_home:audience==='all'&&f.get('public')==='on'});
  }
  return <form className={card+' grid gap-3'} onSubmit={save}>
    <h2 className="font-semibold">{item?'Edit announcement':'New announcement'}</h2>
    <Label text="Title"><input name="title" className={field} required maxLength={140} defaultValue={item?.title}/></Label>
    <Label text="Message"><textarea name="body" className={field} required maxLength={1000} defaultValue={item?.body}/></Label>
    <div className="grid gap-2 sm:grid-cols-2">
      <Label text="Category"><select name="category" className={field} defaultValue={item?.category??'notice'}>
        <option value="notice">Notice</option><option value="academic">Academic</option><option value="event">Event</option></select></Label>
      <Label text="Destination"><select name="destination" className={field} defaultValue={item?.destination??''}>
        <option value="">No destination</option>{announcementLinks.map(([path,label])=><option key={path} value={path}>{label}</option>)}</select></Label>
      <Label text="Send to"><select className={field} value={audience} onChange={event=>setAudience(event.target.value)}>
        <option value="all">All approved students</option><option value="paid">Active paid members</option><option value="free">Free students</option>
        <option value="selected">Selected students</option></select></Label>
      <Label text="Delivery"><select className={field} value={delivery} onChange={event=>setDelivery(event.target.value)}>
        <option value="send">Send now</option><option value="schedule">Schedule for later</option></select></Label>
      {delivery==='schedule'&&<Label text="Publish time (India)"><input className={field} name="publish" type="datetime-local" required defaultValue={kolkataInput(item?.publish_at)}/></Label>}
      <Label text="Expiry time (India, optional)"><input className={field} name="expiry" type="datetime-local" defaultValue={kolkataInput(item?.expires_at)}/></Label>
    </div>
    {audience==='selected'&&<div className="grid gap-2">
      <Label text="Find approved students by email"><input className={field} value={search} onChange={event=>setSearch(event.target.value)}/></Label>
      {error&&<p role="alert" className="text-xs text-[var(--danger)]">{error}</p>}
      {search.trim().length>=2&&students.map(user=><label key={user.id} className="break-words text-xs"><input type="checkbox" checked={selected.includes(user.id)}
        onChange={()=>setSelected(items=>items.includes(user.id)?items.filter(id=>id!==user.id):[...items,user.id])}/> {user.email}</label>)}
      <p className="text-xs">{selected.length} selected</p>
      <div className="flex flex-wrap gap-1">{selected.map(id=><button key={id} type="button" className={button} onClick={()=>setSelected(items=>items.filter(key=>key!==id))}>
        Remove {known[id]??id.slice(0,8)}</button>)}</div>
    </div>}
    <label className="text-xs"><input type="checkbox" name="dashboard" defaultChecked={item?.dashboard}/> Show in dashboard announcements</label>
    {audience==='all'&&<label className="text-xs"><input type="checkbox" name="public" defaultChecked={item?.public_home}/> Publish on the public homepage</label>}
    <div className="flex flex-wrap gap-2">
      <button className={primary} disabled={busy}>{delivery==='send'?'Send now':'Schedule'}</button>
      <button className={button} disabled={busy} value="draft" formNoValidate>Save draft</button>
      <button type="button" className={button} onClick={close}>Close</button>
    </div>
  </form>;
}
