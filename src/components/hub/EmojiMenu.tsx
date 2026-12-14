'use client';
import { useEffect, useRef, useState } from 'react';
import { button } from './ui';

export function EmojiMenu({label,onSelect,disabled=false}:{label:string;onSelect:(emoji:string)=>void;disabled?:boolean}) {
  const [open,setOpen]=useState(false);
  const [error,setError]=useState(false);
  const [loading,setLoading]=useState(true);
  const dialog=useRef<HTMLDialogElement>(null);
  const mount=useRef<HTMLDivElement>(null);
  const select=useRef(onSelect);
  useEffect(()=>{select.current=onSelect;},[onSelect]);
  useEffect(()=>{
    if(!open)return;
    const node=dialog.current;
    node?.showModal();
    const closeOnEscape=(event:KeyboardEvent)=>{
      if(event.key!=='Escape'||!node?.open)return;
      event.preventDefault();
      setOpen(false);
    };
    window.addEventListener('keydown',closeOnEscape,true);
    let cancelled=false;
    const container=mount.current;
    void Promise.all([import('emoji-mart'),import('@emoji-mart/data')]).then(([{Picker},data])=>{
      if(cancelled||!container)return;
      const picker = new Picker({
        data:data.default, theme:'dark', set:'native', perLine:7, emojiButtonSize:34,
        previewPosition:'none', skinTonePosition:'search', autoFocus:true,
        onEmojiSelect:({native}:{native:string})=>{select.current(native);setOpen(false);},
      }) as unknown as HTMLElement;
      picker.className='!h-full !min-h-0 !w-full [--rgb-accent:182,243,106] [--rgb-background:29,31,38]';
      container.appendChild(picker);
      setLoading(false);
    }).catch(()=>{if(!cancelled){setError(true);setLoading(false);}});
    return()=>{
      cancelled=true;
      window.removeEventListener('keydown',closeOnEscape,true);
      container?.replaceChildren();
      if(node?.open)node.close();
    };
  },[open]);
  return <>
    <button type="button" className={button} disabled={disabled} aria-haspopup="dialog" aria-expanded={open}
      onClick={()=>{setError(false);setLoading(true);setOpen(true);}}>{label}</button>
    {open&&<dialog ref={dialog} aria-label="Choose an emoji" onCancel={event=>{event.preventDefault();setOpen(false);}}
      className="m-auto w-[min(calc(100vw-1rem),22rem)] overflow-hidden rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--text)] backdrop:bg-black/65">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-2">
        <span className="text-sm font-semibold">Choose an emoji</span>
        <button type="button" className={button} aria-label="Close emoji picker" onClick={()=>setOpen(false)}>Close</button>
      </div>
      <div className="relative h-[min(23rem,calc(100dvh-5rem))]">
        {error&&<p role="alert" className="p-3 text-sm">The emoji picker could not load. Close it and try again.</p>}
        {loading&&<p role="status" className="absolute p-3 text-sm text-[var(--text-2)]">Loading emojis…</p>}
        <div ref={mount} className="h-full" />
      </div>
    </dialog>}
  </>;
}
