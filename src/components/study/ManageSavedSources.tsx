'use client';

import {useState} from 'react';
import {learningRequest} from '@/components/learning/use-learning';
import {button,card} from '@/components/hub/ui';

type Saved={id:string;title:string;url:string};
export function ManageSavedSources(){
  const [items,setItems]=useState<Saved[]|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const load=async()=>{
    setBusy(true);setError('');
    try{
      const [notes,docs]=await Promise.all([learningRequest('/api/student/study-notes?manage=1'),learningRequest('/api/student/study-documents?manage=1')]);
      setItems([...notes.notes.map((item:{id:string;title:string})=>({...item,url:'/api/student/study-notes'})),
        ...docs.documents.map((item:{id:string;title:string})=>({...item,id:'document-'+item.id,url:'/api/student/study-documents'}))]);
    }catch{setError('Your saved sources could not be loaded.');}
    finally{setBusy(false);}
  };
  const remove=async(item:Saved)=>{
    if(!window.confirm('Permanently delete this private source?'))return;
    setBusy(true);setError('');
    try{await learningRequest(item.url+'?id='+encodeURIComponent(item.id),{method:'DELETE'});
      setItems(previous=>previous?.filter(value=>value.id!==item.id)??[]);}
    catch(problem){setError(problem instanceof Error?problem.message:'Source could not be deleted.');}
    finally{setBusy(false);}
  };
  return <section className={card+' mt-4 grid gap-2'}><h2 className="font-semibold">Your saved sources</h2>
    {items===null&&<button type="button" className={button+' justify-self-start'} disabled={busy} onClick={()=>void load()}>{busy?'Loading…':'Manage private sources'}</button>}
    {items?.length===0&&<p className="text-sm text-[var(--text-2)]">No saved private sources.</p>}
    {error&&<p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
    <ul className="grid gap-2">{items?.map(item=><li className="flex flex-wrap items-center justify-between gap-2" key={item.id}>
      <span className="break-all text-sm">{item.title}</span><button className={button} disabled={busy} onClick={()=>void remove(item)}>Delete source</button></li>)}</ul>
  </section>;
}
