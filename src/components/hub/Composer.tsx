'use client';

import { useEffect, useRef, useState } from 'react';
import type { Media, Message, Space } from '@/lib/hub/shared';
import { EmojiMenu } from './EmojiMenu';
import { button, field, hubFetch, primary } from './ui';

const api='/api/student/community';
export function Composer({space,reply,clearReply,onSend,onTyping}:{space:Space;reply:Message|null;
  clearReply:()=>void;onSend:(entry:{id:string;body:string;state:'sending'|'failed'|'saved';message?:Message|null;retry?:()=>void})=>void;
  onTyping:()=>void}) {
  const [message,setMessage]=useState('');
  const [poll,setPoll]=useState(false);
  const [options,setOptions]=useState('');
  const [files,setFiles]=useState<Media[]>([]);
  const textInput=useRef<HTMLTextAreaElement>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const request=useRef<{id:string;signature:string}|null>(null);
  const sending=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    void hubFetch<{media:Media[]}>(api+'?space='+space.id+'&uploads=1',undefined,controller.signal).then(({media})=>{
      if(!controller.signal.aborted)setFiles(current=>[...new Map([...media,...current].map(item=>[item.id,item])).values()]);
    }).catch(()=>{});
    return()=>controller.abort();
  },[space.id]);
  if(space.posting==='staff') return <p className="border-t border-[var(--line)] p-3 text-sm text-[var(--text-2)]">Only staff can post announcements here.</p>;

  async function remove(file:Media) {
    try {
      await hubFetch(api,{action:'mediaRemove',space:space.id,media:file.id,draftOnly:true});
      setFiles(current=>current.filter(item=>item.id!==file.id));
      return true;
    } catch(error){setError(error instanceof Error?error.message:'Could not remove the attachment.');return false;}
  }
  async function send() {
    if(sending.current)return;
    setError('');
    const payload={action:'send',space:space.id,body:message,parent:reply?.id,
      poll:poll?options.split('\n').map(value=>value.trim()).filter(Boolean):null};
    const signature=JSON.stringify(payload);
    if(request.current?.signature!==signature){
      if(request.current)onSend({id:request.current.id,body:'',state:'saved'});
      request.current={id:crypto.randomUUID(),signature};
    }
    const id=request.current.id;
    const label=message.trim()||'Poll';
    const deliver=async()=>{
      if(sending.current||request.current?.id!==id)return;
      sending.current=true;
      setBusy(true);setError('');
      onSend({id,body:label,state:'sending'});
      try {
        const result=await hubFetch<{id:string;message?:Message|null}>(api,{...payload,requestId:id});
        setMessage('');setOptions('');setPoll(false);clearReply();request.current=null;
        onSend({id,body:label,state:'saved',message:result.message});
      } catch(error){
        setError(error instanceof Error?error.message:'Message was not saved.');
        onSend({id,body:label,state:'failed',retry:()=>void deliver()});
      } finally {sending.current=false;setBusy(false);}
    };
    await deliver();
  }
  return <form className="grid gap-2 border-t border-[var(--line)] p-3" onSubmit={event=>{event.preventDefault();void send();}}>
    {reply&&<div className="flex items-center gap-2 text-xs text-[var(--accent-text)]">
      <span className="min-w-0 truncate">Replying to {reply.author?.name||'a message'} · {reply.body}</span>
      <button type="button" className={button} onClick={clearReply}>Cancel reply</button>
    </div>}
    {error&&<p role="alert" className="text-xs text-[var(--danger-text)]">{error}</p>}
    {files.length>0&&<ul className="flex flex-wrap gap-2 text-xs">
      {files.map(file=><li key={file.id} className="flex items-center gap-2 rounded-lg bg-[var(--surface-3)] px-2 py-1">
        <span className="max-w-40 truncate">{file.filename}</span>
        <span>Unsent attachment</span>
        <button type="button" className={button} disabled={busy} aria-label={`Remove ${file.filename}`} onClick={()=>void remove(file)}>Remove</button>
      </li>)}
    </ul>}
    <div className="flex items-end gap-2">
      <textarea ref={textInput} disabled={busy} aria-label={poll?'Poll question':'Write a message'} placeholder={poll?'Poll question':`Message ${space.name}`}
        className={field + ' min-w-0 max-sm:text-base'} rows={2} maxLength={4000} value={message}
        onChange={event=>{setMessage(event.target.value);onTyping();}}
        onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();void send();}}} />
      <button type="submit" className={primary + ' min-h-11 shrink-0'} disabled={busy||!message.trim()}>
        {busy?'Sending…':'Send'}
      </button>
    </div>
    {poll&&<textarea disabled={busy} className={field} aria-label="Poll options" placeholder="Two to six options, one per line" rows={3}
      value={options} onChange={event=>setOptions(event.target.value)} />}
    <div className="flex flex-wrap items-center gap-2">
      <EmojiMenu label="Emoji" disabled={busy} onSelect={emoji=>{
        const start=textInput.current?.selectionStart??message.length;
        const end=textInput.current?.selectionEnd??start;
        const next=message.slice(0,start)+emoji+message.slice(end);
        if(next.length>4000)return;
        setMessage(next);
        requestAnimationFrame(()=>{textInput.current?.focus();textInput.current?.setSelectionRange(start+emoji.length,start+emoji.length);});
      }}/>
      <button type="button" className={button} disabled={busy} aria-pressed={poll} onClick={()=>setPoll(value=>!value)}>{poll?'Remove poll':'Add poll'}</button>
    </div>
  </form>;
}
