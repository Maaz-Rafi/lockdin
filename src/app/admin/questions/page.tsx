'use client';

import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {asText,button,card,field,hubFetch,Label,primary} from '@/components/hub/ui';
import type {BattleQuestion} from '@/lib/battle-types';

const api='/api/admin/battle-questions';
const uploadApi='/api/admin/battle-questions/upload';
type Difficulty='easy'|'medium'|'hard';
const DIFFICULTIES:readonly Difficulty[]=['easy','medium','hard'];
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
  difficulty:Difficulty;
  fileName:string;
  questions:PreviewItem[];
  skippedCount:number;
  warnings:string[];
  hasMore?:boolean;
};

export default function BattleQuestions(){
  const [data,setData]=useState<Data|null>(null);
  const [filter,setFilter]=useState('approved');
  const [subject,setSubject]=useState('');
  const [chapter,setChapter]=useState('');
  const [uploadSubject,setUploadSubject]=useState('');
  const [uploadChapter,setUploadChapter]=useState('');
  const [uploadFiles,setUploadFiles]=useState<Record<Difficulty,File|null>>({easy:null,medium:null,hard:null});
  const [replaceExisting,setReplaceExisting]=useState(false);
  const [previews,setPreviews]=useState<UploadPreview[]>([]);
  const [progressText,setProgressText]=useState('');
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
  const selectedFilesCount=DIFFICULTIES.filter(d=>Boolean(uploadFiles[d])).length;
  const extractPreview=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(busy||!uploadSubject||!uploadChapter||!selectedFilesCount)return;
    setBusy(true);setError('');setNotice('');setPreviews([]);
    const extracted:UploadPreview[]=[];
    const batchSize=25;
    const maxBatches=12;
    try{
      for(const diff of DIFFICULTIES){
        const file=uploadFiles[diff];
        if(!file)continue;
        const collected:PreviewItem[]=[];
        const seenStems=new Set<string>();
        const warnings:string[]=[];
        let skippedCount=0;
        let batchStart=1;
        for(let b=0;b<maxBatches;b+=1){
          setProgressText(`Extracting ${diff} ${batchStart}–${batchStart+batchSize-1} from ${file.name}${collected.length?` (${collected.length} found)`:''}…`);
          const form=new FormData();
          form.append('subjectId',uploadSubject);
          form.append('chapterId',uploadChapter);
          form.append('difficulty',diff);
          form.append('batchStart',String(batchStart));
          form.append('batchSize',String(batchSize));
          form.append('file',file);
          const res=await fetch(uploadApi,{method:'POST',body:form});
          const rawText=await res.text();
          let body:(UploadPreview&{error?:string})|null=null;
          try{body=rawText?(JSON.parse(rawText) as UploadPreview&{error?:string}):null;}catch{body=null;}
          if(!res.ok||!body)throw new Error((typeof body?.error==='string'&&body.error)||`Upload failed for ${file.name} (HTTP ${res.status}).`);
          skippedCount+=body.skippedCount??0;
          if(body.warnings?.length)warnings.push(...body.warnings);
          let addedInBatch=0;
          for(const q of body.questions??[]){
            const stem=q.question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
            if(!stem||seenStems.has(stem))continue;
            seenStems.add(stem);
            collected.push(q);
            addedInBatch+=1;
          }
          if(!body.hasMore||addedInBatch===0)break;
          batchStart+=batchSize;
        }
        extracted.push({
          subjectId:uploadSubject,
          chapterId:uploadChapter,
          difficulty:diff,
          fileName:file.name,
          questions:collected,
          skippedCount,
          warnings:[...new Set(warnings)],
        });
      }
      setPreviews(extracted);
      const total=extracted.reduce((sum,item)=>sum+(item.questions?.length??0),0);
      setNotice(`Extracted ${total} questions across ${extracted.length} file${extracted.length===1?'':'s'}. Review below and click Approve & save all.`);
    }catch(problem){
      if(extracted.length)setPreviews(extracted);
      setError(problem instanceof Error?problem.message:'Could not extract questions from file.');
    }finally{
      setProgressText('');
      setBusy(false);
    }
  };
  const confirmImport=async()=>{
    const nonEmpty=previews.filter(p=>p.questions.length>0);
    if(busy||!nonEmpty.length)return;
    setBusy(true);setError('');setNotice('');
    try{
      let totalInserted=0;
      let totalSkipped=0;
      const summaryParts:string[]=[];
      for(const item of nonEmpty){
        let scopeTotal=0;
        for(let offset=0;offset<item.questions.length;offset+=100){
          const chunk=item.questions.slice(offset,offset+100);
          setProgressText(`Saving ${item.difficulty} (${Math.min(offset+chunk.length,item.questions.length)}/${item.questions.length})…`);
          const result=await hubFetch<{insertedCount:number;skippedDuplicates:number;totalApprovedForScope:number}>(uploadApi,{
            subjectId:item.subjectId,
            chapterId:item.chapterId,
            difficulty:item.difficulty,
            fileName:item.fileName,
            replaceExisting:offset===0&&replaceExisting,
            questions:chunk,
          });
          totalInserted+=result.insertedCount;
          totalSkipped+=result.skippedDuplicates;
          scopeTotal=result.totalApprovedForScope;
        }
        summaryParts.push(`${item.difficulty}: ${scopeTotal}`);
      }
      setPreviews([]);
      setUploadFiles({easy:null,medium:null,hard:null});
      setNotice(`Saved ${totalInserted} questions (${totalSkipped} duplicates skipped). Chapter totals → ${summaryParts.join(' · ')}.`);
      await refresh();
    }catch(problem){
      setError(problem instanceof Error?problem.message:'Failed to save uploaded questions.');
    }finally{
      setProgressText('');
      setBusy(false);
    }
  };
  const totalPreviewQuestions=previews.reduce((sum,p)=>sum+p.questions.length,0);
  const selectedCoverage=uploadChapter?data?.coverage?.[uploadChapter]??{easy:0,medium:0,hard:0}:null;
  return <section className="grid gap-4">
    <h1 className="text-2xl font-bold">Battle &amp; Quiz question bank</h1>
    {error&&<p role="alert" className="text-sm text-[#FF9B88]">{error}</p>}
    {notice&&<p role="status" className="text-sm text-[#B6F36A]">{notice}</p>}
    <form className={card+' grid gap-3'} onSubmit={extractPreview}>
      <div>
        <h2 className="font-semibold">Upload chapter questions (.docx / .pdf)</h2>
        <p className="text-xs text-[#BFC0CC]">Upload 1, 2, or all 3 difficulty files (Easy, Medium, Hard) for a chapter at once. Quiz Arena and Battle Arena draw randomly from these approved questions without repeating attempted questions for a student.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Label text="Subject"><select className={field} required value={uploadSubject} onChange={event=>{setUploadSubject(event.target.value);setUploadChapter('');setPreviews([]);}}>
          <option value="">Choose a subject</option>{data?.subjects.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
        <Label text="Chapter"><select className={field} required value={uploadChapter} disabled={!uploadSubject} onChange={event=>{setUploadChapter(event.target.value);setPreviews([]);}}>
          <option value="">Choose a chapter</option>{data?.chapters.filter(item=>item.subject_id===uploadSubject).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {DIFFICULTIES.map(diff=><Label key={diff} text={`${diff.charAt(0).toUpperCase()+diff.slice(1)} file (.docx / .pdf, max 4 MB)`}>
          <input className={field} type="file" accept=".docx,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
            onChange={event=>{const f=event.target.files?.[0]??null;setUploadFiles(prev=>({...prev,[diff]:f}));setPreviews([]);}}/>
        </Label>)}
      </div>
      {selectedCoverage&&<div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-md border border-[#333643] bg-[#111218] px-2.5 py-1 text-[#B6F36A]">Easy: {selectedCoverage.easy}</span>
        <span className="rounded-md border border-[#333643] bg-[#111218] px-2.5 py-1 text-[#C6AFFF]">Medium: {selectedCoverage.medium}</span>
        <span className="rounded-md border border-[#333643] bg-[#111218] px-2.5 py-1 text-[#FF826C]">Hard: {selectedCoverage.hard}</span>
      </div>}
      <label className="flex items-center gap-2 text-xs text-[#BFC0CC]">
        <input type="checkbox" checked={replaceExisting} onChange={event=>setReplaceExisting(event.target.checked)}/>
        <span>Replace previously uploaded questions for the selected difficulty level(s)</span>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button className={primary} disabled={busy||!uploadSubject||!uploadChapter||!selectedFilesCount}>
          {busy?(progressText||'Extracting…'):`Extract & preview ${selectedFilesCount?`(${selectedFilesCount} file${selectedFilesCount===1?'':'s'})`:'questions'}`}
        </button>
        {previews.length>0&&<button type="button" className={button} disabled={busy} onClick={()=>setPreviews([])}>Cancel preview</button>}
      </div>
    </form>
    {previews.length>0&&<section className={card+' grid gap-4 border-[#B6F36A]/40'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-[#B6F36A]">Preview: {totalPreviewQuestions} extracted questions across {previews.length} file{previews.length===1?'':'s'}</h2>
          <p className="text-xs text-[#BFC0CC]">Review extracted questions and click Approve &amp; save all to publish them immediately.</p>
        </div>
        <button type="button" className={primary} disabled={busy||!totalPreviewQuestions} onClick={()=>void confirmImport()}>
          {busy?(progressText||'Saving…'):`Approve & save all ${totalPreviewQuestions} questions`}
        </button>
      </div>
      {previews.map((group,gIdx)=><div key={`${group.difficulty}-${gIdx}`} className="grid gap-2 rounded-lg border border-[#333643] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold capitalize text-[#C6AFFF]">{group.difficulty} · {group.fileName} ({group.questions.length} questions{group.skippedCount?`, ${group.skippedCount} skipped`:''})</h3>
        </div>
        {group.warnings.length>0&&<ul className="list-disc pl-5 text-xs text-[#FBBF24]">{group.warnings.slice(0,5).map((w,i)=><li key={i}>{w}</li>)}</ul>}
        <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">{group.questions.map((item,idx)=><li key={idx} className="rounded-lg border border-[#2A2C35] bg-[#111218]/70 p-3 grid gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold">{idx+1}. {item.question}</p>
            <button type="button" className="text-xs text-[#FF826C] hover:underline shrink-0" onClick={()=>setPreviews(prev=>prev.map((p,pi)=>pi===gIdx?{...p,questions:p.questions.filter((_,qi)=>qi!==idx)}:p))}>Remove</button>
          </div>
          <ol className="space-y-0.5 text-xs">{item.options.map((opt,oIdx)=><li key={oIdx} className={oIdx===item.correct?'text-[#B6F36A] font-semibold':'text-[#BFC0CC]'}>{String.fromCharCode(65+oIdx)}. {opt}</li>)}</ol>
          <p className="text-xs text-[#9B9CAA]">{item.explanation}</p>
        </li>)}</ul>
      </div>)}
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
