'use client';
import { ReportIssue } from '@/components/experience/ReportIssue';
import { Shimmer } from '@/components/ui/Shimmer';
import { useCallback,useEffect,useRef,useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, ListChecks, X } from 'lucide-react';
import { button, card, field, hubFetch, primary } from '@/components/hub/ui';
import { DocumentViewer } from '@/components/learning/LazyDocumentViewer';
import { useAIAvailability } from '@/components/ai/use-ai-availability';
import type { Chapter,LearningResource } from '@/lib/learning/types';
import { emptyAnswer,ist,type Answers,type Content,type Paper } from '@/lib/rescue/types';

const api='/api/student/rescue';
type Subject={id:string;name:string;code:string;slug:string};
type Exam=Omit<Paper,'sections'>&{id:string;sections:Paper['sections']};
type Report={total:number;maximum:number;percent:number;questions:{id:string;marks:number;maximum:number;feedback:string;deductions:string;improved:string;revision:string}[]};
type Attempt={id:string;paper_id:string;attempt_no:number;state:string;remaining:number;deadline:string|null;
 revision:number;answers:Answers;serverNow:string;updated_at:string;submission_reason?:string;evaluation?:Report;evaluation_failed?:boolean;score?:number;};
type ResponseData={status:{state:string;opensAt?:string;serverNow?:string};subjects:Subject[];content?:Content|null;chapters?:Pick<Chapter,'id'|'name'|'display_label'|'unit_number'>[];
 notes?:Pick<LearningResource,'id'|'title'|'unit_id'>[];checks?:string[];history?:Attempt[];papers?:Exam[]};
