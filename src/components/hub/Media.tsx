'use client';
import { useEffect, useRef, useState } from 'react';
import type { Media } from '@/lib/hub/shared';
import { button } from './ui';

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
  if (unavailable) return <p className="text-xs text-[var(--danger)]">This preview is unavailable.</p>;
  if (media.kind==='voice') return <audio controls controlsList="nodownload" preload="metadata" aria-label={media.filename}
    className="max-w-full" src={url} onError={()=>setUnavailable(true)} />;
  const pageUrl = (number:number) => url+(url.includes('?')?'&':'?')+`page=${number}`;
  return <>
    <button className={button+' flex max-w-full items-center gap-2'} type="button" onClick={()=>{setPage(1);setOpen(true);}}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img loading="lazy" alt="" src={pageUrl(1)} className="h-12 w-14 shrink-0 rounded object-cover" onError={()=>setUnavailable(true)} />
      <span className="min-w-0 truncate">{media.filename}</span>
      {media.kind==='pdf' && <span className="shrink-0 text-[var(--text-2)]">{media.page_count} pages</span>}
    </button>
    {open && <dialog ref={dialog} onCancel={event=>{event.preventDefault();setOpen(false);}}
      aria-label={media.filename} className="m-auto max-h-[90dvh] w-[min(95vw,58rem)] rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] p-4 text-[var(--text)] backdrop:bg-black/80">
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
