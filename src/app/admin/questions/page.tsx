'use client';

import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {asText,button,card,field,hubFetch,Label,primary} from '@/components/hub/ui';
import type {BattleQuestion} from '@/lib/battle-types';

const api='/api/admin/battle-questions';
const uploadApi='/api/admin/battle-questions/upload';
type Subject={id:string;name:string};
type Question=Required<BattleQuestion>&{id:string;difficulty:string;status:string;subject_id:string;chapter_id:string;topic_id:string|null;evidence_excerpt:string;
  source:{id:string;title:string;page:number|null;version:string|null}};
type Report={battle_id:string;round:number;reason:string;created_at:string;question?:{question_id:string;snapshot:BattleQuestion}};
type Coverage=Record<string,{easy:number;medium:number;hard:number}>;
type Data={bank:Question[];reports:Report[];subjects:Subject[];chapters:(Subject&{subject_id:string})[];topics:(Subject&{unit_id:string})[];coverage?:Coverage};
type PreviewItem={question:string;options:[string,string,string,string];correct:number;explanation:string};
type UploadPreview={
  subjectId:string;
  chapterId:string;
  difficulty:'easy'|'medium'|'hard';
  fileName:string;
  questions:PreviewItem[];
  skippedCount:number;
  warnings:string[];
};

