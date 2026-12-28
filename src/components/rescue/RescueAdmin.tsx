'use client';

import { useCallback,useEffect,useState,type ReactNode } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { button,card,field,hubFetch,primary } from '@/components/hub/ui';
import { uploadBytes } from '@/components/hub/Media';
import { RescueKit } from '@/components/rescue/StudentRescue';
import { AdminActivitySection } from '@/components/admin/AdminActivitySection';
import { useAdminSemester } from '@/components/admin/AdminSemesterContext';
import { rescuePortalStatus } from '@/lib/rescue/availability.mjs';
import { emptyContent,emptyPaper,ist,toLocal,toUtc,type Content,type Paper,type Question } from '@/lib/rescue/types';

const api='/api/admin/rescue';
const tabs=['Overview','Scheduling','Subject Content','Mock Papers','Attempts & Evaluations','Admin Preview'];
type Settings={enabled:boolean;opens_at:string|null;closes_at:string|null;override:string;show_history:boolean;show_countdown:boolean;grace_minutes:number};
type Subject={id:string;name:string;code:string};
type FileInfo={id:string;subject_id:string;name:string;purpose:string;size:number;verified:boolean;render_state:string};
type SubjectContent={subject_id:string;enabled:boolean;opens_at:string|null;closes_at:string|null;draft:Content;published:Content|null};
type PaperRecord={id:string;subject_id:string;draft:Paper;active_version:string|null;archived:boolean;updated_at:string};
type Info={settings:Settings;subjects:Subject[];content:SubjectContent[];papers:PaperRecord[];notes:{id:string;title:string;subject_id:string}[];chapters:{id:string;name:string;subject_id:string}[];
  attempts:{id:string;state:string;paper_id:string;attempt_no:number;updated_at:string;has_feedback:number|null;evaluation_failed:boolean;evaluation_until:string|null}[];files:FileInfo[]};
