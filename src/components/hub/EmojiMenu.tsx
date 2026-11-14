'use client';
import { useEffect, useRef, useState } from 'react';
import { button } from './ui';

export function EmojiMenu({label,onSelect,disabled=false}:{label:string;onSelect:(emoji:string)=>void;disabled?:boolean}) {
  const [open,setOpen]=useState(false);
  const [error,setError]=useState(false);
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
      container.appendChild(new Picker({
        data:data.default, theme:'dark', set:'native', dynamicWidth:true, autoFocus:true,
        onEmojiSelect:({native}:{native:string})=>{select.current(native);setOpen(false);},
      }) as unknown as HTMLElement);
    }).catch(()=>{if(!cancelled)setError(true);});
    return()=>{
      cancelled=true;
      window.removeEventListener('keydown',closeOnEscape,true);
      container?.replaceChildren();
      if(node?.open)node.close();
    };
  },[open]);
  return <>
    <button type="button" className={button} disabled={disabled} aria-haspopup="dialog" onClick={()=>{setError(false);setOpen(true);}}>{label}</button>
    {open&&<dialog ref={dialog} aria-label="Choose an emoji" onCancel={event=>{event.preventDefault();setOpen(false);}}
      className="m-auto w-[min(94vw,25rem)] rounded-xl border border-[#414354] bg-[#1D1F26] p-3 text-[#F1F2F4] backdrop:bg-black/65">
      <button type="button" className={button+' mb-2'} onClick={()=>setOpen(false)}>Close emoji picker</button>
      {error&&<p role="alert">The emoji picker could not load. Close it and try again.</p>}
      <div ref={mount} />
    </dialog>}
  </>;
}
