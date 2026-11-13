'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {Clock,Swords,Trophy} from 'lucide-react';
import {useStudent} from '@/components/auth/StudentProvider';
import {useLearningCatalog} from '@/components/learning/use-learning';
import {asText,button,card,field,hubFetch,Label,primary} from '@/components/hub/ui';
import {usePrivateSignal} from '@/components/updates/realtime';
import type {BattleListing,BattleState,BattleSummary} from '@/lib/battle-types';

const api='/api/student/battles';
const names:Record<string,string>={waiting:'Waiting',full:'Full',active:'In progress',completed:'Completed',forfeited:'Forfeited',expired:'Expired'};
const tokenKey=(student:string,room:string)=>'lockdin-battle-invite:'+student+':'+room;
const saveInvite=(student:string,room:string,token:string)=>{try{sessionStorage.setItem(tokenKey(student,room),token);}catch{}};

function useLobby(){
  const [data,setData]=useState<BattleListing|null>(null);
  const [error,setError]=useState('');
  const revision=useRef(0);
  const reload=useCallback(async()=>{
    if(document.hidden)return;
    const version=++revision.current;
    try{
      const response=await hubFetch<BattleListing>(api);
      if(version===revision.current){setData(response);setError('');}
    }catch(problem){
      if(version===revision.current){setData(null);setError(problem instanceof Error?problem.message:'Battle lobby unavailable.');}
    }
  },[]);
  usePrivateSignal(data?.paid?'battle:lobby':null,reload);
  useEffect(()=>{
    const update=()=>void reload();
    const initial=window.setTimeout(update,0),timer=window.setInterval(update,12000);
    window.addEventListener('focus',update);
    return()=>{window.clearTimeout(initial);window.clearInterval(timer);window.removeEventListener('focus',update);};
  },[reload]);
  return {data,error,reload};
}
function AccessCard(){
  return <section className={card+' grid gap-2'}><h2 className="font-semibold">Battle Arena is for active subscribers</h2>
    <p className="text-sm text-[#BFC0CC]">Play syllabus-based 1v1 matches with reviewed questions and synced timers.</p>
    <Link className={primary+' justify-self-start'} href="/subscription-required">View subscription access</Link></section>;
}
function ErrorLine({text}:{text:string}){return text?<p role="alert" className="text-sm text-[#FF9B88]">{text}</p>:null;}
function RoomInfo({item}:{item:BattleSummary}){
  return <div className="grid min-w-0 gap-1"><h3 className="break-words font-semibold">{item.subject}</h3>
    <p className="text-xs capitalize text-[#BFC0CC]">{item.difficulty} · {item.question_count} questions · {item.timer}s each</p>
    {item.creator&&<p className="break-words text-xs text-[#BFC0CC]">Hosted by {item.creator}</p>}
  </div>;
}

export function BattleLobby(){
  const {data,error,reload}=useLobby();
  const [problem,setProblem]=useState('');
  const [joining,setJoining]=useState<string|null>(null);
  const router=useRouter();
  const join=async(id:string)=>{
    if(joining)return;
    setJoining(id);setProblem('');
    try{await hubFetch<BattleState>(api,{action:'join',room:id});router.push('/arena/'+id);}
    catch(error){setProblem(error instanceof Error?error.message:'Could not join.');void reload();}
    finally{setJoining(null);}
  };
  return <div className="grid gap-4">
    <header className={card+' flex flex-wrap items-center justify-between gap-3'}>
      <div><h1 className="flex items-center gap-2 text-2xl font-bold"><Swords className="text-[#B6F36A]"/> Battle Arena</h1>
        <p className="mt-1 text-sm text-[#BFC0CC]">Reviewed questions. Two players. One shared clock.</p></div>
      {data?.paid&&<div className="flex flex-wrap gap-2"><Link className={primary} href="/arena/create">Create battle</Link>
        <Link className={button} href="/arena/join">Join by invitation</Link></div>}
    </header>
    <ErrorLine text={problem||error}/>
    {!data&&!error&&<p role="status">Loading battles…</p>}
    {data&&!data.paid&&<AccessCard/>}
    {data?.paid&&<section className="grid gap-2"><h2 className="font-semibold">Live Battle Lobby</h2>
      {!data.lobby.length&&<p className={card}>No public rooms yet. Create a room and challenge the community.</p>}
      {data.lobby.map(item=><article key={item.id} className={card+' flex flex-wrap items-center justify-between gap-2'}>
        <RoomInfo item={item}/><div className="flex items-center gap-2"><span className="text-xs text-[#C6AFFF]">{names[item.status]??item.status}</span>
          {item.status==='waiting'&&<button type="button" className={primary} disabled={joining!==null} onClick={()=>void join(item.id)}>{joining===item.id?'Joining…':'Join battle'}</button>}</div>
      </article>)}</section>}
    {data&&<section className="grid gap-2"><h2 className="font-semibold">Your battles</h2>
      {!data.history.length&&<p className={card}>No battle history yet.</p>}
      {data.history.map(item=><article key={item.id} className={card+' flex flex-wrap items-center justify-between gap-2'}>
        <RoomInfo item={item}/><span className="text-xs text-[#BFC0CC]">{names[item.status]??item.status}{item.score!=null?' · '+item.score+' pts':''}</span>
        {(['completed','forfeited'].includes(item.status)||data.paid)&&<Link className={button} href={'/arena/'+item.id+
          (['completed','forfeited'].includes(item.status)?'/results':'')}>{['completed','forfeited'].includes(item.status)?'View results':'Open battle'}</Link>}
      </article>)}</section>}
  </div>;
}

