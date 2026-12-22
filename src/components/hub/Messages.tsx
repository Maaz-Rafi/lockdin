'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { reasons, type Message, type Space } from '@/lib/hub/shared';
import { StudentAvatar } from '@/components/ui/StudentAvatar';
import { EmojiMenu } from './EmojiMenu';
import { CommunityMedia } from './Media';
import { button, field, Label } from './ui';

type Change=(input:Record<string,unknown>)=>Promise<boolean>;
export function ChatMessage({space,message,reply,onReply,onParent,change,highlight}:{space:Space;message:Message;
  reply?:Message;onReply:()=>void;onParent:()=>void;change:Change;highlight:boolean}) {
  const [report,setReport]=useState<{media?:string}|null>(null);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [editing,setEditing]=useState(false);
  const [editBody,setEditBody]=useState(message.body);
  const [actionsOpen,setActionsOpen]=useState(false);
  const pressTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const startPress=()=>{
    if(pressTimer.current)clearTimeout(pressTimer.current);
    pressTimer.current=setTimeout(()=>setActionsOpen(v=>!v),450);
  };
  const cancelPress=()=>{
    if(pressTimer.current){clearTimeout(pressTimer.current);pressTimer.current=null;}
  };
  const action=async(input:Record<string,unknown>)=>{
    setBusy(true);
    try{return await change({...input,space:space.id,message:message.id});}finally{setBusy(false);}
  };
  if(message.deleted_at) return <li id={`hub-msg-${message.id}`} tabIndex={-1} className="rounded-xl bg-[var(--surface-3)]/50 px-3 py-2 text-xs text-[var(--text-3)]">Message removed</li>;
  return <li id={`hub-msg-${message.id}`} tabIndex={-1} onTouchStart={startPress} onTouchEnd={cancelPress} onTouchCancel={cancelPress} className={`group rounded-xl px-3 py-2.5 transition-colors hover:bg-[var(--surface-3)] ${highlight?'bg-[var(--accent-soft)]':''}`}>
    <div className="flex gap-2.5">
      {message.official ? (
        <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent-text)]">
          L
        </span>
      ) : (
        <StudentAvatar
          name={message.author?.name || 'Student'}
          seed={message.author?.id || message.author?.name || message.id}
          avatarKey={message.author?.avatarKey}
          avatarUrl={message.author?.avatarUrl || (message.author?.avatar?.startsWith('/api/student/avatar') ? message.author.avatar : undefined)}
          avatarStatus={message.author?.avatarStatus}
          size="sm"
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
          <span className="font-semibold text-[var(--text)]">{message.official?'LOCKD.IN':message.author?.name||'Student'}</span>
          {message.author?.handle&&<span className="text-[var(--accent)]">@{message.author.handle}</span>}
          <time className="text-[var(--text-3)]" dateTime={message.created_at}>{new Date(message.created_at).toLocaleString('en-IN',{dateStyle:'short',timeStyle:'short'})}</time>
          {message.edited_at&&<span className="text-[var(--text-3)]">Edited</span>}
          {message.pinned&&<span className="text-[var(--accent-text)] font-medium">Pinned</span>}
        </div>
        {message.parent_id&&<button className="my-1 block max-w-full truncate border-l-2 border-[var(--accent)] pl-2 text-left text-xs text-[var(--text-2)]" onClick={onParent}>
          {reply?.deleted_at?'Original message removed':reply?.body||'Jump to original message'}
        </button>}
        {editing?<form className="mt-2 grid gap-2" onSubmit={async event=>{
          event.preventDefault();
          if(await action({action:'edit',body:editBody})){setEditing(false);setNotice('Message updated.');}
        }}>
          <Label text="Edit message"><textarea className={field} value={editBody} maxLength={4000} required onChange={event=>setEditBody(event.target.value)}/></Label>
          <div className="flex gap-2"><button className={button} disabled={busy||!editBody.trim()}>{busy?'Saving…':'Save edit'}</button>
            <button type="button" className={button} disabled={busy} onClick={()=>{setEditBody(message.body);setEditing(false);}}>Cancel</button></div>
        </form>:<p className="mt-1 whitespace-pre-wrap break-words text-sm text-[var(--text)]">{message.body}</p>}
        {message.vault_resource_id&&<Link className="mt-2 inline-block text-xs text-[var(--accent)] underline"
          href={`/vault?resource=${encodeURIComponent(message.vault_resource_id)}`}>Open shared Vault material</Link>}
        {message.media.map(media=><div key={media.id} className="mt-2 flex flex-wrap items-center gap-2">
          <CommunityMedia media={media} url={`/api/student/community/media/${media.id}`} />
          <button className={button} onClick={()=>setReport({media:media.id})}>Report file</button>
          {message.own&&<button className={button} onClick={()=>void action({action:'mediaRemove',media:media.id})}>Remove file</button>}
        </div>)}
        {message.poll&&<div aria-label="Poll options" className="my-2 grid max-w-lg gap-1">
          {message.poll.options.map((option,index)=><button key={option} className={button+' flex justify-between gap-2 text-left'}
            disabled={busy} aria-pressed={message.poll?.mine===index} onClick={()=>void action({action:'vote',choice:index})}>
            <span>{option}</span><span>{message.poll?.votes[index]}</span>
          </button>)}
        </div>}
        {!!message.reactions.length&&<div className="mt-2 flex flex-wrap gap-1">
          {message.reactions.map(item=><button key={item.emoji} className={button} aria-pressed={item.mine} disabled={busy}
            onClick={()=>void action({action:'react',emoji:item.emoji,add:!item.mine})}>{item.emoji} {item.count}</button>)}
        </div>}
        <div className={`mt-2 flex flex-wrap items-center gap-1 transition-opacity ${actionsOpen?'opacity-100':'md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100'}`}>
          {space.posting!=='staff'&&<button className={button} onClick={onReply}>Reply</button>}
          <EmojiMenu label="React" disabled={busy} onSelect={emoji=>void action({action:'react',emoji,add:!message.reactions.some(item=>item.emoji===emoji&&item.mine)})}/>
          <button className={button} onClick={()=>void navigator.clipboard.writeText(message.body).then(()=>setNotice('Copied.')).catch(()=>setNotice('Could not copy.'))}>Copy</button>
          {message.own?<>
            {!message.official&&!message.poll&&<button className={button} disabled={busy} onClick={()=>{setEditBody(message.body);setEditing(true);}}>Edit</button>}
            <button className={button} disabled={busy} onClick={()=>{if(window.confirm('Delete this message?'))void action({action:'delete'});}}>Delete</button>
          </>:<>
            <button className={button} onClick={()=>setReport({})}>Report</button>
            {message.author&&<button className={button} disabled={busy} onClick={()=>void action({action:'hide',student:message.author?.id})}>Hide student</button>}
          </>}
          {space.own&&<button className={button} disabled={busy} onClick={()=>void action({action:'pin',pinned:!message.pinned})}>{message.pinned?'Unpin':'Pin'}</button>}
        </div>
        {notice&&<p role="status" className="mt-1 text-xs text-[var(--success)]">{notice}</p>}
        {report&&<ReportForm busy={busy} onCancel={()=>setReport(null)} onSend={async(reason,details)=>{
          if(await action({action:'report',media:report.media,reason,details})){setReport(null);setNotice('Report submitted.');}
        }} />}
      </div>
    </div>
  </li>;
}

export function ReportForm({busy,onCancel,onSend}:{busy:boolean;onCancel:()=>void;onSend:(reason:string,details:string)=>Promise<void>}) {
  return <form className="my-2 grid gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3" onSubmit={event=>{
    event.preventDefault();const form=new FormData(event.currentTarget);void onSend(String(form.get('reason')),String(form.get('details')||''));
  }}>
    <Label text="Reason"><select name="reason" className={field}>{reasons.map(reason=><option key={reason} value={reason}>{reason.replaceAll('-',' ')}</option>)}</select></Label>
    <Label text="Details (optional)"><textarea name="details" className={field} maxLength={1000} /></Label>
    <div className="flex gap-2"><button className={button} disabled={busy}>Submit report</button><button type="button" className={button} onClick={onCancel}>Cancel</button></div>
  </form>;
}