export default function BattleQuestions(){
  const [data,setData]=useState<Data|null>(null);
  const [filter,setFilter]=useState('approved');
  const [subject,setSubject]=useState('');
  const [chapter,setChapter]=useState('');
  const [uploadSubject,setUploadSubject]=useState('');
  const [uploadChapter,setUploadChapter]=useState('');
  const [uploadDifficulty,setUploadDifficulty]=useState<'easy'|'medium'|'hard'>('easy');
  const [uploadFile,setUploadFile]=useState<File|null>(null);
  const [replaceExisting,setReplaceExisting]=useState(false);
  const [preview,setPreview]=useState<UploadPreview|null>(null);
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
  const extractPreview=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(busy||!uploadSubject||!uploadChapter||!uploadFile)return;
    setBusy(true);setError('');setNotice('');setPreview(null);
    try{
      const form=new FormData();
      form.append('subjectId',uploadSubject);
      form.append('chapterId',uploadChapter);
      form.append('difficulty',uploadDifficulty);
      form.append('file',uploadFile);
      const res=await fetch(uploadApi,{method:'POST',body:form});
      const rawText=await res.text();
      let body:(UploadPreview&{error?:string})|null=null;
      try{body=rawText?(JSON.parse(rawText) as UploadPreview&{error?:string}):null;}catch{body=null;}
      if(!res.ok||!body)throw new Error((typeof body?.error==='string'&&body.error)||`Upload failed (HTTP ${res.status}).`);
      setPreview(body);
      setNotice(`Extracted ${body.questions?.length??0} questions from ${body.fileName}. Review below and confirm to publish.`);
    }catch(problem){
      setError(problem instanceof Error?problem.message:'Could not extract questions from file.');
    }finally{setBusy(false);}
  };
  const confirmImport=async()=>{
    if(busy||!preview||!preview.questions.length)return;
    setBusy(true);setError('');setNotice('');
    try{
      const result=await hubFetch<{insertedCount:number;skippedDuplicates:number;totalApprovedForScope:number}>(uploadApi,{
        subjectId:preview.subjectId,
        chapterId:preview.chapterId,
        difficulty:preview.difficulty,
        fileName:preview.fileName,
        replaceExisting,
        questions:preview.questions,
      });
      setPreview(null);
      setUploadFile(null);
      setNotice(`Saved ${result.insertedCount} questions (${result.skippedDuplicates} duplicates skipped). Approved in this chapter & difficulty: ${result.totalApprovedForScope}.`);
      await refresh();
    }catch(problem){
      setError(problem instanceof Error?problem.message:'Failed to save uploaded questions.');
    }finally{setBusy(false);}
  };
  const selectedCoverage=uploadChapter?data?.coverage?.[uploadChapter]??{easy:0,medium:0,hard:0}:null;
  return <section className="grid gap-4">
    <h1 className="text-2xl font-bold">Battle &amp; Quiz question bank</h1>
    {error&&<p role="alert" className="text-sm text-[#FF9B88]">{error}</p>}
    {notice&&<p role="status" className="text-sm text-[#B6F36A]">{notice}</p>}
    <form className={card+' grid gap-3'} onSubmit={extractPreview}>
      <div>
        <h2 className="font-semibold">Upload chapter questions (.docx / .pdf)</h2>
        <p className="text-xs text-[#BFC0CC]">Upload your Easy, Medium, or Hard question file per chapter. Quiz Arena and Battle Arena draw randomly from these approved questions with zero live AI delay.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Label text="Subject"><select className={field} required value={uploadSubject} onChange={event=>{setUploadSubject(event.target.value);setUploadChapter('');setPreview(null);}}>
          <option value="">Choose a subject</option>{data?.subjects.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
        <Label text="Chapter"><select className={field} required value={uploadChapter} disabled={!uploadSubject} onChange={event=>{setUploadChapter(event.target.value);setPreview(null);}}>
          <option value="">Choose a chapter</option>{data?.chapters.filter(item=>item.subject_id===uploadSubject).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
        <Label text="Difficulty"><select className={field} value={uploadDifficulty} onChange={event=>{setUploadDifficulty(event.target.value as 'easy'|'medium'|'hard');setPreview(null);}}>
          <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></Label>
        <Label text="Question file (.docx or .pdf, max 4 MB)">
          <input className={field} type="file" accept=".docx,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
            onChange={event=>{setUploadFile(event.target.files?.[0]??null);setPreview(null);}}/>
        </Label>
      </div>
      {selectedCoverage&&<div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-md border border-[#333643] bg-[#111218] px-2.5 py-1 text-[#B6F36A]">Easy: {selectedCoverage.easy}</span>
        <span className="rounded-md border border-[#333643] bg-[#111218] px-2.5 py-1 text-[#C6AFFF]">Medium: {selectedCoverage.medium}</span>
        <span className="rounded-md border border-[#333643] bg-[#111218] px-2.5 py-1 text-[#FF826C]">Hard: {selectedCoverage.hard}</span>
      </div>}
      <label className="flex items-center gap-2 text-xs text-[#BFC0CC]">
        <input type="checkbox" checked={replaceExisting} onChange={event=>setReplaceExisting(event.target.checked)}/>
        <span>Replace previously uploaded questions for this chapter &amp; difficulty</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={primary} disabled={busy||!uploadSubject||!uploadChapter||!uploadFile}>{busy?'Extracting…':'Extract & preview questions'}</button>
        {preview&&<button type="button" className={button} disabled={busy} onClick={()=>setPreview(null)}>Cancel preview</button>}
      </div>
    </form>
    {preview&&<section className={card+' grid gap-3 border-[#B6F36A]/40'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-[#B6F36A]">Preview: {preview.questions.length} extracted questions ({preview.difficulty})</h2>
          <p className="text-xs text-[#BFC0CC]">{preview.fileName}{preview.skippedCount?` · ${preview.skippedCount} skipped`:''}</p>
        </div>
        <button type="button" className={primary} disabled={busy||!preview.questions.length} onClick={()=>void confirmImport()}>
          {busy?'Saving…':`Approve & save ${preview.questions.length} questions`}
        </button>
      </div>
      {preview.warnings.length>0&&<ul className="list-disc pl-5 text-xs text-[#FBBF24]">{preview.warnings.slice(0,5).map((w,i)=><li key={i}>{w}</li>)}</ul>}
      <ul className="max-h-96 space-y-2 overflow-y-auto pr-1">{preview.questions.map((item,idx)=><li key={idx} className="rounded-lg border border-[#333643] bg-[#111218]/70 p-3 grid gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold">{idx+1}. {item.question}</p>
          <button type="button" className="text-xs text-[#FF826C] hover:underline shrink-0" onClick={()=>setPreview(prev=>prev?{...prev,questions:prev.questions.filter((_,i)=>i!==idx)}:null)}>Remove</button>
        </div>
        <ol className="space-y-0.5 text-xs">{item.options.map((opt,oIdx)=><li key={oIdx} className={oIdx===item.correct?'text-[#B6F36A] font-semibold':'text-[#BFC0CC]'}>{String.fromCharCode(65+oIdx)}. {opt}</li>)}</ol>
        <p className="text-xs text-[#9B9CAA]">{item.explanation}</p>
      </li>)}</ul>
    </section>}
    <form className={card+' grid gap-2'} onSubmit={generate}>
      <h2 className="font-semibold">Generate AI draft questions for review (optional)</h2>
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
      <option value="approved">Approved</option><option value="draft">Drafts awaiting review</option><option value="retired">Retired</option><option value="">All</option></select></Label>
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