type Save=(input:object)=>Promise<boolean>;
const describe=(e:unknown)=>e instanceof Error?e.message:'Please retry.';
const fieldLabel=(label:string,child:ReactNode)=><label className="grid gap-1 text-sm"><span>{label}</span>{child}</label>;
const updateAt=<T,>(items:T[],index:number,update:Partial<T>)=>items.map((value,i)=>i===index?{...value,...update}:value);
function move<T>(items:T[],index:number,step:number){
  const next=[...items], target=index+step;
  if(target>=0&&target<items.length)[next[index],next[target]]=[next[target],next[index]];
  return next;
}
function Order({index,length,onMove,onRemove}:{index:number;length:number;onMove:(step:number)=>void;onRemove:()=>void}){
  return <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={index===0} onClick={()=>onMove(-1)}>Move up</button>
    <button type="button" className={button} disabled={index===length-1} onClick={()=>onMove(1)}>Move down</button>
    <button type="button" className={button} onClick={()=>{if(confirm('Remove this item from the draft?'))onRemove();}}>Remove</button></div>;
}
function Dates({opens,closes,onChange}:{opens:string|null;closes:string|null;onChange:(field:'opensAt'|'closesAt',value:string|null)=>void}){
  return <div className="grid gap-2 sm:grid-cols-2">
    {fieldLabel('Opens at (IST)',<input type="datetime-local" className={field} value={toLocal(opens)} onChange={e=>onChange('opensAt',toUtc(e.target.value))}/>)}
    {fieldLabel('Closes at (IST)',<input type="datetime-local" className={field} value={toLocal(closes)} onChange={e=>onChange('closesAt',toUtc(e.target.value))}/>)}
  </div>;
}
function Files({subject,purpose,label,value,onChange,files,refresh}:{subject:string;purpose:string;label:string;value:string;onChange:(id:string)=>void;files:FileInfo[];refresh:()=>void}){
  const [progress,setProgress]=useState<number|null>(null);
  const [error,setError]=useState('');
  const formats:Record<string,string>={pack:'.pdf',quiz:'.pdf',audio:'.mp3,.m4a',key:'.pdf,.docx',illustration:'.png,.jpg,.jpeg'};
  async function upload(file:File){
    if(!confirm('Confirm you have permission to upload this file and share it according to its Rescue Kit access settings.'))return;
    setProgress(0);setError('');
    try{
      const ticket=await hubFetch<{id:string;uploadUrl:string;mime:string}>(api,{action:'ticket',subject,purpose,name:file.name,size:file.size,rights:true});
      await uploadBytes(ticket.uploadUrl,file,ticket.mime,setProgress,new AbortController().signal);
      await hubFetch(api,{action:'complete',subject,file:ticket.id});
      onChange(ticket.id);refresh();
    }catch(error){setError(describe(error));}
    finally{setProgress(null);}
  }
  const available=files.filter(file=>file.subject_id===subject&&file.purpose===purpose&&file.verified);
  return <div className="grid gap-2">
    {fieldLabel(label,<select className={field} value={value} disabled={progress!==null} onChange={e=>onChange(e.target.value)}>
      <option value="">No file selected</option>{available.map(f=><option key={f.id} value={f.id}>{f.name} · {Math.ceil(f.size/1024)} KB</option>)}
    </select>)}
    <div className="flex flex-wrap gap-2">{value&&<a className={button} href={api+'?file='+value} target="_blank" rel="noreferrer">Preview file</a>}
      <label className={button+' cursor-pointer'}>Upload {label.toLowerCase()}<input type="file" className="sr-only" disabled={progress!==null} accept={formats[purpose]}
        onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void upload(f);}}/></label>
      {value&&<button className={button} type="button" onClick={()=>{if(confirm('Remove this file from the draft?'))onChange('');}}>Remove file</button>}
      {value&&<button className="inline-flex min-h-8 items-center rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-medium text-[var(--danger-text)] transition hover:opacity-90" type="button" onClick={async()=>{if(!confirm('Permanently delete this uploaded file from Rescue Kit storage? This cannot be undone.'))return;try{await hubFetch(api,{action:'deleteFile',subject,file:value,confirmed:true});onChange('');refresh();}catch(e){setError(describe(e));}}}>Delete file</button>}
    </div>
    {progress!==null&&<p role="status" className="text-xs">{progress===100?'Verifying file…':'Uploading · '+progress+'%'}</p>}
    {error&&<p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
  </div>;
}
function Schedule({initial,save}:{initial:Settings;save:Save}){
  const [value,set]=useState({enabled:initial.enabled,opensAt:initial.opens_at,closesAt:initial.closes_at,override:initial.override,
    history:initial.show_history,countdown:initial.show_countdown,grace:initial.grace_minutes});
  return <section className={card+' grid gap-3'}>
    <h2 className="font-bold">Portal scheduling</h2>
    <label><input type="checkbox" checked={value.enabled} onChange={e=>set({...value,enabled:e.target.checked})}/> Portal enabled</label>
    <Dates opens={value.opensAt} closes={value.closesAt} onChange={(key,time)=>set({...value,[key]:time})}/>
    {fieldLabel('Manual override',<select className={field} value={value.override} onChange={e=>set({...value,override:e.target.value})}>
      <option value="schedule">Follow dated schedule</option><option value="closed">Close portal</option>
      {value.override==='open'&&<option value="open" disabled>Legacy open override · choose schedule or closed</option>}
    </select>)}
    <p className="text-xs text-[var(--text-2)]">Scheduled mode requires both dates. Student and paper windows can narrow this global window; there is no permanent-open control.</p>
    <label><input type="checkbox" checked={value.countdown} onChange={e=>set({...value,countdown:e.target.checked})}/> Show opening time before the window</label>
    <label><input type="checkbox" checked={value.history} onChange={e=>set({...value,history:e.target.checked})}/> Allow completed review after scheduled closing</label>
    {fieldLabel('Grace period for active attempts (minutes)',<input type="number" className={field} min={0} max={30} value={value.grace} onChange={e=>set({...value,grace:Number(e.target.value)})}/>)}
    <button className={primary+' justify-self-start'} onClick={()=>void save({action:'settings',...value})}>Save schedule</button>
  </section>;
}
function SubjectEditor({subject,initial,info,save,refresh}:{subject:string;initial?:SubjectContent;info:Info;save:Save;refresh:()=>void}){
  const [draft,set]=useState({...emptyContent,...initial?.draft});
  const [window,setWindow]=useState({enabled:initial?.enabled??false,opensAt:initial?.opens_at??null,closesAt:initial?.closes_at??null});
  const [preview,setPreview]=useState(false);
  const [dirty,setDirty]=useState(false);
  const patch=(value:Partial<Content>)=>{set(old=>({...old,...value}));setDirty(true);};
  async function persist(publish=false,unpublish=false){
    if(publish&&!confirm('Publish this subject’s revision materials?'))return;
    if(unpublish&&!confirm('Unpublish this subject’s revision materials?'))return;
    if(await save({action:'subject',subject,content:draft,...window,publish,unpublish}))setDirty(false);
  }
  const f=(purpose:string,label:string,value:string,onChange:(id:string)=>void)=><Files subject={subject} purpose={purpose} label={label} value={value} onChange={onChange} files={info.files} refresh={refresh}/>;
  return <section className={card+' grid gap-4'}>
    <h2 className="font-bold">Subject Content · {initial?.published?'Published version available':'No published version'}</h2>
    <p className="text-sm text-[var(--text-2)]">{initial?.published?'Changes are saved as a draft until you publish them. Students continue to see the current published version.':'Draft changes are private to administrators until published and inside the scheduled availability window.'}</p>
    <label><input type="checkbox" checked={window.enabled} onChange={e=>{setWindow({...window,enabled:e.target.checked});setDirty(true);}}/> Enable subject</label>
    <Dates opens={window.opensAt} closes={window.closesAt} onChange={(key,time)=>{setWindow({...window,[key]:time});setDirty(true);}}/>
    {fieldLabel('Hero heading',<input className={field} value={draft.heading} onChange={e=>patch({heading:e.target.value})}/>)}
    {fieldLabel('Subtitle',<textarea className={field} value={draft.subtitle} onChange={e=>patch({subtitle:e.target.value})}/>)}
    {fieldLabel('Exam date',<input type="date" className={field} value={draft.examDate} onChange={e=>patch({examDate:e.target.value})}/>)}
    {f('pack','Revision PDF',draft.pack,pack=>patch({pack}))}
    {f('audio','Audio summary',draft.audio,audio=>patch({audio}))}
    {fieldLabel('Audio transcript',<textarea className={field} value={draft.transcript} onChange={e=>patch({transcript:e.target.value})}/>)}
    <fieldset className="grid gap-2"><legend className="mb-2 font-semibold">Featured Short Written Notes</legend>
      {info.notes.filter(note=>note.subject_id===subject).map(note=><label key={note.id} className="text-sm">
        <input type="checkbox" checked={draft.notes.includes(note.id)} onChange={e=>patch({notes:e.target.checked?[...draft.notes,note.id]:draft.notes.filter(id=>id!==note.id)})}/> {note.title}
      </label>)}
      {!info.notes.some(note=>note.subject_id===subject)&&<p className="text-sm">No published Short Written Notes.</p>}
    </fieldset>
    <fieldset className="grid gap-2"><legend className="font-semibold">Hide chapters from Rescue Kit</legend>
      {info.chapters.filter(chapter=>chapter.subject_id===subject).map(chapter=><label key={chapter.id} className="text-sm">
        <input type="checkbox" checked={draft.hiddenChapters.includes(chapter.id)}
          onChange={e=>patch({hiddenChapters:e.target.checked?[...draft.hiddenChapters,chapter.id]:draft.hiddenChapters.filter(id=>id!==chapter.id)})}/> {chapter.name}
      </label>)}
    </fieldset>
    <fieldset className="grid gap-3"><legend className="mb-2 font-semibold">Quick Quiz PDFs</legend>
      {draft.quizzes.map((q,i)=>{
        const change=(value:Partial<typeof q>)=>patch({quizzes:updateAt(draft.quizzes,i,value)});
        return <div className="grid gap-2 rounded-lg border border-[var(--line-strong)] p-3" key={q.id}>
          {fieldLabel('Paper title',<input className={field} value={q.title} onChange={e=>change({title:e.target.value})}/>)}
          {fieldLabel('Description',<textarea className={field} value={q.description} onChange={e=>change({description:e.target.value})}/>)}
          {fieldLabel('Quiz date',<input className={field} type="date" value={q.date} onChange={e=>change({date:e.target.value})}/>)}
          <Dates opens={q.opensAt} closes={q.closesAt} onChange={(key,time)=>change({[key]:time})}/>
          {f('quiz','Quiz PDF',q.file,file=>change({file}))}
          <label><input type="checkbox" checked={q.download} onChange={e=>change({download:e.target.checked})}/> Allow PDF download</label>
          {!q.download&&q.file&&<div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Preview · {info.files.find(f=>f.id===q.file)?.render_state??'Waiting for verification'}</span>
            <button className={button} onClick={refresh}>Refresh preview status</button>
            {info.files.find(f=>f.id===q.file)?.render_state==='failed'&&
              <button className={button} onClick={()=>void save({action:'retryPreview',subject,file:q.file})}>Retry preview</button>}
          </div>}
          <Order index={i} length={draft.quizzes.length} onMove={step=>patch({quizzes:move(draft.quizzes,i,step)})} onRemove={()=>patch({quizzes:draft.quizzes.filter(x=>x.id!==q.id)})}/>
        </div>;
      })}
      <button className={button+' justify-self-start'} onClick={()=>patch({quizzes:[...draft.quizzes,{id:crypto.randomUUID(),title:'',description:'',date:'',file:'',download:true,opensAt:null,closesAt:null}]})}>Add quiz paper</button>
    </fieldset>
    <fieldset className="grid gap-3"><legend className="mb-2 font-semibold">Last-Night Checklist</legend>
      {draft.checks.map((item,i)=><div className="grid gap-2 rounded-lg border border-[var(--line-strong)] p-3" key={item.id}>
        {fieldLabel('Checklist item '+(i+1),<input className={field} value={item.text} onChange={e=>patch({checks:updateAt(draft.checks,i,{text:e.target.value})})}/>)}
        <label><input type="checkbox" checked={item.priority} onChange={e=>patch({checks:updateAt(draft.checks,i,{priority:e.target.checked})})}/> Priority</label>
        <Order index={i} length={draft.checks.length} onMove={step=>patch({checks:move(draft.checks,i,step)})} onRemove={()=>patch({checks:draft.checks.filter(x=>x.id!==item.id)})}/>
      </div>)}
      <button className={button+' justify-self-start'} onClick={()=>patch({checks:[...draft.checks,{id:crypto.randomUUID(),text:'',priority:false}]})}>Add checklist item</button>
    </fieldset>
    <div className="flex flex-wrap gap-2">
      <button className={button} onClick={()=>setPreview(!preview)}>Preview draft</button>
      <button className={button} onClick={()=>void persist()}>Save Draft</button>
      <button className={primary} onClick={()=>void persist(true)}>Publish</button>
      {initial?.published&&<button className={button} onClick={()=>void persist(false,true)}>Unpublish</button>}
      {dirty&&<span role="status">Unsaved changes</span>}
    </div>
    {preview&&<div className="space-y-2 rounded-lg border border-[var(--danger)] p-4"><h3 className="font-bold">{draft.heading||info.subjects.find(s=>s.id===subject)?.name}</h3><p>{draft.subtitle}</p>
      <p>{draft.pack?'Revision PDF attached':'Revision PDF unavailable'} · {draft.audio?'Audio summary attached':'No audio summary'}</p>
      <ul>{draft.checks.map(check=><li key={check.id}>{check.text}</li>)}</ul></div>}
  </section>;
}
function PaperEditor({subject,info,save,refresh}:{subject:string;info:Info;save:Save;refresh:()=>void}){
  const [selected,setSelected]=useState('');
  const [draft,set]=useState<Paper>(emptyPaper);
  const [preview,setPreview]=useState(false);
  const [dirty,setDirty]=useState(false);
  const [query,setQuery]=useState('');
  const [keyReviewed,setKeyReviewed]=useState(false);
  const existing=info.papers.find(p=>p.id===selected);
  const patch=(value:Partial<Paper>)=>{set(old=>({...old,...value}));setDirty(true);};
  function select(id:string,definition:Paper){
    if(dirty&&!confirm('Discard unsaved edits to the current paper?'))return;
    setSelected(id);set(definition);setDirty(false);setKeyReviewed(false);
  }
  async function persist(publish:boolean){
    if(publish&&!confirm('Publish this paper as a new version for future attempts?'))return;
    if(await save({action:'paper',subject,paper:selected||undefined,expected:existing?.updated_at,definition:draft,publish,keyReviewed})){
      setDirty(false);
      if(!selected)set(emptyPaper);
    }
  }
  const text=(label:string,key:'title'|'description'|'instructions'|'guidance',long=false)=>fieldLabel(label,long?
    <textarea className={field} value={draft[key]??''} onChange={e=>patch({[key]:e.target.value})}/>:
    <input className={field} value={draft[key]??''} onChange={e=>patch({[key]:e.target.value})}/>);
  return <section className={card+' grid gap-4'}>
    <h2 className="font-bold">Mock Papers</h2>
    <div className="grid gap-2">
      {fieldLabel('Find papers',<input className={field} value={query} onChange={e=>setQuery(e.target.value)}/>)}
      {info.papers.filter(p=>p.subject_id===subject&&(p.draft.title||'').toLowerCase().includes(query.toLowerCase())).map(p=>
        <div key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
          <button className={button} disabled={p.archived} onClick={()=>select(p.id,p.draft)}>{p.draft.title||'Untitled paper'}</button>
          <span>{p.archived?'Archived':p.active_version?'Published':'Draft'} · {p.draft.marks} marks · {p.draft.duration} min</span>
          <button className={button} onClick={()=>select('',{...p.draft,title:p.draft.title+' (copy)'})}>Duplicate</button>
        </div>)}
      <button className={button+' justify-self-start'} onClick={()=>select('',emptyPaper)}>New Paper</button>
    </div>
    {text('Title','title')}{text('Description','description',true)}{text('Exam instructions','instructions',true)}{text('Optional grading guidance','guidance',true)}
    <div className="grid gap-2 sm:grid-cols-3">
      {fieldLabel('Duration (minutes)',<input className={field} type="number" min={1} max={360} value={draft.duration} onChange={e=>patch({duration:Number(e.target.value)})}/>)}
      {fieldLabel('Maximum marks',<input className={field} type="number" min={1} max={500} value={draft.marks} onChange={e=>patch({marks:Number(e.target.value)})}/>)}
      {fieldLabel('Attempt limit (blank for unlimited)',<input className={field} type="number" min={1} max={100} value={draft.attemptLimit??''} onChange={e=>patch({attemptLimit:e.target.value?Number(e.target.value):null})}/>)}
    </div>
    <Dates opens={draft.opensAt} closes={draft.closesAt} onChange={(key,time)=>patch({[key]:time})}/>
    <label><input type="checkbox" checked={draft.reveal} onChange={e=>patch({reveal:e.target.checked})}/> Reveal model answers after submission</label>
    <Files subject={subject} purpose="key" label="Answer-key document" value={draft.keyFile??''} onChange={keyFile=>{patch({keyFile});setKeyReviewed(false);}} files={info.files} refresh={refresh}/>
    {draft.keyFile&&<label><input type="checkbox" checked={keyReviewed} onChange={e=>setKeyReviewed(e.target.checked)}/> I reviewed the private document and mapped its grading material to the questions below.</label>}
    {draft.sections.map((section,i)=>{
      const change=(value:Partial<typeof section>)=>patch({sections:updateAt(draft.sections,i,value)});
      return <fieldset key={section.questions[0]?.id??i} className="grid gap-3 rounded-lg border border-[var(--line-strong)] p-3">
        <legend className="font-semibold">Section {i+1}</legend>
        {fieldLabel('Section name',<input className={field} value={section.title} onChange={e=>change({title:e.target.value})}/>)}
        {fieldLabel('Section instructions',<textarea className={field} value={section.instructions} onChange={e=>change({instructions:e.target.value})}/>)}
        {fieldLabel('Questions to choose (blank means all)',<input className={field} type="number" min={1} value={section.choose??''} onChange={e=>change({choose:e.target.value?Number(e.target.value):null})}/>)}
        {section.questions.map((q,j)=>{
          const amend=(value:Partial<Question>)=>change({questions:updateAt(section.questions,j,value)});
          return <div className="grid gap-2 rounded border border-[var(--line-strong)] p-3" key={q.id}>
            <h3 className="font-semibold">Question {j+1}</h3>
            {fieldLabel('Question and subparts',<textarea className={field} value={q.text} onChange={e=>amend({text:e.target.value})}/>)}
            {fieldLabel('Marks',<input className={field} type="number" min={1} max={100} value={q.marks} onChange={e=>amend({marks:Number(e.target.value)})}/>)}
            {fieldLabel('Model answer',<textarea className={field} value={q.model} onChange={e=>amend({model:e.target.value})}/>)}
            {fieldLabel('Marking criteria',<textarea className={field} value={q.criteria} onChange={e=>amend({criteria:e.target.value})}/>)}
            {fieldLabel('Alternative valid approaches',<textarea className={field} value={q.alternatives} onChange={e=>amend({alternatives:e.target.value})}/>)}
            <Files subject={subject} purpose="illustration" label="Question illustration" value={q.illustration??''} onChange={illustration=>amend({illustration})} files={info.files} refresh={refresh}/>
            <Order index={j} length={section.questions.length} onMove={step=>change({questions:move(section.questions,j,step)})} onRemove={()=>change({questions:section.questions.filter(x=>x.id!==q.id)})}/>
          </div>;
        })}
        <button className={button+' justify-self-start'} onClick={()=>change({questions:[...section.questions,{id:crypto.randomUUID(),text:'',marks:5,model:'',criteria:'',alternatives:''}]})}>Add question</button>
        <Order index={i} length={draft.sections.length} onMove={step=>patch({sections:move(draft.sections,i,step)})} onRemove={()=>patch({sections:draft.sections.filter((_,k)=>k!==i)})}/>
      </fieldset>;
    })}
    <button className={button+' justify-self-start'} onClick={()=>patch({sections:[...draft.sections,{title:'',instructions:'',choose:null,questions:[]}]})}>Add section</button>
    <p className="text-sm text-[var(--text-2)]">Students can attempt only a published version during its global, subject, and paper availability windows. Existing attempts keep the version they started with.</p>
    <div className="flex flex-wrap gap-2"><button className={button} onClick={()=>setPreview(!preview)}>Preview as student</button>
      <button className={button} onClick={()=>void persist(false)}>Save Draft</button><button className={primary} onClick={()=>void persist(true)}>Publish version</button>
      {existing?.active_version&&<button className={button} onClick={()=>{if(confirm('Unpublish this paper?'))void save({action:'unpublish',subject,paper:selected});}}>Unpublish</button>}
      {existing&&<button className={button} onClick={async()=>{if(confirm('Archive this paper and retain its attempt history?')&&await save({action:'archive',subject,paper:selected}))select('',emptyPaper);}}>Archive</button>}
      {existing&&<button className="inline-flex min-h-8 items-center rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-medium text-[var(--danger-text)] transition hover:opacity-90" onClick={async()=>{if(confirm('Permanently delete this mock paper, its versions, and all associated student attempts? This cannot be undone.')&&await save({action:'deletePaper',subject,paper:selected,confirmed:true}))select('',emptyPaper);}}>Delete paper</button>}
      {dirty&&<span role="status">Unsaved changes</span>}
    </div>
    {preview&&<div className="space-y-3 rounded border border-[var(--line-strong)] p-4">
      <h3 className="font-semibold">{draft.title}</h3><p>{draft.marks} marks · {draft.duration} minutes</p><p className="whitespace-pre-wrap">{draft.instructions}</p>
      {draft.sections.map((section,i)=><div key={i}><h4>{section.title}</h4>{section.questions.map(q=><p key={q.id} className="whitespace-pre-wrap">{q.text} · {q.marks} marks</p>)}</div>)}
    </div>}
  </section>;
}
export function RescueAdmin(){
  const { matchesSubject } = useAdminSemester();
  const [info,setInfo]=useState<Info>();
  const [tab,setTab]=useState(tabs[0]);
  const [picked,setSubject]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const [now,setNow]=useState(0);
  const visibleSubjects = (info?.subjects ?? []).filter((s) => matchesSubject(s.id));
  const subject = visibleSubjects.some((s) => s.id === picked) ? picked : (visibleSubjects[0]?.id ?? '');
  const refresh=useCallback(async()=>{
    try{const value=await hubFetch<Info>(api);setNow(Date.now());setInfo(value);return value;}
    catch(error){setStatus(describe(error));return null;}
  },[]);
  useEffect(()=>{
    let active=true;
    const timer=window.setTimeout(()=>{if(active)void refresh();},0);
    return ()=>{active=false;window.clearTimeout(timer);};
  },[refresh]);
  async function save(input:object){
    if(busy)return false;
    setBusy(true);setStatus('Saving…');
    try{
      await hubFetch(api,input);
      if(!await refresh())return false;
      const action=(input as {action?:string}).action;
      const publish=(input as {publish?:boolean}).publish===true;
      setStatus(action==='subject'?publish?'Revision materials published. Student access follows the configured schedule.':'Draft saved. Students cannot see these edits until you publish them.'
        :action==='paper'?publish?'A new mock paper version is published for future eligible attempts. Existing attempts keep their original version.':'Mock paper draft saved. Students cannot see it until you publish a version.'
        :action==='settings'?'Schedule saved. The Rescue Kit follows dated global and subject windows.':
        action==='archive'?'Mock paper archived. Existing attempts and their review history are retained.':
        action==='unpublish'?'Mock paper unpublished. Existing attempts retain their saved version.':
        action==='deletePaper'?'Mock paper permanently deleted.':
        action==='deleteFile'?'Uploaded Rescue Kit file permanently deleted.':
        action==='retryPreview'?'Quiz preview queued for processing. Refresh the file status to confirm completion.':'Saved.');
      return true;
    }
    catch(error){setStatus(describe(error));return false;}
    finally{setBusy(false);}
  }
  const setting=info?.settings;
  const portal=rescuePortalStatus(setting,info?.content??[],now);
  return <div className="mx-auto max-w-5xl space-y-4">
    <h1 className="text-2xl font-bold">Last-Night Rescue Kit</h1>
    <nav className="flex flex-wrap gap-2" aria-label="Rescue Kit management">{tabs.map(name=><button key={name} className={tab===name?primary:button} onClick={()=>setTab(name)}>{name}</button>)}</nav>
    {status&&<p role="status">{status}</p>}
    {tab==='Admin Preview'?<RescueKit preview/>:!info?<Shimmer label="Loading Rescue Kit settings…" />:<>
      {tab==='Overview'&&<div className="space-y-4">
        <section className={card+' space-y-2'}>
          <h2 className="font-bold">Portal · {portal}</h2>
          {setting?.opens_at&&<p>Opens {ist(setting.opens_at)} IST</p>}{setting?.closes_at&&<p>Closes {ist(setting.closes_at)} IST</p>}
          <p>{info.content.filter(c=>c.enabled&&c.published).length} subjects enabled with published revision materials</p>
          <p>{info.papers.filter(p=>p.active_version&&!p.archived).length} published papers · {info.papers.filter(p=>!p.active_version&&!p.archived).length} drafts</p>
          <ul>{visibleSubjects.map(s=>{const config=info.content.find(c=>c.subject_id===s.id);const content=config?.published;return <li key={s.id}>{s.name} · {config?.enabled?'subject enabled':'subject disabled'} · {content?'content published':'draft only'} · {content?.pack?'revision PDF published':'no revision PDF'} · {content?.audio?'audio published':'no audio'}</li>;})}</ul>
        </section>
        <AdminActivitySection
          title="Rescue Kit Opens & Usage"
          subtitle="Student Rescue Kit opens, mock paper starts, submissions, and PDF downloads."
          features={['rescue_kit']}
          compact
        />
      </div>}
      {tab==='Scheduling'&&<Schedule initial={info.settings} save={save}/>}
      {(tab==='Subject Content'||tab==='Mock Papers')&&fieldLabel('Subject',<select className={field} value={subject} onChange={e=>setSubject(e.target.value)}>
        {!visibleSubjects.length&&<option value="">No subjects in this semester yet</option>}
        {visibleSubjects.map(s=><option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}</select>)}
      {tab==='Subject Content'&&subject&&<SubjectEditor key={subject} subject={subject} initial={info.content.find(c=>c.subject_id===subject)} info={info} save={save} refresh={()=>void refresh()}/>}
      {tab==='Mock Papers'&&subject&&<PaperEditor key={subject} subject={subject} info={info} save={save} refresh={()=>void refresh()}/>}
      {tab==='Attempts & Evaluations'&&<section className={card+' space-y-3'}>
        <h2 className="font-bold">Recent attempts</h2>
        {!info.attempts.length&&<p>No attempts yet.</p>}
        {info.attempts.map(a=><div className="border-b border-[var(--line-strong)] py-2 text-sm" key={a.id}>
          {info.papers.find(p=>p.id===a.paper_id)?.draft.title??'Archived paper'} · Attempt {a.attempt_no} · {a.state} · {ist(a.updated_at)} IST
          {' · '}{a.has_feedback!=null?'Feedback ready':a.evaluation_failed?'Evaluation failed':a.evaluation_until&&Date.parse(a.evaluation_until)>now?'Evaluating':'Awaiting evaluation'}
        </div>)}
      </section>}
    </>}
  </div>;
}