const message=(error:unknown)=>error instanceof Error?error.message:'Please retry.';
const paperUrl=(attempt:string)=>api+'?attempt='+attempt;
function clock(seconds:number){return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');}

export function RescueKit({preview=false}:{preview?:boolean}){
  const router=useRouter();
  const [data,setData]=useState<ResponseData>();
  const [loadedQuery,setLoadedQuery]=useState('');
  const [subject,setSubject]=useState('');
  const [version,setVersion]=useState('draft');
  const [retry,setRetry]=useState(0);
  const [loadError,setLoadError]=useState('');
  const [error,setError]=useState('');
  const [exam,setExam]=useState<Exam>();
  const [busy,setBusy]=useState(false);
  const [audio,setAudio]=useState(false);
  const [previewNote,setPreviewNote]=useState('');
  const [now,setNow]=useState(0);
  const gateOffset=useRef(0);
  const [checkBusy,setCheckBusy]=useState(false);
  const [sheetOpen,setSheetOpen]=useState(false);
  const request=useRef<{paper:string;id:string}|null>(null);
  const player=useRef<HTMLAudioElement>(null);
  const endpoint=preview?'/api/admin/rescue/preview':api;
  const params=new URLSearchParams(preview?{version}:{});
  if(subject)params.set('subject',subject);
  const query=endpoint+'?'+params;
  useEffect(()=>{
    const controller=new AbortController();
    let inFlight=false;
    let openingTimer:ReturnType<typeof setTimeout>|undefined;
    async function load(){
      if(inFlight||controller.signal.aborted)return;
      inFlight=true;
      try {
      const value=await hubFetch<ResponseData>(query,undefined,AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]));
      if(controller.signal.aborted)return;
      gateOffset.current=value.status.serverNow?Date.parse(value.status.serverNow)-Date.now():0;
      setNow(Date.now()+gateOffset.current);
      setLoadError('');
      if(!subject&&value.subjects.length) {
        const saved=preview?null:new URLSearchParams(location.search).get('subject');
        setSubject(value.subjects.find(s=>s.id===saved)?.id??value.subjects[0].id);
      } else if(subject&&!value.subjects.some(item=>item.id===subject)) {
        setSubject(value.subjects[0]?.id??'');
        setAudio(false);setExam(undefined);setError('');
        if(!preview&&value.status.state==='open'){
          const url=new URL(location.href);
          if(value.subjects.length)url.searchParams.set('subject',value.subjects[0].id);
          else url.searchParams.delete('subject');
          history.replaceState(null,'',url);
        }
      }
      setData(value);
      setLoadedQuery(query);
      clearTimeout(openingTimer);
      if(!preview&&value.status.state==='scheduled'&&value.status.opensAt){
        const delay=Date.parse(value.status.opensAt)-(Date.now()+gateOffset.current);
        if(delay>0&&delay<=20000)openingTimer=setTimeout(refresh,delay+25);
      }
      } catch {
        if(!controller.signal.aborted){setData(undefined);setLoadError("That didn't load. Try again?");}
      } finally {inFlight=false;}
    }
    const refresh=()=>void load();
    refresh();
    const timer=preview?undefined:setInterval(refresh,20000);
    window.addEventListener('focus',refresh);
    return ()=>{controller.abort();clearInterval(timer);clearTimeout(openingTimer);window.removeEventListener('focus',refresh);};
  },[query,subject,preview,retry]);
  const choice=data?.subjects.find(s=>s.id===subject);
  const content=data?.content;
  const state=data?.status.state;
  const loading=!loadError&&(!data||loadedQuery!==query||Boolean(data.subjects.length&&(!subject||!choice)));
  const available=Boolean(content?.pack||content?.audio||data?.notes?.length||content?.quizzes.length||content?.checks.length||data?.papers?.length);
  const showMaterials=!loading&&Boolean(choice)&&(preview||state==='open'&&available);
  useEffect(()=>{
    if(preview||state!=='scheduled')return;
    const ticker=setInterval(()=>setNow(Date.now()+gateOffset.current),1000);
    return ()=>clearInterval(ticker);
  },[state,preview]);
  const file=(id:string)=>query+'&file='+encodeURIComponent(id);
  async function start(){
    if(!exam||busy)return;
    setBusy(true);setError('');
    if(request.current?.paper!==exam.id)request.current={paper:exam.id,id:crypto.randomUUID()};
    try{
      const result=await hubFetch<{id:string}>(api,{action:'start',paper:exam.id,requestId:request.current.id});
      router.push('/rescue-kit/attempt/'+result.id+'?subject='+subject);
    }catch(error){setError(message(error));setBusy(false);}
  }
  async function check(item:string,done:boolean){
    setCheckBusy(true);
    try{
      await hubFetch(api,{action:'check',subject,item,done});
      setData(current=>current?{...current,checks:done?[...(current.checks??[]),item]:current.checks?.filter(id=>id!==item)}:current);
    }catch(error){setError(message(error));}
    finally{setCheckBusy(false);}
  }
  const checksTotal=content?.checks.length??0;
  const checksDone=content?.checks.filter(item=>data?.checks?.includes(item.id)).length??0;
  const checklistBody=content?.checks.length?(
    <ul className="divide-y divide-[var(--line)]">
      {content.checks.map(item=>{
        const checked=data?.checks?.includes(item.id)??false;
        return (
          <li key={item.id} className="py-2 first:pt-0 last:pb-0">
            <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl px-2.5 py-2 text-sm transition-colors ${checked?'bg-[var(--accent-soft)] text-[var(--text)]':'hover:bg-[var(--surface-3)] text-[var(--text)]'}`}>
              <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--accent)]" disabled={preview||checkBusy} checked={checked} onChange={e=>void check(item.id,e.target.checked)}/>
              <span className={`flex-1 leading-relaxed ${checked?'line-through text-[var(--text-2)]':''}`}>{item.text}</span>
              {item.priority&&<span className="shrink-0 text-xs font-semibold text-[var(--warning)]">Priority</span>}
            </label>
          </li>
        );
      })}
    </ul>
  ):<p className="text-sm text-[var(--text-2)]">No checklist is published.</p>;

  return <div className="space-y-6">
    <header className="space-y-3 border-b border-[var(--line)] pb-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="type-page-title text-[var(--text)]">{content?.heading||choice?.name||'Last-Night Rescue Kit'}</h1>
          <p className="text-base text-[var(--text-2)]">Exam tomorrow? Start here. Short cards, the traps, and a checklist.</p>
          {content?.examDate&&<p className="text-sm font-medium text-[var(--text-2)] tabular-nums">Exam date · {new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'}).format(new Date(content.examDate+'T00:00:00+05:30'))}</p>}
        </div>
        {showMaterials&&<div className="flex flex-wrap gap-2">
          {content?.pack?<a className={button} href={file(content.pack)}>Download 1-Page Summary Pack</a>:null}
          {content?.audio?<button className={button} type="button" aria-expanded={audio} onClick={()=>setAudio(!audio)}>Listen to Audio Summary</button>:null}
        </div>}
      </div>
      <p className="text-xs text-[var(--text-3)]">Use this as a short revision aid. Keep a healthy sleep schedule before your exam.</p>
    </header>
    {error&&<p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
    {preview&&<section className={card+' flex flex-wrap items-center justify-between gap-3'}>
      <div><h2 className="type-card-title text-[var(--text)]">Admin Preview</h2><p className="text-sm text-[var(--text-2)]">{version==='draft'?'Saved draft':'Published'} · Read-only</p>
        {!loading&&state&&state!=='unknown'&&<p className="text-sm text-[var(--text-2)]">Student availability · {state==='open'?'Window open':state==='scheduled'&&data?.status.opensAt?'Opens '+ist(data.status.opensAt)+' IST':state==='hidden'||state==='disabled'?'Unavailable':'Closed'}</p>}</div>
      <label className="grid gap-1 text-sm text-[var(--text-2)]">Content version<select className={field} value={version} onChange={event=>{setVersion(event.target.value);setData(undefined);setLoadError('');setAudio(false);setExam(undefined);}}>
        <option value="draft">Saved draft</option><option value="published">Published</option>
      </select></label>
    </section>}
    {loadError&&<section className={card+' flex flex-wrap items-center justify-between gap-3'}><p role="alert" className="text-sm text-[var(--text-2)]">{loadError}</p><button className={button} onClick={()=>{setLoadError('');setRetry(value=>value+1);}}>Try again</button></section>}
    {!preview && subject && available && <ReportIssue context={{ page: '/rescue-kit', category: 'material', reference: subject }} />}
    {data?.subjects.length?<nav aria-label="Rescue Kit subjects" className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-1">
      {data.subjects.map(s=><button key={s.id} type="button" aria-pressed={s.id===subject} className={`min-h-10 shrink-0 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${s.id===subject?'bg-[var(--accent-soft)] text-[var(--text)]':'text-[var(--text-2)] hover:text-[var(--text)]'}`}
        onClick={()=>{if(s.id===subject)return;setSubject(s.id);setData({...data,content:undefined,chapters:undefined,notes:undefined,papers:undefined,checks:undefined,history:undefined});setAudio(false);setExam(undefined);setError('');
          if(!preview)history.replaceState(null,'','?subject='+s.id);}}>{s.name} ({s.code})</button>)}
    </nav>:null}
    {loading&&<Shimmer label="Loading Rescue Kit…" kind="cards" />}
    {!preview&&!loading&&!data?.subjects.length&&<section className={card+' space-y-2'}>
      <h2 className="type-card-title text-[var(--text)]">{state==='scheduled'?'Rescue Mode Activates Soon':state==='closed'?'The revision window has closed':state==='disabled'?'Rescue Kit is currently unavailable':'No Rescue subjects are available yet'}</h2>
      <p className="text-sm text-[var(--text-2)]">{state==='open'?'An administrator has not enabled any subjects with published revision content for this window.':'Rescue Kit brings revision materials and practice exams together during scheduled exam windows.'}</p>
      {state==='scheduled'&&data?.status.opensAt&&<><p className="text-sm text-[var(--text)]">Opens {ist(data.status.opensAt)} IST</p>
        {now>0&&<p className="font-mono text-sm tabular-nums text-[var(--accent-text)]">{clock(Math.max(0,Math.ceil((Date.parse(data.status.opensAt)-now)/1000)))} remaining</p>}</>}
    </section>}
    {!preview&&!loading&&Boolean(data?.subjects.length)&&state&&state!=='open'&&<section className={card+' space-y-2'}>
      <h2 className="type-card-title text-[var(--text)]">{state==='scheduled'?'Rescue Mode Activates Soon':state==='closed'?'The revision window has closed':'Rescue Kit is currently unavailable'}</h2>
      <p className="text-sm text-[var(--text-2)]">Rescue Kit brings revision materials and practice exams together during exam windows.</p>
      {state==='scheduled'&&data?.status.opensAt&&<><p className="text-sm text-[var(--text)]">Opens {ist(data.status.opensAt)} IST</p>
        {now>0&&<p className="font-mono text-sm tabular-nums text-[var(--accent-text)]">{clock(Math.max(0,Math.ceil((Date.parse(data.status.opensAt)-now)/1000)))} remaining</p>}</>}
    </section>}
    {!loading&&!loadError&&!available&&(preview||state==='open')&&(data?.subjects.length??0)>0&&<section className={card+' space-y-2'}>
      <h2 className="type-card-title text-[var(--text)]">{preview?'No materials in this version':'No published materials for this subject yet'}</h2>
      <p className="text-sm text-[var(--text-2)]">{preview?'Choose another subject or add materials in Subject Content and Mock Papers.':'Published revision packs, notes, and practice exams will appear here when available.'}</p>
    </section>}
    {showMaterials&&choice&&<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="space-y-5 min-w-0">
        {audio&&content?.audio&&<section className={card+' space-y-3'}>
          <h2 className="type-card-title text-[var(--text)]">{choice.name} audio summary</h2>
          <audio ref={player} controls preload="metadata" className="w-full" src={file(content.audio)} />
          <label className="flex items-center gap-2 text-sm text-[var(--text-2)]">Playback speed
            <select className={field+' w-auto'} onChange={event=>{if(player.current)player.current.playbackRate=Number(event.target.value);}}>
              {[1,1.25,1.5,2].map(rate=><option value={rate} key={rate}>{rate}×</option>)}
            </select>
          </label>
          {content.transcript&&<details className="pt-2"><summary className="cursor-pointer text-sm font-medium text-[var(--accent-text)]">Transcript</summary><p className="type-notes mt-2 whitespace-pre-wrap text-[var(--text-2)]">{content.transcript}</p></details>}
        </section>}
        <section className={card+' space-y-3'}>
          <h2 className="type-card-title text-[var(--text)]">Chapter Quick Notes</h2>
          {data?.chapters?.length?<div className="divide-y divide-[var(--line)]">{data.chapters.map(chapter=><details key={chapter.id} className="py-3 first:pt-0 last:pb-0">
            <summary className="cursor-pointer text-base font-medium text-[var(--text)]">{chapter.display_label||chapter.unit_number}. {chapter.name}</summary>
            <div className="type-notes mt-2 space-y-2 pl-2">
              {data.notes?.filter(note=>note.unit_id===chapter.id).length?data.notes.filter(note=>note.unit_id===chapter.id).map(note=>
                preview?<button key={note.id} type="button" className="block min-h-11 text-left text-base text-[var(--accent-text)] hover:underline" onClick={()=>setPreviewNote(note.id)}>{note.title}</button>:<Link key={note.id} className="inline-flex min-h-11 items-center text-base text-[var(--accent-text)] hover:underline" href={'/vault?resource='+note.id}>{note.title}</Link>):
                <p className="text-sm text-[var(--text-2)]">No featured notes for this chapter.</p>}
            </div>
          </details>)}</div>:<p className="text-sm text-[var(--text-2)]">No chapters are available.</p>}
        </section>
        <section className={card+' space-y-4'}>
          <h2 className="type-card-title text-[var(--text)]">Written mock exams</h2>
          {data?.papers?.length?<div className="divide-y divide-[var(--line)]">{data.papers.map(p=><div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div><h3 className="text-base font-semibold text-[var(--text)]">{p.title}</h3><p className="text-sm text-[var(--text-2)]">{p.marks} marks · {p.duration} minutes · Written practice</p></div>
            <button className={primary} onClick={()=>setExam(p)}>{preview?'Preview mock exam':'Attempt Mock Exam'}</button>
          </div>)}</div>:<p className="text-sm text-[var(--text-2)]">No mock exams are available.</p>}
          {exam&&<div className="space-y-3 border-t border-[var(--line)] pt-4">
            <h3 className="type-card-title text-[var(--text)]">{exam.title}</h3><p className="type-notes text-[var(--text-2)]">{exam.description}</p><p className="type-notes whitespace-pre-wrap text-[var(--text-2)]">{exam.instructions}</p>
            <p className="text-sm text-[var(--text-2)]">{exam.sections.length} sections · {exam.attemptLimit??'Unlimited'} attempts</p>
            <ul className="space-y-1.5 text-sm text-[var(--text-2)]">{exam.sections.map((s,i)=><li key={i}>{s.title} · {s.choose===null?'All questions required':'Choose '+s.choose+' of '+s.questions.length}</li>)}</ul>
            {preview?<ol className="list-decimal space-y-2 pl-5 text-sm text-[var(--text)]">{exam.sections.flatMap(section=>section.questions).map(question=><li key={question.id}>{question.text} · {question.marks} marks</li>)}</ol>:<>
              <p className="text-sm text-[var(--text-2)]">Answers autosave. Use Save &amp; Exit to pause your timer. Time expiry submits your saved answers.</p>
              <button className={primary} disabled={busy} onClick={()=>void start()}>{busy?'Starting…':'Begin exam'}</button>{' '}
            </>}
            <button className={button} disabled={busy} onClick={()=>setExam(undefined)}>Cancel</button>
          </div>}
        </section>
        <section className={card+' space-y-3'}><h2 className="type-card-title text-[var(--text)]">Quick Quiz Practice</h2>
          {content?.quizzes.length?<div className="divide-y divide-[var(--line)]">{content.quizzes.map(q=><details key={q.id} className="py-3 first:pt-0 last:pb-0"><summary className="cursor-pointer text-base font-medium text-[var(--text)]">{q.title}</summary>
            <p className="type-notes my-2 text-[var(--text-2)]">{q.description} {q.date}</p>
            {q.download&&<a className={button} href={file(q.file)}>Download PDF</a>}
            {preview&&!q.pageCount&&<p className="text-sm text-[var(--text-2)]">Preview status · {q.renderState??'Unavailable'}</p>}
            {Array.from({length:q.pageCount??0},(_,i)=>(
              // eslint-disable-next-line @next/next/no-img-element
              <img className="my-3 max-w-full rounded-xl border border-[var(--line)]" key={i} loading="lazy" src={file(q.file)+'&page='+(i+1)} alt={'Practice paper page '+(i+1)} />
            ))}
          </details>)}</div>:<p className="text-sm text-[var(--text-2)]">No quiz PDFs are available.</p>}
        </section>
        {/* Pre-Exam Warmup: one row with Launch duel */}
        <section className={card+' flex flex-wrap items-center justify-between gap-3'}>
          <div>
            <h2 className="type-card-title text-[var(--text)]">Pre-Exam Warmup</h2>
            <p className="text-sm text-[var(--text-2)]">10-question rapid duel in {choice.name} to verify your retention.</p>
          </div>
          {preview?<button className={button} disabled>Launch duel</button>:<Link className={button} href={'/arena/create?subject='+choice.id+'&count=10'}>Launch duel <ArrowRight size={16} strokeWidth={1.5}/></Link>}
        </section>
        {data?.history?.length?<section className={card+' space-y-3'}><h2 className="type-card-title text-[var(--text)]">Attempt history</h2>
          <div className="divide-y divide-[var(--line)]">{data.history.map(a=><div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0">
            <span className="text-[var(--text-2)]">{data.papers?.find(p=>p.id===a.paper_id)?.title??'Mock exam'} · Attempt {a.attempt_no} · {a.state} · {ist(a.updated_at)} IST {a.score!=null?' · '+a.score+' marks':''}</span>
            <Link className={button} href={'/rescue-kit/attempt/'+a.id+'?subject='+subject}>{a.state==='submitted'?'Review attempt':'Open attempt'}</Link>
          </div>)}</div>
        </section>:null}
      </div>

      {/* Sticky desktop checklist panel */}
      <aside className={`${card} hidden lg:block lg:sticky lg:top-20 space-y-3`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="type-card-title flex items-center gap-2 text-[var(--text)]">
            <CheckCircle2 size={18} strokeWidth={1.5} className="text-[var(--success)]" aria-hidden="true" />
            Checklist
          </h2>
          <span className="font-mono text-xs font-medium tabular-nums text-[var(--accent-text)]">
            {checksDone}/{checksTotal}
          </span>
        </div>
        {checklistBody}
      </aside>
    </div>}

    {/* Mobile checklist trigger & bottom sheet (< 1024px) */}
    {showMaterials&&choice&&checksTotal>0&&<>
      <div className="lg:hidden sticky bottom-20 z-20 flex justify-end pointer-events-none">
        <button
          type="button"
          onClick={()=>setSheetOpen(true)}
          className={`${primary} pointer-events-auto shadow-lg`}
        >
          <ListChecks size={18} strokeWidth={1.5} aria-hidden="true" />
          <span className="tabular-nums">Checklist ({checksDone}/{checksTotal})</span>
        </button>
      </div>
      {sheetOpen&&(
        <div role="dialog" aria-modal="true" aria-label="Last-Night Checklist" className="fixed inset-0 z-50 flex items-end lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={()=>setSheetOpen(false)} aria-hidden="true" />
          <div className="relative z-10 max-h-[80dvh] w-full overflow-y-auto rounded-t-2xl border-t border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="type-card-title text-[var(--text)]">Last-Night Checklist</h2>
                <span className="font-mono text-xs font-medium tabular-nums text-[var(--accent-text)]">{checksDone}/{checksTotal}</span>
              </div>
              <button type="button" aria-label="Close checklist" onClick={()=>setSheetOpen(false)} className="grid min-h-11 min-w-11 place-items-center rounded-xl text-[var(--text-2)] hover:bg-[var(--surface-3)]">
                <X size={20} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
            {checklistBody}
          </div>
        </div>
      )}
    </>}
    {preview&&showMaterials&&data?.notes?.some(note=>note.id===previewNote)&&<DocumentViewer resourceId={previewNote} admin onClose={()=>setPreviewNote('')}/>}
  </div>;
}

export function WrittenExam({id,subject}:{id:string;subject:string}){
  const router=useRouter();
  const [data,setData]=useState<{attempt:Attempt;paper:Exam;keyFile?:string}>();
  const [answers,setAnswers]=useState<Answers>({});
  const [position,setPosition]=useState(0);
  const [saveState,setSaveState]=useState('Saved');
  const [error,setError]=useState('');
  const [evaluationMessage,setEvaluationMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const aiAvailability=useAIAvailability();
  const aiBlocked=aiAvailability.loaded&&!aiAvailability.enabled;
  const [seconds,setSeconds]=useState(0);
  const latest=useRef<Answers>({});
  const revision=useRef(0);
  const offset=useRef(0);
  const running=useRef<Promise<boolean>|null>(null);
  const unsaved=useRef(false);
  const back='/rescue-kit'+(subject?'?subject='+encodeURIComponent(subject):'');
  const load=useCallback(async()=>{
    try{
      const value=await hubFetch<{attempt:Attempt;paper:Exam;keyFile?:string}>(paperUrl(id));
      revision.current=value.attempt.revision;
      latest.current=value.attempt.answers;unsaved.current=false;
      offset.current=Date.parse(value.attempt.serverNow)-Date.now();
      setSeconds(value.attempt.deadline?Math.max(0,Math.ceil((Date.parse(value.attempt.deadline)-Date.now()-offset.current)/1000)):value.attempt.remaining);
      setAnswers(value.attempt.answers);setData(value);setError('');setSaveState('Saved');
    }catch(error){setData(undefined);setError(message(error));}
  },[id]);
  useEffect(()=>{void load();},[load]);
  const a=data?.attempt;
  const p=data?.paper;
  const questions=p?.sections.flatMap(section=>section.questions.map(q=>({q,section})))??[];
  const current=questions[position];
  async function save(action='save'):Promise<boolean>{
    while(running.current){const result=await running.current;if(!result)return false;}
    if(action==='save'&&!unsaved.current)return true;
    const sent=latest.current;
    const task=(async()=>{
      setError('');setSaveState('Saving…');
      try{
        const result=await hubFetch<{attempt:Attempt}>(api,{action,attempt:id,revision:revision.current,answers:sent});
        revision.current=result.attempt.revision;
        if(latest.current===sent)unsaved.current=false;
        if(result.attempt.state==='submitted'){await load();return true;}
        if(result.attempt.deadline)
          setSeconds(Math.max(0,Math.ceil((Date.parse(result.attempt.deadline)-Date.parse(result.attempt.serverNow))/1000)));
        setData(value=>value?{...value,attempt:result.attempt}:value);
        setSaveState(unsaved.current?'Unsaved changes':'Saved');
        return true;
      }catch(error){
        if(error instanceof Error && 'status' in error && error.status===403)setData(undefined);
        setError(message(error));setSaveState('Unable to save');return false;
      }
    })();
    running.current=task;
    try{return await task;}finally{if(running.current===task)running.current=null;}
  }
  useEffect(()=>{
    if(a?.state!=='active'||!a.deadline)return;
    const deadline=Date.parse(a.deadline);
    const timer=setInterval(()=>{
      const left=Math.max(0,Math.ceil((deadline-Date.now()-offset.current)/1000));
      setSeconds(left);
      if(!left){clearInterval(timer);void load();}
    },500);
    return ()=>clearInterval(timer);
  },[a?.deadline,a?.state,load]);
  useEffect(()=>{
    if(a?.state!=='active')return;
    const check=async()=>{
      try{
        const value=await hubFetch<{attempt:Attempt;paper:Exam;keyFile?:string}>(paperUrl(id));
        const remote=value.attempt;
        offset.current=Date.parse(remote.serverNow)-Date.now();
        setSeconds(remote.deadline?Math.max(0,Math.ceil((Date.parse(remote.deadline)-Date.now()-offset.current)/1000)):remote.remaining);
        if(remote.state==='submitted'){await load();return;}
        if(unsaved.current){
          if(remote.revision!==revision.current){setError('Another session saved newer answers. Your local edits are preserved; save or reload to resolve the conflict.');setSaveState('Conflict · local edits preserved');}
          return;
        }
        revision.current=remote.revision;
        latest.current=remote.answers;
        setAnswers(remote.answers);
        setData(value);
      }catch(error){
        if(error instanceof Error&&'status' in error&&(error.status===401||error.status===403)){setData(undefined);setError(message(error));}
      }
    };
    const timer=setInterval(check,30000);
    window.addEventListener('focus',check);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',check);};
  },[a?.state,id,load]);
  useEffect(()=>{
    if(a?.state!=='active'||!unsaved.current)return;
    const timer=setTimeout(()=>void save(),650);
    return ()=>clearTimeout(timer);
  },[answers,a?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{
    const prompt=(event:BeforeUnloadEvent)=>{if(unsaved.current){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',prompt);
    const online=()=>{if(a?.state==='active')void save();};
    const periodic=setInterval(online,12000);
    window.addEventListener('online',online);
    return ()=>{clearInterval(periodic);window.removeEventListener('online',online);window.removeEventListener('beforeunload',prompt);};
  },[a?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  function edit(qid:string,patch:Partial<Answers[string]>){
    const next={...latest.current,[qid]:{...(latest.current[qid]??emptyAnswer),...patch,visited:true}};
    latest.current=next;unsaved.current=true;setAnswers(next);setSaveState('Unsaved changes');
  }
  async function choose(index:number){
    if(await save()){
      setPosition(index);
      const question=questions[index]?.q;
      if(question&&!latest.current[question.id]?.visited)edit(question.id,{});
    }
  }
  async function operation(action:string){
    if(busy)return;
    setBusy(true);
    try{
      if(action==='evaluate'){
        setEvaluationMessage('');
        await hubFetch(api,{action,attempt:id});
        await load();
      }else if(await save(action)&&action==='pause')router.push(back);
    }catch(error){
      if(action==='evaluate'){
        setEvaluationMessage(message(error)+' Your submitted answers are saved; you can retry later or review them now.');
        await load();
      }else setError(message(error));
    }
    finally{setBusy(false);}
  }
  const answer=current?(answers[current.q.id]??emptyAnswer):emptyAnswer;
  return <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
    <Link className={button} href={back}>Back to Rescue Kit</Link>
    {error&&<p role="alert" className="text-[var(--danger)]">{error} <button className={button} onClick={()=>{if(!unsaved.current||confirm('Reload the last saved answers? Unsaved changes in this tab will be lost.'))void load();}}>Reload</button></p>}
    {!a||!p?error?<p role="status">Attempt unavailable.</p>:<Shimmer label="Loading exam…" />:<>
      <header className={card+' sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3'}>
        <div><h1 className="text-xl font-bold">{p.title}</h1><p className="text-sm">{p.marks} marks · Attempt {a.attempt_no}</p></div>
        {a.state!=='submitted'&&<div className="flex flex-wrap items-center gap-2">
          <span aria-label="Time remaining" className="font-mono text-lg">{clock(seconds)}</span><span role="status" className="text-xs">{saveState}</span>
          {a.state==='paused'?<button className={primary} disabled={busy} onClick={()=>void operation('resume')}>Resume Exam</button>:<>
            <button className={button} disabled={busy} onClick={()=>void operation('pause')}>Save &amp; Exit</button>
            <button className={primary} disabled={busy} onClick={()=>{if(confirm('Submit these answers? You will be able to review them after submission.'))void operation('submit');}}>Submit Exam</button>
          </>}
        </div>}
      </header>
      {a.state==='submitted'?<section className={card+' space-y-4'}>
        <h2 className="font-bold">{a.submission_reason==='expired'?'Exam auto-submitted':'Mock exam submitted'}</h2>
        {evaluationMessage&&<p role="status" className="text-sm text-[var(--warning)]">{evaluationMessage}</p>}
        {aiBlocked&&!a.evaluation&&<p role="status" className="text-sm text-[var(--warning)]">AI answer analysis is temporarily unavailable ({aiAvailability.message??'pending administrator approval'}). Your submitted answers, answer-sheet export, and model answers remain available.</p>}
        {a.evaluation_failed&&<p role="status" className="text-sm text-[var(--warning)]">Feedback could not be prepared. Your submission is safe; try analysis again later.</p>}
        <ReportIssue context={{ page: '/rescue-kit', category: 'material', reference: id }} />
        <div className="flex flex-wrap gap-2">
          <a className={button} href={paperUrl(id)+'&export=1'}>Download answer sheet</a>
          {data.keyFile&&<a className={button} href={paperUrl(id)+'&file='+data.keyFile}>Download model answer document</a>}
          {!a.evaluation&&<button className={primary} disabled={busy||aiBlocked} onClick={()=>void operation('evaluate')}>{busy?'Analyzing…':aiBlocked?'AI Analysis Unavailable':'Analyze My Answers with AI'}</button>}
          {a.evaluation&&!aiBlocked&&<Link className={primary} href={'/study-companion?rescueAttempt='+id}>Discuss My Mistakes with AI</Link>}
        </div>
        {a.evaluation&&<p className="font-semibold text-[var(--success)]">AI-generated practice feedback · {a.evaluation.total}/{a.evaluation.maximum} ({a.evaluation.percent}%)</p>}
        {a.evaluation?.questions.some(q=>q.revision)&&<aside className="rounded-xl bg-[var(--surface-2)] p-3 text-sm">
          <h3 className="font-semibold">Revision roadmap</h3>
          <ul className="ml-4 list-disc">{[...new Set(a.evaluation.questions.map(q=>q.revision).filter(Boolean))].slice(0,5).map(item=><li key={item}>{item}</li>)}</ul>
        </aside>}
        {questions.map(({q},i)=>{
          const report=a.evaluation?.questions.find(row=>row.id===q.id);
          return <details className="rounded-lg border border-[var(--line-strong)] p-3" key={q.id}><summary>Question {i+1}{report?' · '+report.marks+'/'+report.maximum:''}</summary>
            <p className="my-2 whitespace-pre-wrap">{q.text}</p>
            <p className="whitespace-pre-wrap">Your response · {answers[q.id]?.text||'Unanswered'}</p>
            {q.model&&<p className="mt-2 whitespace-pre-wrap">Model answer · {q.model}</p>}
            {q.criteria&&<p className="mt-2 whitespace-pre-wrap">Marking criteria · {q.criteria}</p>}
            {report&&<div className="mt-2 space-y-2 text-sm"><p>{report.feedback}</p><p>{report.deductions}</p><p>{report.improved}</p><p className="text-[var(--accent-text)]">{report.revision}</p></div>}
          </details>;
        })}
      </section>:a.state==='paused'?<p className={card}>Your timer is paused. Your saved answers are ready when you resume.</p>:current&&<div className="grid gap-4 md:grid-cols-[13rem_minmax(0,1fr)]">
        <nav className={card+' flex flex-wrap content-start gap-2'} aria-label="Exam questions">{questions.map(({q},i)=>{
          const state=answers[q.id], label=(state?.text.trim()?'Answered':state?.visited?'Visited, unanswered':'Not visited')+(state?.review?', marked for review':'');
          return <button key={q.id} className={i===position?primary:button} aria-current={i===position?'step':undefined} aria-label={'Question '+(i+1)+', '+label} onClick={()=>void choose(i)}>{i+1}{state?.review?' •':''}</button>;
        })}</nav>
        <section className={card+' space-y-3'}>
          <p className="text-sm text-[var(--accent-text)]">{current.section.title} · {current.q.marks} marks</p>
          {current.section.instructions&&<p className="text-sm whitespace-pre-wrap">{current.section.instructions}</p>}
          <h2 className="text-lg font-semibold whitespace-pre-wrap break-words">{current.q.text}</h2>
          {current.q.illustration&&(
            // eslint-disable-next-line @next/next/no-img-element
            <img className="max-w-full" src={paperUrl(id)+'&file='+current.q.illustration} alt="Question illustration" />
          )}
          {current.section.choose!==null&&<label className="flex gap-2 text-sm"><input type="checkbox" checked={answer.selected}
            disabled={!answer.selected&&current.section.questions.filter(q=>answers[q.id]?.selected).length>=current.section.choose}
            onChange={event=>edit(current.q.id,{selected:event.target.checked})}/> Include this response · choose {current.section.choose}</label>}
          <textarea aria-label="Written answer" className={field} rows={12} maxLength={10000} value={answer.text} disabled={busy} onChange={event=>edit(current.q.id,{text:event.target.value})}/>
          <div className="flex flex-wrap items-center gap-2" aria-label="Math symbols">{['×','÷','±','√','π','≤','≥','²','∑'].map(symbol=><button className={button} key={symbol} onClick={()=>edit(current.q.id,{text:(answer.text+symbol).slice(0,10000)})}>{symbol}</button>)}</div>
          <div className="flex flex-wrap gap-2">
            <button className={button} aria-pressed={answer.review} onClick={()=>edit(current.q.id,{review:!answer.review})}>Mark for Review</button>
            <button className={button} disabled={!answer.text} onClick={()=>{if(confirm('Clear this written response?'))edit(current.q.id,{text:''});}}>Clear Response</button>
            <button className={button} disabled={!position} onClick={()=>void choose(position-1)}>Previous</button>
            <button className={button} disabled={position===questions.length-1} onClick={()=>void choose(position+1)}>Next</button>
          </div>
        </section>
      </div>}
    </>}
  </main>;
}