export function CreateBattle(){
  const {data,error}=useLobby();
  const {data:course,error:courseError}=useLearningCatalog();
  const {profile}=useStudent();
  const router=useRouter();
  const [subject,setSubject]=useState('');
  const [chapter,setChapter]=useState('');
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState('');
  const request=useRef<{signature:string;id:string}|null>(null);
  const pendingKey='lockdin-pending-battle:'+profile.id;
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();if(busy)return;
    const form=new FormData(event.currentTarget);
    const settings={subject,chapter,difficulty:asText(form,'difficulty'),count:Number(form.get('count')),
      timer:Number(form.get('timer')),visibility:asText(form,'visibility')};
    const signature=JSON.stringify(settings);
    if(request.current?.signature!==signature){
      let previous: {signature:string;id:string}|null = null;
      try { previous=JSON.parse(sessionStorage.getItem(pendingKey)??'null'); } catch {}
      request.current=previous?.signature===signature&&typeof previous.id==='string'
        ? previous : {signature,id:crypto.randomUUID()};
      try { sessionStorage.setItem(pendingKey,JSON.stringify(request.current)); } catch {}
    }
    setBusy(true);setProblem('');
    try{
      const result=await hubFetch<{id:string;invite:string|null}>(api,{action:'create',requestId:request.current.id,...settings});
      if(result.invite)saveInvite(profile.id,result.id,result.invite);
      try { sessionStorage.removeItem(pendingKey); } catch {}
      router.push('/arena/'+result.id);
    }catch(problem){setProblem(problem instanceof Error?problem.message:'Could not create the battle.');}
    finally{setBusy(false);}
  };
  return <section className="mx-auto grid max-w-2xl gap-3">
    <Link className={button+' justify-self-start'} href="/arena">Back to Battle Arena</Link>
    <h1 className="text-2xl font-bold">Create battle</h1>
    <ErrorLine text={problem||error||courseError}/>
    {!data&&!error&&<p role="status">Checking subscription…</p>}
    {data&&!data.paid&&<AccessCard/>}
    {data?.paid&&<form className={card+' grid gap-3'} onSubmit={event=>void submit(event)}>
      <div className="grid gap-2 sm:grid-cols-2">
        <Label text="Subject"><select className={field} value={subject} required onChange={event=>{setSubject(event.target.value);setChapter('');}}>
          <option value="">Choose a subject</option>{course?.subjects.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Label>
        <Label text="Chapter"><select className={field} value={chapter} onChange={event=>setChapter(event.target.value)}>
          <option value="">Any published chapter</option>{course?.chapters.filter(item=>item.subject_id===subject).map(item=>
            <option key={item.id} value={item.id}>{item.display_label?.trim()||item.unit_number} · {item.name}</option>)}</select></Label>
        <Label text="Difficulty"><select className={field} name="difficulty" defaultValue="medium">
          <option value="easy">Easy · Fundamentals</option><option value="medium">Medium · Application</option><option value="hard">Hard · Multi-step reasoning</option></select></Label>
        <Label text="Question count"><select className={field} name="count" defaultValue="5"><option>5</option><option>10</option><option>15</option></select></Label>
        <Label text="Seconds per question"><select className={field} name="timer" defaultValue="30"><option>30</option><option>45</option><option>60</option></select></Label>
        <Label text="Room visibility"><select className={field} name="visibility" defaultValue="public">
          <option value="public">Public lobby</option><option value="private">Invitation only</option></select></Label>
      </div>
      <button className={primary+' justify-self-start'} disabled={busy||!subject}>
        <span role="status">{busy?'Preparing your questions…':'Create room'}</span>
      </button>
    </form>}
  </section>;
}

