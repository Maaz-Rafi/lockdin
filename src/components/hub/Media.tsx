'use client';
import { useEffect, useRef, useState } from 'react';
import type { Media, Settings } from '@/lib/hub/shared';
import { button, hubFetch } from './ui';

const types:Record<string,string> = {jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
export function CommunityMedia({media,url}:{media:Pick<Media,'filename'|'kind'|'page_count'>;url:string}) {
  const [page,setPage] = useState(1);
  const [open,setOpen] = useState(false);
  const [unavailable,setUnavailable] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    if (!open) return;
    const node = dialog.current;
    node?.showModal();
    return ()=>{ if (node?.open) node.close(); };
  },[open]);
  if (unavailable) return <p className="text-xs text-[#FF9B88]">This preview is unavailable.</p>;
  if (media.kind==='voice') return <audio controls controlsList="nodownload" preload="metadata" aria-label={media.filename}
    className="max-w-full" src={url} onError={()=>setUnavailable(true)} />;
  const pageUrl = (number:number) => url+(url.includes('?')?'&':'?')+`page=${number}`;
  return <>
    <button className={button+' flex max-w-full items-center gap-2'} type="button" onClick={()=>{setPage(1);setOpen(true);}}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img loading="lazy" alt="" src={pageUrl(1)} className="h-12 w-14 shrink-0 rounded object-cover" onError={()=>setUnavailable(true)} />
      <span className="min-w-0 truncate">{media.filename}</span>
      {media.kind==='pdf' && <span className="shrink-0 text-[#A6A7B6]">{media.page_count} pages</span>}
    </button>
    {open && <dialog ref={dialog} onCancel={event=>{event.preventDefault();setOpen(false);}}
      aria-label={media.filename} className="m-auto max-h-[90dvh] w-[min(95vw,58rem)] rounded-xl border border-[#414354] bg-[#1D1F26] p-4 text-white backdrop:bg-black/80">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-full break-all text-sm font-semibold">{media.filename}</p>
        <button className={button} onClick={()=>setOpen(false)}>Close preview</button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={page} src={pageUrl(page)} alt={`Page ${page} of ${media.filename}`} className="mx-auto max-h-[70dvh] w-auto object-contain"
        onError={()=>{setOpen(false);setUnavailable(true);}} />
      {media.page_count>1 && <div className="mt-3 flex items-center justify-center gap-3 text-xs">
        <button className={button} disabled={page<=1} onClick={()=>setPage(value=>value-1)}>Previous</button>
        <span>{page} / {media.page_count}</span>
        <button className={button} disabled={page>=media.page_count} onClick={()=>setPage(value=>value+1)}>Next</button>
      </div>}
    </dialog>}
  </>;
}

export function uploadBytes(url:string,file:File,mime:string,onProgress:(progress:number)=>void,signal:AbortSignal) {
  return new Promise<void>((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    if (signal.aborted) { reject(new Error('Upload cancelled.')); return; }
    xhr.open('PUT',url);
    xhr.timeout=120000;
    xhr.setRequestHeader('Content-Type',mime);
    const abort=()=>xhr.abort();
    signal.addEventListener('abort',abort,{once:true});
    xhr.upload.onprogress=event=>{ if(event.lengthComputable) onProgress(Math.round(event.loaded/event.total*100)); };
    xhr.onload=()=>xhr.status>=200&&xhr.status<300 ? resolve() : reject(new Error('Upload failed.'));
    xhr.onerror=xhr.ontimeout=()=>reject(new Error('Upload could not finish. Try again.'));
    xhr.onabort=()=>reject(new Error('Upload cancelled.'));
    xhr.onloadend=()=>signal.removeEventListener('abort',abort);
    xhr.send(file);
  });
}

export async function attachFile(space:string,file:File,settings:Settings,onProgress:(value:number)=>void,signal:AbortSignal) {
  const mime=file.type.split(';')[0] || types[file.name.split('.').at(-1)?.toLowerCase() ?? ''] || '';
  const limit=mime.startsWith('image/')?settings.image_mb:mime.startsWith('audio/')?settings.voice_mb:settings.pdf_mb;
  if (file.size>limit*1048576) throw new Error(`This file exceeds the ${limit} MB limit.`);
  const endpoint='/api/student/community';
  const ticket=await hubFetch<{id:string;uploadUrl:string}>(endpoint,{action:'upload',space,filename:file.name,mime,bytes:file.size,rights:true},signal);
  try {
    await uploadBytes(ticket.uploadUrl,file,mime,onProgress,signal);
    const result=await hubFetch<{media:Media}>(endpoint,{action:'uploadComplete',space,media:ticket.id},signal);
    return result.media;
  } catch(error) {
    void hubFetch(endpoint,{action:'mediaRemove',space,media:ticket.id,draftOnly:true}).catch(()=>{});
    throw error;
  }
}

