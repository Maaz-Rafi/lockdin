'use client';

import Link from 'next/link';
import { Shimmer } from '@/components/ui/Shimmer';
import {useEffect,useState} from 'react';
import {button,card,hubFetch} from '@/components/hub/ui';
import { AdminActivitySection } from '@/components/admin/AdminActivitySection';

type Room={id:string;status:string;visibility:string;timer:number;difficulty:string;question_count:number;
  host_score:number|null;guest_score:number|null;subjects:{name:string}|null};

export default function AdminBattles(){
  const [rooms,setRooms]=useState<Room[]|null>(null);
  const [error,setError]=useState('');
  const refresh=(signal?:AbortSignal)=>hubFetch<{rooms:Room[]}>('/api/admin/battle-questions?rooms=1',undefined,signal).then(data=>{
    if(!signal?.aborted){setRooms(data.rooms);setError('');}
  }).catch(problem=>{if(!signal?.aborted)setError(problem.message);});
  useEffect(()=>{
    const controller=new AbortController();
    void refresh(controller.signal);
    return()=>controller.abort();
  },[]);
  return <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-bold">Battle rooms</h1>
      <div className="flex gap-2"><button className={button} onClick={()=>void refresh()}>Refresh</button>
        <Link className={button} href="/admin/questions">Review questions</Link></div></div>
    {error&&<p role="alert" className="text-sm text-[var(--danger-text)]">{error}</p>}
    <AdminActivitySection
      title="Battle Arena Usage & Outcomes"
      subtitle="Room creation, question preparation, matches joined, and forfeits."
      features={['battle_arena']}
      compact
    />
    {rooms===null&&!error&&<Shimmer label="Loading saved battles…" />}
    {rooms?.length===0&&<p className={card}>No saved battles yet.</p>}
    {rooms?.map(room=><article key={room.id} className={card+' grid gap-1'}>
      <h2 className="font-semibold">{room.subjects?.name??'Subject'}</h2>
      <p className="text-sm capitalize text-[var(--text-2)]">{room.status} · {room.visibility} · {room.difficulty} · {room.question_count} questions · {room.timer}s</p>
      {room.host_score!==null&&<p className="text-xs">Final score {room.host_score} – {room.guest_score??0}</p>}
    </article>)}
  </section>;
}