export function JoinBattle(){
  const {data,error}=useLobby();
  const [invite,setInvite]=useState('');
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState('');
  const router=useRouter();
  useEffect(()=>{
    const raw=window.location.hash.slice(1);
    if(/^[A-Za-z0-9_-]{43}$/.test(raw)){
      const timer=window.setTimeout(()=>setInvite(raw),0);
      window.history.replaceState(null,'',window.location.pathname);
      return()=>window.clearTimeout(timer);
    }
  },[]);
  return <section className="mx-auto grid max-w-xl gap-3">
    <Link className={button+' justify-self-start'} href="/arena">Back to Battle Arena</Link>
    <h1 className="text-2xl font-bold">Join a private battle</h1><ErrorLine text={problem||error}/>
    {!data&&!error&&<p role="status">Checking subscription…</p>}
    {data&&!data.paid&&<AccessCard/>}
    {data?.paid&&<form className={card+' grid gap-3'} onSubmit={async event=>{
      event.preventDefault();if(busy)return;setBusy(true);setProblem('');
      try{const result=await hubFetch<BattleState>(api,{action:'join',invite});router.push('/arena/'+result.id);}
      catch(error){setProblem(error instanceof Error?error.message:'Could not join.');}
      finally{setBusy(false);}
    }}><Label text="Invitation code"><input autoComplete="off" className={field} required maxLength={64} value={invite}
      onChange={event=>setInvite(event.target.value)} placeholder="Paste the host’s code"/></Label>
      <button className={primary+' justify-self-start'} disabled={busy||!invite.trim()}>{busy?'Joining…':'Join battle'}</button></form>}
  </section>;
}

function useRoom(id:string){
  const [state,setState]=useState<BattleState|null>(null);
  const [offset,setOffset]=useState(0);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const actionInFlight=useRef(false);
  const version=useRef(0);
  const update=useCallback((next:BattleState,started:number)=>{
    setOffset(Date.parse(next.serverNow)-(started+Date.now())/2);setState(next);setError('');
  },[]);
  const refresh=useCallback(async()=>{
    if(document.hidden||actionInFlight.current)return;
    const request=++version.current;
    const start=Date.now();
    try{
      const next=await hubFetch<BattleState>(api+'?'+new URLSearchParams({room:id}));
      if(request===version.current)update(next,start);
    }catch(problem){
      if(request===version.current){
        setError(problem instanceof Error?problem.message:'This battle is unavailable.');
        if(problem instanceof Error&&'status' in problem&&[401,403,404].includes(Number(problem.status)))setState(null);
      }
    }
  },[id,update]);
  const watching=state?.status==='waiting'||state?.status==='active';
  usePrivateSignal(watching?'battle:'+id:null,refresh);
  useEffect(()=>{
    const run=()=>void refresh();
    const initial=window.setTimeout(run,0);
    const interval=window.setInterval(run,watching?2500:12000);
    window.addEventListener('focus',run);window.addEventListener('online',run);document.addEventListener('visibilitychange',run);
    return()=>{window.clearTimeout(initial);window.clearInterval(interval);window.removeEventListener('focus',run);
      window.removeEventListener('online',run);document.removeEventListener('visibilitychange',run);};
  },[refresh,watching]);
  const action=async(input:Record<string,unknown>)=>{
    if(actionInFlight.current)return null;
    actionInFlight.current=true;version.current++;setBusy(true);setError('');
    const started=Date.now();
    try{const next=await hubFetch<BattleState>(api,{room:id,...input});update(next,started);return next;}
    catch(problem){setError(problem instanceof Error?problem.message:'Battle action failed.');return null;}
    finally{actionInFlight.current=false;setBusy(false);}
  };
  return {state,error,busy,offset,refresh,action};
}