export function VoiceRecorder({limit,onAttach,disabled}:{limit:number;onAttach:(file:File)=>void;disabled:boolean}) {
  const session=useRef<{recorder:MediaRecorder;stream:MediaStream;discard:boolean;timer:number;interval:number}|null>(null);
  const alive=useRef(true);
  const [recording,setRecording]=useState(false);
  const [requesting,setRequesting]=useState(false);
  const [seconds,setSeconds]=useState(0);
  const [draft,setDraft]=useState<{file:File;url:string}|null>(null);
  const [error,setError]=useState('');
  const [needsReload,setNeedsReload]=useState(false);
  useEffect(()=>{
    alive.current=true;
    return ()=>{
      alive.current=false;
      const current=session.current;
      if (!current) return;
      current.discard=true;
      clearTimeout(current.timer);clearInterval(current.interval);
      if (current.recorder.state!=='inactive') current.recorder.stop();
      current.stream.getTracks().forEach(track=>track.stop());
    };
  },[]);
  useEffect(()=>()=>{if(draft) URL.revokeObjectURL(draft.url);},[draft]);
  async function start() {
    setError('');
    setNeedsReload(false);
    const page=document as Document & {
      permissionsPolicy?:{allowsFeature:(name:string)=>boolean};
      featurePolicy?:{allowsFeature:(name:string)=>boolean};
    };
    if ((page.permissionsPolicy??page.featurePolicy)?.allowsFeature('microphone')===false) {
      setError('Reload Community to enable the browser’s microphone prompt.');
      setNeedsReload(true);
      return;
    }
    const mime=typeof MediaRecorder==='undefined' ? undefined :
      ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported(type));
    if (!mime || !navigator.mediaDevices?.getUserMedia) {setError('Voice recording is unavailable in this browser.');return;}
    setRequesting(true);
    let stream:MediaStream|undefined;
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if (!alive.current) {stream.getTracks().forEach(track=>track.stop());return;}
      const recorder=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:64000});
      const chunks:Blob[]=[];
      recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
      const begin=Date.now();
      const current={recorder,stream,discard:false,timer:0,interval:0};
      session.current=current;
      recorder.onstop=()=>{
        clearTimeout(current.timer);clearInterval(current.interval);
        current.stream.getTracks().forEach(track=>track.stop());
        session.current=null;
        if (!alive.current) return;
        setRecording(false);
        if (current.discard || !chunks.length) return;
        const extension=mime.includes('mp4')?'m4a':mime.includes('ogg')?'ogg':'webm';
        const file=new File(chunks,`Voice note.${extension}`,{type:mime});
        setDraft({file,url:URL.createObjectURL(file)});
      };
      recorder.onerror=()=>{current.discard=true;current.stream.getTracks().forEach(track=>track.stop());if(alive.current)setError('Recording could not finish.');};
      recorder.start(200);
      setSeconds(0);setRecording(true);
      current.timer=window.setTimeout(()=>{if(recorder.state!=='inactive')recorder.stop();},limit*1000);
      current.interval=window.setInterval(()=>setSeconds(Math.min(limit,Math.floor((Date.now()-begin)/1000))),250);
    } catch (failure) {
      stream?.getTracks().forEach(track=>track.stop());
      session.current=null;
      if (!alive.current) return;
      const name=failure instanceof DOMException?failure.name:'';
      if (name==='NotAllowedError'||name==='PermissionDeniedError') {
        setError('Allow microphone access in your browser’s site settings, then try again.');
      } else if (name==='NotFoundError'||name==='DevicesNotFoundError') {
        setError('No microphone was found. Connect or enable a microphone, then try again.');
      } else if (name==='NotReadableError'||name==='AbortError') {
        setError('The microphone could not start. Close other apps using it and check your device’s microphone permissions.');
      } else {
        setError('Voice recording could not start. Try again or use another browser.');
      }
    }
    finally {if(alive.current)setRequesting(false);}
  }
  function stop(cancel=false) {
    const current=session.current;
    if (!current) return;
    current.discard=cancel;
    if (current.recorder.state!=='inactive') current.recorder.stop();
  }
  return <div className="flex flex-wrap items-center gap-2">
    {recording ? <>
      <span role="status" className="text-xs text-[#FFB2A5]">Recording {seconds}s / {limit}s</span>
      <button type="button" className={button} onClick={()=>stop()}>Stop</button>
      <button type="button" className={button} onClick={()=>stop(true)}>Cancel recording</button>
    </> : draft ? <>
      <audio aria-label="Preview recording" controls src={draft.url} className="max-w-full" />
      <button type="button" className={button} disabled={disabled} onClick={()=>{onAttach(draft.file);setDraft(null);}}>Attach voice note</button>
      <button type="button" className={button} onClick={()=>setDraft(null)}>Discard recording</button>
    </> : <button type="button" className={button} disabled={disabled||requesting} onClick={()=>void start()}>
      {requesting?'Waiting for microphone…':'Record voice note'}
    </button>}
    {error && <p role="alert" className="text-xs text-[#FFB2A5]">{error}</p>}
    {needsReload && <button type="button" className={button} onClick={()=>window.location.reload()}>Reload Community</button>}
  </div>;
}
