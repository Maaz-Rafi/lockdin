'use client';

import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {asText,button,card,field,hubFetch,Label,primary} from '@/components/hub/ui';
import type {BattleQuestion} from '@/lib/battle-types';

const api='/api/admin/battle-questions';
type Subject={id:string;name:string};
type Question=Required<BattleQuestion>&{id:string;difficulty:string;status:string;subject_id:string;chapter_id:string;topic_id:string|null;evidence_excerpt:string;
  source:{id:string;title:string;page:number|null;version:string|null}};
type Report={battle_id:string;round:number;reason:string;created_at:string;question?:{question_id:string;snapshot:BattleQuestion}};
type Data={bank:Question[];reports:Report[];subjects:Subject[];chapters:(Subject&{subject_id:string})[];topics:(Subject&{unit_id:string})[]};

export default function BattleQuestions(){
  const [data,setData]=useState<Data|null>(null);
  const [filter,setFilter]=useState('draft');
  const [subject,setSubject]=useState('');
  const [chapter,setChapter]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const refresh=useCallback(async(signal?:AbortSignal)=>{
    try{
      const result=await hubFetch<Data>(api+(filter?'?status='+filter:''),undefined,signal);
      if(!signal?.aborted){setData(result);setError('');}
    }catch(problem){if(!signal?.aborted)setError(problem instanceof Error?problem.message:'Question bank unavailable.');}
  },[filter]);
  useEffect(()=>{
    const controller=new AbortController();
    queueMicrotask(()=>{if(!controller.signal.aborted)void refresh(controller.signal);});
    return()=>controller.abort();
  },[refresh]);
  const change=async(input:Record<string,unknown>)=>{
    if(busy)return;
    setBusy(true);setError('');setNotice('');
    try{
      const result=await hubFetch<{available?:number;pending?:number;generating?:boolean}>(api,input);
      setNotice(input.action==='generate'?(result.generating?'This question set is already generating.':
        (result.available??0)+' approved · '+(result.pending??0)+' waiting for review.'):'Review saved.');
      await refresh();
    }catch(problem){setError(problem instanceof Error?problem.message:'Question bank update failed.');}
    finally{setBusy(false);}
  };
  const generate=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();const form=new FormData(event.currentTarget);
    void change({action:'generate',subject,chapter,topic:asText(form,'topic'),difficulty:asText(form,'difficulty'),count:Number(form.get('count'))});
  };
  return <section className="grid gap-4">
    <h1 className="text-2xl font-bold">Battle question bank</h1>
    {error&&<p role="alert" className="text-sm text-[#FF9B88]">{error}</p>}
    {notice&&<p role="status" className="text-sm text-[#B6F36A]">{notice}</p>}
    <form className={card+' grid gap-2'} onSubmit={generate}>
      <h2 className="font-semibold">Generate draft questions for review</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <Label text="Subject"><select className={field} required value={subject} onChange={event=>{setSubject(event.target.value);setChapter('');}}>
          <option value="">Choose a subject</option>{data?.subjects.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
        <Label text="Chapter"><select className={field} value={chapter} onChange={event=>setChapter(event.target.value)}>
          <option value="">Any published chapter</option>{data?.chapters.filter(item=>item.subject_id===subject).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
        <Label text="Topic"><select className={field} key={chapter} disabled={!chapter} name="topic"><option value="">Any published topic</option>
          {data?.topics.filter(item=>item.unit_id===chapter).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
        <Label text="Difficulty"><select className={field} name="difficulty" defaultValue="medium">
          <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></Label>
        <Label text="Target question count"><select className={field} name="count"><option>5</option><option>10</option><option>15</option></select></Label>
      </div>
      <button className={primary+' justify-self-start'} disabled={busy||!subject}>{busy?'Working…':'Prepare drafts'}</button>
    </form>
    <div className="flex flex-wrap items-end justify-between gap-2"><Label text="Question status"><select className={field} value={filter} onChange={event=>setFilter(event.target.value)}>
      <option value="draft">Drafts awaiting review</option><option value="approved">Approved</option><option value="retired">Retired</option><option value="">All</option></select></Label>
      <button className={button} onClick={()=>void refresh()}>Refresh bank</button></div>
    {data?.bank.length===0&&<p className={card}>No questions in this view.</p>}
    <ul className="space-y-2">{data?.bank.map(question=><li key={question.id} className={card+' grid gap-2'}>
      <p className="text-xs capitalize text-[#C6AFFF]">{question.status} · {question.difficulty} · {data.chapters.find(item=>item.id===question.chapter_id)?.name??'Archived chapter'}</p>
      <h2 className="whitespace-pre-wrap break-words font-semibold">{question.question}</h2>
      <ol className="space-y-1 text-sm">{question.options.map((item,index)=><li key={index} className={index===question.correct?'text-[#B6F36A]':''}>{String.fromCharCode(65+index)}. {item}</li>)}</ol>
      <p className="whitespace-pre-wrap break-words text-sm text-[#BFC0CC]">{question.explanation}</p>
      <p className="text-xs text-[#C6AFFF]">{question.source.title}{question.source.page?' · page '+question.source.page:''}</p>
      {question.evidence_excerpt&&<blockquote className="break-words border-l border-[#A78BFA] pl-2 text-xs text-[#BFC0CC]">{question.evidence_excerpt}</blockquote>}
      <div className="flex flex-wrap gap-2">
        {question.status==='draft'&&<button className={primary} disabled={busy} onClick={()=>{if(window.confirm('Approve this question after reviewing its answer and source?'))void change({action:'approve',id:question.id});}}>Approve</button>}
        {question.status!=='retired'&&<button className={button} disabled={busy} onClick={()=>{if(window.confirm('Retire this question from future matches?'))void change({action:'retire',id:question.id});}}>Retire</button>}
      </div>
    </li>)}</ul>
    <section className={card+' grid gap-2'}><h2 className="font-semibold">Question reports</h2>
      {!data?.reports.length&&<p className="text-sm text-[#BFC0CC]">No question reports.</p>}
      {data?.reports.map((report,index)=><article className="rounded-lg border border-[#333643] p-2" key={report.battle_id+'-'+report.round+'-'+index}>
        <p className="break-words text-sm font-semibold">{report.question?.snapshot.question??'Question '+(report.round+1)}</p>
        <p className="break-words text-sm text-[#BFC0CC]">{report.reason}</p>
        {report.question&&<button className={button+' mt-2'} disabled={busy} onClick={()=>{if(window.confirm('Retire this reported question?'))void change({action:'retire',id:report.question?.question_id});}}>Retire question</button>}
      </article>)}
    </section>
  </section>;
}