export function BattleRoom({id,showResults=false}:{id:string;showResults?:boolean}){
  const {profile}=useStudent();
  const {state,error,busy,offset,refresh,action}=useRoom(id);
  const [clock,setClock]=useState(0);
  const [invite,setInvite]=useState('');
  const [copy,setCopy]=useState('');
  const [report,setReport]=useState<number|null>(null);
  useEffect(()=>{
    const tick=()=>setClock(Date.now());
    const start=window.setTimeout(tick,0),timer=window.setInterval(tick,250);
    return()=>{window.clearTimeout(start);window.clearInterval(timer);};
  },[]);
  useEffect(()=>{
    const timer=window.setTimeout(()=>{try{setInvite(sessionStorage.getItem(tokenKey(profile.id,id))??'');}catch{}},0);
    return()=>window.clearTimeout(timer);
  },[profile.id,id]);
  const now=clock+offset;
  const beforeStart=state?.status==='active'&&state.starts_at&&state.round===null;
  const deadline=state?.deadline?Date.parse(state.deadline):null;
  const reveal=state?.revealsUntil?Date.parse(state.revealsUntil):null;
  const answering=state?.status==='active'&&state.round!==null&&deadline!==null&&clock>0&&now<deadline;
  useEffect(()=>{
    window.dispatchEvent(new CustomEvent('battle-question',{detail:answering}));
    return()=>{window.dispatchEvent(new CustomEvent('battle-question',{detail:false}));};
  },[answering]);
  const nextBoundary=beforeStart&&state.starts_at?Date.parse(state.starts_at):
    state?.status==='active'?(state.question?.correct===undefined?deadline:reveal):null;
  useEffect(()=>{
    if(nextBoundary===null)return;
    const timer=window.setTimeout(()=>void refresh(),Math.max(150,nextBoundary-(Date.now()+offset)+150));
    return()=>window.clearTimeout(timer);
  },[nextBoundary,offset,refresh]);
  const terminated=state&&['completed','forfeited'].includes(state.status);
  const score=state?(state.mine?state.host_score:state.guest_score):0;
  const opponentScore=state?(state.mine?state.guest_score:state.host_score):0;
  const inviteLink=()=>{
    if(!invite)return '';
    return new URL('/arena/join#'+invite,window.location.origin).href;
  };
  return <section className="mx-auto grid max-w-3xl gap-3">
    <Link className={button+' justify-self-start'} href="/arena">Back to Battle Arena</Link>
    <ErrorLine text={error}/>
    {!state&&!error&&<p role="status">Loading battle…</p>}
    {state&&<>
      <header className={card+' flex flex-wrap items-start justify-between gap-3'}>
        <div><h1 className="break-words text-2xl font-bold">{terminated&&showResults?'Battle results':state.subject}</h1>
          <p className="text-sm capitalize text-[#BFC0CC]">{state.difficulty} · {state.question_count} questions · {state.timer}s</p></div>
        <span className="rounded-md bg-[#322A41] px-2 py-1 text-xs text-[#C6AFFF]">{names[state.status]??state.status}</span>
      </header>
      {state.status==='waiting'&&<section className={card+' grid gap-3'}>
        <h2 className="font-semibold">Waiting room</h2>
        <p className="text-sm">{state.guest?'Opponent: '+(state.opponent??'Student'):'Waiting for an opponent.'}</p>
        {state.mine&&state.visibility==='private'&&!state.guest&&<div className="grid gap-2">
          {invite&&<><Label text="Invitation code"><input readOnly className={field} value={invite}/></Label>
            <button type="button" className={button+' justify-self-start'} onClick={()=>void navigator.clipboard.writeText(inviteLink())
              .then(()=>setCopy('Invitation link copied.')).catch(()=>setCopy('Copy the code to share the invitation.'))}>Copy invitation link</button></>}
          <button type="button" className={button+' justify-self-start'} disabled={busy} onClick={async()=>{
            const result=await action({action:'invite'});
            if(result?.invite){setInvite(result.invite);saveInvite(profile.id,id,result.invite);setCopy('');}
          }}>{invite?'Renew invitation':'Create invitation'}</button>
          {copy&&<p className="text-xs" role="status">{copy}</p>}
        </div>}
        {state.guest&&<p className="text-xs text-[#BFC0CC]">Host {state.host_ready?'ready':'waiting'} · Guest {state.guest_ready?'ready':'waiting'}</p>}
        <div className="flex flex-wrap gap-2"><button className={primary} disabled={busy||!state.guest||(state.mine?state.host_ready:state.guest_ready)}
          onClick={()=>void action({action:'ready'})}>{(state.mine?state.host_ready:state.guest_ready)?'Ready':'I’m ready'}</button>
          <button className={button} disabled={busy} onClick={()=>{if(window.confirm('Close this waiting room?'))void action({action:'forfeit'});}}>Leave room</button></div>
      </section>}
      {state.status==='expired'&&<p className={card}>This room expired or was closed.</p>}
      {(state.status==='active'||terminated)&&<section className={card+' flex flex-wrap items-center justify-between gap-2'} aria-label="Battle scores">
        <span>You <strong className="text-[#B6F36A]">{score}</strong></span><span>{state.opponent??'Opponent'} <strong>{opponentScore}</strong></span>
      </section>}
      {beforeStart&&<p className={card+' text-center font-semibold'} role="status">Battle starts in {clock&&state.starts_at?Math.max(0,Math.ceil((Date.parse(state.starts_at)-now)/1000)):3}s</p>}
      {state.status==='active'&&state.question&&state.round!==null&&<section className={card+' grid gap-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm">Question {state.round+1} / {state.question_count}</span>
          <span className="flex items-center gap-1 text-sm text-[#B6F36A]"><Clock size={15}/>{deadline&&clock?Math.max(0,Math.ceil((deadline-now)/1000)):state.timer}s</span></div>
        <h2 className="whitespace-pre-wrap break-words font-semibold">{state.question.question}</h2>
        {state.question.options.map((option,index)=><button type="button" key={index} className={button+' break-words text-left '+(state.question?.correct===index?
          'border-[#B6F36A] text-[#B6F36A]':state.choice===index?'border-[#A78BFA] text-[#C6AFFF]':'')}
          disabled={busy||!answering||state.choice!==null} aria-pressed={state.choice===index}
          onClick={()=>void action({action:'answer',round:state.round,choice:index})}>{String.fromCharCode(65+index)}. {option}</button>)}
        {state.question.explanation?<p className="whitespace-pre-wrap break-words text-sm text-[#BFC0CC]">{state.question.explanation}</p>:
          state.choice!==null?<p role="status" className="text-sm">Answer locked. Waiting for the round to close.</p>:null}
      </section>}
      {state.status==='active'&&<button className={button+' justify-self-start'} disabled={busy}
        onClick={()=>{if(window.confirm('Forfeit this battle?'))void action({action:'forfeit'});}}>Forfeit battle</button>}
      {terminated&&<section className={card+' grid gap-3'}>
        <h2 className="flex items-center gap-2 font-semibold"><Trophy size={18} className="text-[#B6F36A]"/>
          {state.winner===profile.id?'You won':state.winner?'Opponent won':state.status==='forfeited'?'Match ended':'Draw'}</h2>
        {!showResults?<Link className={primary+' justify-self-start'} href={'/arena/'+id+'/results'}>Review results</Link>:
          <>{!state.results?.length&&<p className="text-sm text-[#BFC0CC]">No rounds were revealed.</p>}
          {state.results?.map(item=><article className="grid gap-2 rounded-lg border border-[#333643] p-3" key={item.round}>
            <h3 className="break-words font-semibold">{item.round+1}. {item.question}</h3>
            <p className="text-sm text-[#B6F36A]">Correct answer · {item.options[item.correct]}</p>
            <p className="text-xs text-[#BFC0CC]">Your answer · {item.choice===null?'Missed':item.options[item.choice]}</p>
            <p className="whitespace-pre-wrap break-words text-sm">{item.explanation}</p>
            {item.source&&<p className="break-words text-xs text-[#C6AFFF]">{item.source.title}{item.source.page?' · page '+item.source.page:''}</p>}
            {report===item.round?<form className="grid gap-2" onSubmit={async event=>{
              event.preventDefault();
              const reason=asText(new FormData(event.currentTarget),'reason');
              if(await action({action:'report',round:item.round,reason}))setReport(null);
            }}><Label text="What is wrong with this question?"><textarea name="reason" className={field} required maxLength={500}/></Label>
              <div className="flex gap-2"><button className={primary} disabled={busy}>Send report</button>
                <button type="button" className={button} onClick={()=>setReport(null)}>Cancel</button></div></form>:
              <button className={button+' justify-self-start'} disabled={item.reported} onClick={()=>setReport(item.round)}>{item.reported?'Reported':'Report question'}</button>}
          </article>)}</>}
      </section>}
    </>}
  </section>;
}
