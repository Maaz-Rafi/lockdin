'use client';

import { useEffect, useRef, useState } from 'react';
import type { Media, Message, Settings, Space } from '@/lib/hub/shared';
import { communityPdfUnavailable } from '@/lib/hub/shared';
import { EmojiMenu } from './EmojiMenu';
import { attachFile, VoiceRecorder } from './Media';
import { button, field, hubFetch, primary } from './ui';

const api='/api/student/community';
const mediaLabels:Record<string,string>={
  uploading:'Uploading',queued:'Waiting for processing',processing:'Processing',
  ready:'Ready to send',failed:'Failed',
};
const canSendAttachment = (file:Media) => file.kind!=='pdf' && file.state==='ready';
export function Composer({space,settings,reply,clearReply,onSend,onTyping,mediaSignal}:{space:Space;settings:Settings;reply:Message|null;
  clearReply:()=>void;onSend:(entry:{id:string;body:string;state:'sending'|'failed'|'saved';message?:Message|null;retry?:()=>void})=>void;
  onTyping:()=>void;mediaSignal:number}) {
  const [message,setMessage]=useState('');
  const [rights,setRights]=useState(false);
  const [poll,setPoll]=useState(false);
  const [options,setOptions]=useState('');
  const [resource,setResource]=useState('');
  const [files,setFiles]=useState<Media[]>([]);
  const [originals,setOriginals]=useState<Record<string,File>>({});
  const [failedUpload,setFailedUpload]=useState<{file:File;recording:boolean;confirmed:boolean}|null>(null);
  const textInput=useRef<HTMLTextAreaElement>(null);
  const [progress,setProgress]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const upload=useRef<AbortController|null>(null);
  const request=useRef<{id:string;signature:string}|null>(null);
  const sending=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    void hubFetch<{media:Media[]}>(api+'?space='+space.id+'&uploads=1',undefined,controller.signal).then(({media})=>{
      if(!controller.signal.aborted)setFiles(current=>[...new Map([...media,...current].map(item=>[item.id,item])).values()]);
    }).catch(()=>{});
    return()=>controller.abort();
  },[space.id]);
  const processing=files.some(file=>file.kind!=='pdf'&&['queued','processing','uploading'].includes(file.state));
  const attachmentCount=files.filter(file=>file.kind!=='pdf').length;
  useEffect(()=>()=>upload.current?.abort(),[]);
  useEffect(()=>{
    if(!processing)return;
    const controller=new AbortController();
    let active=false;
    const refresh=async()=>{
      if(active||document.hidden)return;
      active=true;
      try{
        const {media}=await hubFetch<{media:Media[]}>(`${api}?space=${space.id}&uploads=1`,undefined,controller.signal);
        const latest=new Map(media.map(item=>[item.id,item]));
        if(!controller.signal.aborted)setFiles(items=>items.map(item=>latest.get(item.id)??item));
      }catch{}finally{active=false;}
    };
    window.addEventListener('focus',refresh);
    if(mediaSignal)void refresh();
    const timer=window.setInterval(refresh,4000);
    return ()=>{clearInterval(timer);controller.abort();window.removeEventListener('focus',refresh);};
  },[processing,space.id,mediaSignal]);

  if(space.posting==='staff') return <p className="border-t border-[#333643] p-3 text-sm text-[#BFC0CC]">Only staff can post announcements here.</p>;

  async function add(file:File, recording=false, replacing=false) {
    if(file.type.split(';')[0].toLowerCase()==='application/pdf'||/\.pdf$/i.test(file.name.trim())){
      setError(communityPdfUnavailable);return;
    }
    if(upload.current || (!replacing&&attachmentCount>=3))return;
    if(!rights && !recording && !replacing){setError('Confirm your sharing rights before adding a file.');return;}
    const controller=new AbortController();
    upload.current=controller;
    setError('');setFailedUpload(null);setProgress(0);
    try {
      const item=await attachFile(space.id,file,settings,setProgress,controller.signal);
      if(!controller.signal.aborted){
        setOriginals(items=>({...items,[item.id]:file}));
        setFiles(current=>[...current,item]);
      }
    } catch(error) {
      if(!controller.signal.aborted){
        setFailedUpload({file,recording,confirmed:rights||replacing});
        setError(error instanceof Error?error.message:'Upload failed.');
      }
    } finally {
      upload.current=null;setProgress(null);
    }
  }
  async function remove(file:Media) {
    try {
      await hubFetch(api,{action:'mediaRemove',space:space.id,media:file.id,draftOnly:true});
      setOriginals(items=>Object.fromEntries(Object.entries(items).filter(([id])=>id!==file.id)));
      setFiles(current=>current.filter(item=>item.id!==file.id));
      return true;
    } catch(error){setError(error instanceof Error?error.message:'Could not remove the attachment.');return false;}
  }
  async function send(textOnly=false) {
    if(sending.current || (!textOnly && (processing||upload.current)))return;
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
    const media=textOnly?[]:files.filter(canSendAttachment).slice(0,3).map(file=>file.id);
    const payload={action:'send',space:space.id,body:message,parent:reply?.id,media,
      poll:poll?options.split('\n').map(value=>value.trim()).filter(Boolean):null,resource:resourceId};
    const signature=JSON.stringify(payload);
    if(request.current?.signature!==signature){
      if(request.current)onSend({id:request.current.id,body:'',state:'saved'});
      request.current={id:crypto.randomUUID(),signature};
    }
    const id=request.current.id;
    const label=message.trim()||'Attachment';
    const deliver=async()=>{
      if(sending.current||request.current?.id!==id)return;
      sending.current=true;
      setBusy(true);setError('');
      onSend({id,body:label,state:'sending'});
      try {
        const result=await hubFetch<{id:string;message?:Message|null}>(api,{...payload,requestId:id});
        setMessage('');setOptions('');setPoll(false);setResource('');clearReply();request.current=null;
        setOriginals(items=>Object.fromEntries(Object.entries(items).filter(([id])=>!media.includes(id))));
        setFiles(items=>items.filter(item=>!media.includes(item.id)));
        onSend({id,body:label,state:'saved',message:result.message});
      } catch(error){
        setError(error instanceof Error?error.message:'Message was not saved.');
        onSend({id,body:label,state:'failed',retry:()=>void deliver()});
      } finally {sending.current=false;setBusy(false);}
    };
    await deliver();
  }
  return <form className="grid gap-2 border-t border-[#333643] p-3" onSubmit={event=>{event.preventDefault();void send();}}
    onDragOver={event=>{if(event.dataTransfer.types.includes('Files'))event.preventDefault();}} onDrop={event=>{event.preventDefault();const file=event.dataTransfer.files[0];if(file)void add(file);}}>
    {reply&&<div className="flex items-center gap-2 text-xs text-[#C6AFFF]">
      <span className="min-w-0 truncate">Replying to {reply.author?.name||'a message'} · {reply.body}</span>
      <button type="button" className={button} onClick={clearReply}>Cancel reply</button>
    </div>}
    {error&&<p role="alert" className="text-xs text-[#FFB2A5]">{error}</p>}
    {failedUpload&&<div className="flex gap-2">
      <button type="button" className={button} onClick={()=>void add(failedUpload.file,failedUpload.recording,failedUpload.confirmed && attachmentCount<3)}>Retry upload</button>
      <button type="button" className={button} onClick={()=>setFailedUpload(null)}>Dismiss failed upload</button>
    </div>}
    {progress!==null&&<div className="flex items-center gap-3 text-xs">
      <progress value={progress} max={100} aria-label="Attachment upload" /><span>Uploading · {progress}%</span>
      <button type="button" className={button} onClick={()=>upload.current?.abort()}>Cancel upload</button>
    </div>}
    {files.length>0&&<ul className="flex flex-wrap gap-2 text-xs">
      {files.map(file=><li key={file.id} className="flex min-w-0 max-w-full flex-wrap items-center gap-2 rounded-lg bg-[#252832] px-2 py-1">
        <span className="max-w-40 truncate">{file.filename}</span>
        <span role="status">{file.kind==='pdf'?'PDF sharing unavailable':mediaLabels[file.state]??file.state}</span>
        {file.kind!=='pdf'&&file.state==='failed'&&originals[file.id]&&<button type="button" className={button} disabled={busy||progress!==null} onClick={async()=>{
          const original=originals[file.id];
          if(original&&await remove(file))void add(original,file.kind==='voice',true);
        }}>Retry file</button>}
        {file.kind!=='pdf'&&file.state==='failed'&&!originals[file.id]&&<span>Select the file again to retry.</span>}
        <button type="button" className={button} disabled={busy} aria-label={`Remove ${file.filename}`} onClick={()=>void remove(file)}>Remove</button>
      </li>)}
    </ul>}
    {files.some(file=>file.kind!=='pdf'&&file.state==='queued')&&<p className="text-xs text-[#BFC0CC]">Files become ready after the next processing run. You can send your text now.</p>}
    <div className="flex items-end gap-2">
      <textarea ref={textInput} disabled={busy} aria-label={poll?'Poll question':'Write a message'} placeholder={poll?'Poll question':`Message ${space.name}`}
        className={field} rows={2} maxLength={4000} value={message}
        onChange={event=>{setMessage(event.target.value);onTyping();}}
        onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing&&!processing){event.preventDefault();void send();}}} />
      <button type="submit" className={primary} disabled={busy||processing||progress!==null||(!message.trim()&&!files.some(canSendAttachment)&&!resource.trim())}>
        {busy?'Sending…':'Send'}
      </button>
      {(processing||progress!==null)&&<button type="button" className={button} disabled={busy||!message.trim()} onClick={()=>void send(true)}>Send text only</button>}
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
      {settings.file_kinds.includes('voice')&&<VoiceRecorder limit={settings.voice_seconds} disabled={progress!==null||attachmentCount>=3} onAttach={file=>void add(file,true)} />}
      <details className="min-w-0">
        <summary className={button+' cursor-pointer list-none'}>{settings.file_kinds.includes('image')?'Share image or Vault link':'Share Vault link'}</summary>
        <div className="mt-2 grid gap-2 text-xs">
          <input className={field} disabled={busy} aria-label="Vault preview link" value={resource} placeholder="Paste a Vault preview link"
            onChange={event=>setResource(event.target.value)} />
          {settings.file_kinds.includes('image')&&<>
            <label className="flex items-center gap-2"><input type="checkbox" checked={rights} onChange={event=>setRights(event.target.checked)} />I have permission to share this image.</label>
            <input type="file" aria-label="Upload image" accept="image/jpeg,image/png,image/webp"
              disabled={!rights||progress!==null||attachmentCount>=3}
              onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void add(file);}} />
          </>}
        </div>
      </details>
    </div>
  </form>;
}
