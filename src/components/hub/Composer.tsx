'use client';

import { useEffect, useRef, useState } from 'react';
import type { Media, Message, Settings, Space } from '@/lib/hub/shared';
import { reactions } from '@/lib/hub/shared';
import { attachFile, VoiceRecorder } from './Media';
import { button, field, hubFetch, primary } from './ui';

const api='/api/student/community';
export function Composer({space,settings,reply,clearReply,onSend,onTyping}:{space:Space;settings:Settings;reply:Message|null;
  clearReply:()=>void;onSend:(body:string,pending:boolean)=>void;onTyping:()=>void}) {
  const [message,setMessage]=useState('');
  const [rights,setRights]=useState(false);
  const [poll,setPoll]=useState(false);
  const [options,setOptions]=useState('');
  const [resource,setResource]=useState('');
  const [files,setFiles]=useState<Media[]>([]);
  const [progress,setProgress]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const upload=useRef<AbortController|null>(null);
  const request=useRef<{id:string;signature:string}|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    void hubFetch<{media:Media[]}>(api+'?space='+space.id+'&uploads=1',undefined,controller.signal).then(({media})=>{
      if(!controller.signal.aborted)setFiles(current=>[...new Map([...media,...current].map(item=>[item.id,item])).values()]);
    }).catch(()=>{});
    return()=>controller.abort();
  },[space.id]);
  const processing=files.some(file=>['queued','processing','uploading'].includes(file.state));
  useEffect(()=>()=>upload.current?.abort(),[]);
  useEffect(()=>{
    if(!processing)return;
    const controller=new AbortController();
    const timer=window.setInterval(()=>{
      for(const file of files.filter(item=>['queued','processing','uploading'].includes(item.state))) {
        void hubFetch<{media:Media}>(`${api}?space=${space.id}&upload=${file.id}`,undefined,controller.signal)
          .then(result=>setFiles(items=>items.map(item=>item.id===file.id?result.media:item)))
          .catch(()=>{});
      }
    },3000);
    return ()=>{clearInterval(timer);controller.abort();};
  },[files,processing,space.id]);

  if(space.posting==='staff') return <p className="border-t border-[#333643] p-3 text-sm text-[#BFC0CC]">Only staff can post announcements here.</p>;

  async function add(file:File, recording=false) {
    if(upload.current || files.length>=3)return;
    if(!rights && !recording){setError('Confirm your sharing rights before adding a file.');return;}
    const controller=new AbortController();
    upload.current=controller;
    setError('');setProgress(0);
    try {
      const item=await attachFile(space.id,file,settings,setProgress,controller.signal);
      if(!controller.signal.aborted)setFiles(current=>[...current,item]);
    } catch(error) {
      if(!controller.signal.aborted)setError(error instanceof Error?error.message:'Upload failed.');
    } finally {
      upload.current=null;setProgress(null);
    }
  }
  async function remove(file:Media) {
    try {await hubFetch(api,{action:'mediaRemove',space:space.id,media:file.id,draftOnly:true});setFiles(current=>current.filter(item=>item.id!==file.id));}
    catch(error){setError(error instanceof Error?error.message:'Could not remove the attachment.');}
  }
  async function send(textOnly=false) {
    if(busy)return;
    setError('');
    let resourceId:string|null=null;
    if(resource.trim()){
      try {
        const url=new URL(resource,window.location.origin);
        if(url.origin!==window.location.origin||url.pathname!=='/vault')throw new Error();
        resourceId=url.searchParams.get('resource');
        if(!resourceId)throw new Error();
      }catch{setError('Paste a LOCKD.IN Vault preview link.');return;}
    }
    const media=textOnly?[]:files.filter(file=>file.state==='ready').slice(0,3).map(file=>file.id);
    const payload={action:'send',space:space.id,body:message,parent:reply?.id,media,
      poll:poll?options.split('\n').map(value=>value.trim()).filter(Boolean):null,resource:resourceId};
    const signature=JSON.stringify(payload);
    if(request.current?.signature!==signature)request.current={id:crypto.randomUUID(),signature};
    setBusy(true);onSend(message||'Attachment',true);
    try {
      await hubFetch(api,{...payload,requestId:request.current.id});
      setMessage('');setOptions('');setPoll(false);setResource('');clearReply();request.current=null;
      setFiles(items=>items.filter(item=>!media.includes(item.id)));
    } catch(error){setError(error instanceof Error?error.message:'Message was not saved. Retry Send.');}
    finally {setBusy(false);onSend('',false);}
  }
  return <form className="grid gap-2 border-t border-[#333643] p-3" onSubmit={event=>{event.preventDefault();void send();}}
    onDragOver={event=>{if(rights)event.preventDefault();}} onDrop={event=>{event.preventDefault();const file=event.dataTransfer.files[0];if(file)void add(file);}}>
    {reply&&<div className="flex items-center gap-2 text-xs text-[#C6AFFF]">
      <span className="min-w-0 truncate">Replying to {reply.author?.name||'a message'} · {reply.body}</span>
      <button type="button" className={button} onClick={clearReply}>Cancel reply</button>
    </div>}
    {error&&<p role="alert" className="text-xs text-[#FFB2A5]">{error}</p>}
    {progress!==null&&<div className="flex items-center gap-3 text-xs">
      <progress value={progress} max={100} aria-label="Attachment upload" /><span>{progress}%</span>
      <button type="button" className={button} onClick={()=>upload.current?.abort()}>Cancel upload</button>
    </div>}
    {files.length>0&&<ul className="flex flex-wrap gap-2 text-xs">
      {files.map(file=><li key={file.id} className="flex min-w-0 items-center gap-2 rounded-lg bg-[#252832] px-2 py-1">
        <span className="max-w-40 truncate">{file.filename}</span>
        <span role="status">{file.state==='queued'?'Queued for worker':file.state==='failed'?'Validation failed':file.state}</span>
        <button type="button" className={button} aria-label={`Remove ${file.filename}`} onClick={()=>void remove(file)}>Remove</button>
      </li>)}
    </ul>}
    <div className="flex items-end gap-2">
      <textarea aria-label={poll?'Poll question':'Write a message'} placeholder={poll?'Poll question':`Message ${space.name}`}
        className={field} rows={2} maxLength={4000} value={message}
        onChange={event=>{setMessage(event.target.value);onTyping();}}
        onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing&&!processing){event.preventDefault();void send();}}} />
      <button type="submit" className={primary} disabled={busy||processing||(!message.trim()&&!files.some(file=>file.state==='ready')&&!resource.trim())}>
        {busy?'Sending…':'Send'}
      </button>
      {processing&&<button type="button" className={button} disabled={busy||!message.trim()} onClick={()=>void send(true)}>Send text only</button>}
    </div>
    {poll&&<textarea className={field} aria-label="Poll options" placeholder="Two to six options, one per line" rows={3}
      value={options} onChange={event=>setOptions(event.target.value)} />}
    <div className="flex flex-wrap items-center gap-2">
      <details className="relative">
        <summary className={button+' cursor-pointer list-none'}>Emoji</summary>
        <div className="absolute bottom-full left-0 z-10 mb-2 flex w-max gap-1 rounded-lg bg-[#30323C] p-2 shadow-lg">
          {reactions.map(emoji=><button key={emoji} type="button" className={button} onClick={()=>setMessage(value=>value+emoji)}>{emoji}</button>)}
        </div>
      </details>
      <button type="button" className={button} aria-pressed={poll} onClick={()=>setPoll(value=>!value)}>{poll?'Remove poll':'Add poll'}</button>
      {settings.file_kinds.includes('voice')&&<VoiceRecorder limit={settings.voice_seconds} disabled={progress!==null||files.length>=3} onAttach={file=>void add(file,true)} />}
      <details className="min-w-0">
        <summary className={button+' cursor-pointer list-none'}>Share file or Vault link</summary>
        <div className="mt-2 grid gap-2 text-xs">
          <input className={field} aria-label="Vault preview link" value={resource} placeholder="Paste a Vault preview link"
            onChange={event=>setResource(event.target.value)} />
          <label className="flex items-center gap-2"><input type="checkbox" checked={rights} onChange={event=>setRights(event.target.checked)} />I have permission to share this file.</label>
          <input type="file" aria-label="Upload image or PDF"
            accept={[settings.file_kinds.includes('image')?'image/jpeg,image/png,image/webp':'',settings.file_kinds.includes('pdf')?'application/pdf':''].filter(Boolean).join(',')}
            disabled={!rights||progress!==null||files.length>=3||(!settings.file_kinds.includes('image')&&!settings.file_kinds.includes('pdf'))}
            onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void add(file);}} />
        </div>
      </details>
    </div>
  </form>;
}
