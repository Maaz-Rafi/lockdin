'use client';

import {useEffect,useState,type FormEvent} from 'react';
import {ArrowDown,ArrowUp,CheckSquare} from 'lucide-react';
import {asText,button,card,field,hubFetch,Label,primary} from '@/components/hub/ui';
import {kolkataDate,type Task} from '@/lib/student-updates';

const api='/api/student/tasks';
const views=['All','Today','Upcoming','Completed'] as const;
type Subject={id:string;name:string};
type Undo={label:string;payload:Record<string,unknown>};

export function Tasks({subjects}:{subjects:Subject[]}){
  const [tasks,setTasks]=useState<Task[]|null>(null);
  const [view,setView]=useState<(typeof views)[number]>('Today');
  const [query,setQuery]=useState('');
  const [options,setOptions]=useState(false);
  const [title,setTitle]=useState('');
  const [editing,setEditing]=useState<string|null>(null);
  const [undo,setUndo]=useState<Undo|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [today,setToday]=useState(()=>kolkataDate());
  useEffect(()=>{
    const controller=new AbortController();
    let lastAt=0;
    const refresh=(force=false)=>{
      const now=Date.now();
      if(!force&&now-lastAt<20000)return;
      lastAt=now;
      setToday(kolkataDate());
      void hubFetch<{tasks:Task[]}>(api,undefined,controller.signal).then(data=>setTasks(data.tasks))
        .catch(problem=>{if(!controller.signal.aborted)setError(problem.message);});
    };
    const passive=()=>refresh(false);
    const timer=window.setTimeout(()=>refresh(true),0);
    window.addEventListener('focus',passive);
    return()=>{window.clearTimeout(timer);window.removeEventListener('focus',passive);controller.abort();};
  },[]);
  const change=async(input:Record<string,unknown>,undoAction?:Undo)=>{
    if(busy)return false;
    setBusy(true);setError('');
    try{
      await hubFetch(api,input);
      const data=await hubFetch<{tasks:Task[]}>(api);
      setTasks(data.tasks);setUndo(undoAction??null);
      return true;
    }catch(problem){setError(problem instanceof Error?problem.message:'Task change failed.');return false;}
    finally{setBusy(false);}
  };
  const save=async(event:FormEvent<HTMLFormElement>,task?:Task)=>{
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    if(await change({action:task?'edit':'create',id:task?.id,title:task?asText(data,'title'):title,
      description:asText(data,'description'),subject_id:asText(data,'subject'),due_date:asText(data,'date'),priority:asText(data,'priority')||'medium'})){
      if(task)setEditing(null);
      else{setTitle('');form.reset();}
    }
  };
  const due=(tasks??[]).filter(task=>task.due_date===today);
  const done=due.filter(task=>task.completed).length;
  const needle=query.trim().toLowerCase();
  const visible=(tasks??[]).filter(task=>{
    const date=task.due_date;
    const match=view==='All'||(view==='Completed'&&task.completed)||(view==='Upcoming'&&!task.completed&&date&&date>today)||
      (view==='Today'&&(date===today||(!task.completed&&(!date||date<today))));
    return match&&(!needle||(task.title+' '+task.description).toLowerCase().includes(needle));
  });
  return <section className={card+' grid gap-3'} aria-labelledby="tasks-title">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="tasks-title" className="flex items-center gap-2 font-semibold"><CheckSquare size={18} className="text-[#B6F36A]"/> My Tasks</h2>
      <span className="text-xs text-[#BFC0CC]">{done} of {due.length} due today completed</span></div>
    {!!due.length&&<progress className="h-1 w-full accent-[#B6F36A]" value={done} max={due.length} aria-label="Today's task completion"/>}
    <form className="grid gap-2" onSubmit={event=>void save(event)}>
      <div className="flex gap-2"><input aria-label="New task title" className={field} required maxLength={160} value={title}
        onChange={event=>setTitle(event.target.value)} placeholder="+ Add a task…"/>
        <button className={primary+' shrink-0'} disabled={busy||!title.trim()}>Add task</button></div>
      <button type="button" aria-expanded={options} className={button+' justify-self-start'} onClick={()=>setOptions(!options)}>{options?'Hide options':'Task options'}</button>
      <div hidden={!options}><TaskFields subjects={subjects}/></div>
    </form>
    <div className="flex flex-wrap gap-1" aria-label="Task filters">{views.map(item=><button type="button" className={button+(view===item?' text-[#B6F36A]':'')}
      key={item} aria-pressed={view===item} onClick={()=>setView(item)}>{item}</button>)}</div>
    <input type="search" aria-label="Search tasks" className={field} value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search tasks"/>
    {error&&<p role="alert" className="text-sm text-[#FF9B88]">{error}</p>}
    {!tasks&&!error&&<p className="text-sm text-[#BFC0CC]">Loading tasks…</p>}
    {tasks&&!visible.length&&<p className="text-sm text-[#BFC0CC]">No tasks in this view.</p>}
    <ul className="max-h-[28rem] space-y-2 overflow-auto">{visible.map(task=><li key={task.id} className="rounded-lg border border-[#333643] p-2">
      {editing===task.id?<form className="grid gap-2" onSubmit={event=>void save(event,task)}>
        <Label text="Task title"><input className={field} name="title" required maxLength={160} defaultValue={task.title}/></Label>
        <TaskFields subjects={subjects} task={task}/>
        <div className="flex gap-2"><button className={primary} disabled={busy}>Save task</button><button className={button} type="button" onClick={()=>setEditing(null)}>Cancel</button></div>
      </form>:<>
        <label className="flex items-start gap-2 break-words text-sm"><input type="checkbox" checked={task.completed} className="mt-1 accent-[#B6F36A]" disabled={busy}
          onChange={()=>void change({action:'complete',id:task.id,completed:!task.completed},{label:'Completion changed.',payload:{action:'complete',id:task.id,completed:task.completed}})}/>
          <span className={'min-w-0 break-words '+(task.completed?'text-[#A9AABB] line-through':'')}>{task.title}</span></label>
        {task.description&&<p className="mt-1 whitespace-pre-wrap break-words text-xs text-[#BFC0CC]">{task.description}</p>}
        <div className="mt-1 flex flex-wrap gap-2 text-xs text-[#BFC0CC]"><span className={task.priority==='high'?'text-[#FF9B88]':task.priority==='low'?'text-[#BFC0CC]':'text-[#C6AFFF]'}>{task.priority} priority</span>
          {task.subject_id&&<span>{subjects.find(subject=>subject.id===task.subject_id)?.name}</span>}
          {task.due_date&&<time dateTime={task.due_date} className={!task.completed&&task.due_date<today?'text-[#FF9B88]':''}>{!task.completed&&task.due_date<today?'Overdue · ':''}{task.due_date}</time>}</div>
        <div className="mt-2 flex flex-wrap gap-1">
          <button type="button" className={button} disabled={busy||tasks?.[0]?.id===task.id} aria-label={'Move '+task.title+' up'} onClick={()=>void change({action:'up',id:task.id})}><ArrowUp size={14}/></button>
          <button type="button" className={button} disabled={busy||tasks?.at(-1)?.id===task.id} aria-label={'Move '+task.title+' down'} onClick={()=>void change({action:'down',id:task.id})}><ArrowDown size={14}/></button>
          <button type="button" className={button} onClick={()=>setEditing(task.id)}>Edit</button>
          <button type="button" className={button} disabled={busy} onClick={()=>void change({action:'delete',id:task.id},{label:'Task deleted.',payload:{action:'restore',id:task.id}})}>Delete</button>
        </div></>}
    </li>)}</ul>
    {undo&&<div className="flex items-center gap-2" role="status"><span className="text-xs">{undo.label}</span>
      <button type="button" className={button} disabled={busy} onClick={()=>void change(undo.payload)}>Undo</button></div>}
    {tasks?.some(task=>task.completed)&&<button type="button" className={button+' justify-self-start'} disabled={busy}
      onClick={()=>{if(window.confirm('Clear all completed tasks?'))void change({action:'clear'});}}>Clear completed</button>}
  </section>;
}

function TaskFields({subjects,task}:{subjects:Subject[];task?:Task}){
  return <div className="grid gap-2 sm:grid-cols-3">
    <Label text="Subject"><select className={field} name="subject" defaultValue={task?.subject_id??''}><option value="">No subject</option>
      {subjects.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
    <Label text="Due date"><input className={field} name="date" type="date" defaultValue={task?.due_date??''}/></Label>
    <Label text="Priority"><select className={field} name="priority" defaultValue={task?.priority??'medium'}>
      <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></Label>
    <div className="sm:col-span-3"><Label text="Description"><textarea className={field} name="description" maxLength={1500} defaultValue={task?.description??''}/></Label></div>
  </div>;
}
