'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {Clock,Loader2,Lock,Swords,Trophy,Users} from 'lucide-react';
import {KahootChoices} from '@/components/arena/KahootChoices';
import {StudentAvatar} from '@/components/ui/StudentAvatar';
import {useStudent} from '@/components/auth/StudentProvider';
import {useLearningCatalog} from '@/components/learning/use-learning';
import {asText,button,card,field,hubFetch,Label,primary} from '@/components/hub/ui';
import {usePrivateSignal} from '@/components/updates/realtime';
import type {BattleListing,BattleState,BattleSummary} from '@/lib/battle-types';
import type {GroupBattleSummary} from '@/lib/learning/group-battles';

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
  const realtimeStatus=usePrivateSignal(data?.paid?'battle:lobby':null,reload);
  useEffect(()=>{
    const update=()=>void reload();
    const initial=window.setTimeout(update,0),timer=window.setInterval(update,12000);
    window.addEventListener('focus',update);
    return()=>{window.clearTimeout(initial);window.clearInterval(timer);window.removeEventListener('focus',update);};
  },[reload]);
  return {data,error,reload,realtimeStatus};
}
function AccessCard(){
  return <section className={card+' grid gap-2'}><h2 className="font-semibold">Battle Arena is for active subscribers</h2>
    <p className="text-sm text-[var(--text-2)]">Play syllabus-based 1v1 matches with fresh questions and a shared clock.</p>
    <Link className={primary+' justify-self-start'} href="/subscription-required">View subscription access</Link></section>;
}
function ErrorLine({text}:{text:string}){return text?<p role="alert" className="text-sm text-[var(--danger)]">{text}</p>:null;}
function RoomInfo({item}:{item:BattleSummary}){
  return <div className="grid min-w-0 gap-1"><h3 className="break-words font-semibold">{item.subject}</h3>
    <p className="text-xs capitalize text-[var(--text-2)]">{item.difficulty} · {item.question_count} questions · {item.timer}s each</p>
    {item.creator&&<p className="break-words text-xs text-[var(--text-2)]">Hosted by {item.creator}</p>}
  </div>;
}

export function BattleLobby(){
  const {data,error,reload,realtimeStatus}=useLobby();
  const [problem,setProblem]=useState('');
  const [joining,setJoining]=useState<string|null>(null);
  const [groupRooms,setGroupRooms]=useState<GroupBattleSummary[]>([]);
  const [groupCode,setGroupCode]=useState('');
  const [joiningGroup,setJoiningGroup]=useState(false);
  const router=useRouter();
  useEffect(()=>{
    let active=true;
    void hubFetch<{rooms:GroupBattleSummary[]}>('/api/student/group-battles')
      .then(res=>{if(active&&Array.isArray(res.rooms))setGroupRooms(res.rooms);})
      .catch(()=>{});
    return()=>{active=false;};
  },[]);
  const joinGroupByCode=async(event:FormEvent)=>{
    event.preventDefault();
    if(joiningGroup||groupCode.trim().length<6)return;
    setJoiningGroup(true);setProblem('');
    try{
      const res=await hubFetch<{id:string}>('/api/student/group-battles',{action:'join',code:groupCode.trim().toUpperCase()});
      router.push('/arena/group/'+res.id);
    }catch(err){setProblem(err instanceof Error?err.message:'Could not join group room.');}
    finally{setJoiningGroup(false);}
  };
  const join=async(id:string)=>{
    if(joining)return;
    setJoining(id);setProblem('');
    try{await hubFetch<BattleState>(api,{action:'join',room:id});router.push('/arena/'+id);}
    catch(error){setProblem(error instanceof Error?error.message:'Could not join.');void reload();}
    finally{setJoining(null);}
  };
  return <div className="grid gap-4">
    <header className={card+' flex flex-wrap items-center justify-between gap-3'}>
      <div><h1 className="flex items-center gap-2 text-2xl font-bold"><Swords className="text-[var(--accent)]"/> Battle Arena</h1>
        <p className="mt-1 text-sm text-[var(--text-2)]">Challenge a classmate 1v1 or host a live Group Quiz Room (2–30 players).</p></div>
      {data?.paid&&<div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:items-center">
        <Link className={`${primary} w-full sm:w-auto`} href="/arena/create">Create 1v1 battle</Link>
        <Link className={`${button} w-full sm:w-auto`} href="/arena/group">Host Group Quiz</Link>
        <Link className={`${button} w-full sm:w-auto`} href="/arena/join">Join 1v1 invite</Link></div>}
    </header>

    {/* Group Quiz Rooms (open join for all approved students via 6-char code) */}
    <section className={card+' grid gap-4'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-[var(--text)]">
            <Users className="h-4 w-4 text-[var(--accent)]"/> Group Quiz Rooms (Kahoot-style)
          </h2>
          <p className="text-xs text-[var(--text-2)]">Join with a 6-character code from any friend — top 3 win 200 / 100 / 50 Global XP.</p>
        </div>
        {data?.paid&&<Link className={button} href="/arena/group">Open Group Hub</Link>}
      </div>
      <form onSubmit={event=>void joinGroupByCode(event)} className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          maxLength={6}
          required
          autoCapitalize="characters"
          placeholder="Enter 6-char group code"
          aria-label="Group room code"
          className={field+' max-w-xs font-mono tracking-widest uppercase'}
          value={groupCode}
          onChange={e=>setGroupCode(e.target.value.toUpperCase())}
        />
        <button type="submit" disabled={joiningGroup||groupCode.trim().length<6} className={primary}>
          {joiningGroup?'Joining…':'Join Group Room'}
        </button>
      </form>
      {groupRooms.length>0&&(
        <div className="grid gap-2 sm:grid-cols-2">
          {groupRooms.slice(0,4).map(r=>(
            <Link key={r.id} href={`/arena/group/${r.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/60 p-3 hover:border-[var(--accent)]">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[var(--text)]">{r.subjectName}</div>
                <div className="text-xs text-[var(--text-2)]">Code {r.roomCode} · {r.participantCount} players · {r.status}</div>
              </div>
              <span className="font-mono text-xs font-bold text-[var(--accent-text)]">
                {r.status==='completed'?(r.xpAwarded>0?`+${r.xpAwarded} XP`:'Results'):'Open →'}
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>

    <ErrorLine text={problem||error}/>
    {data?.paid&&<p role="status" className="text-xs text-[var(--text-2)]">{realtimeStatus==='connected'?'Live lobby connected':realtimeStatus==='reconnecting'?'Live lobby reconnecting; periodic server refresh is active':realtimeStatus==='unavailable'?'Live lobby unavailable; periodic server refresh is active':'Connecting to live lobby…'}</p>}
    {!data&&!error&&<p role="status">Loading battles…</p>}
    {data&&!data.paid&&<AccessCard/>}
    {data?.paid&&<section className="grid gap-2"><h2 className="font-semibold">Live Battle Lobby</h2>
      {!data.lobby.length&&<p className={card}>No public rooms yet. Create a room and challenge the community.</p>}
      {data.lobby.map(item=><article key={item.id} className={card+' flex flex-wrap items-center justify-between gap-2'}>
        <RoomInfo item={item}/><div className="flex items-center gap-2"><span className="text-xs text-[var(--accent-text)]">{names[item.status]??item.status}</span>
          {item.status==='waiting'&&<button type="button" className={joining===item.id?'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--accent)] bg-[var(--surface-3)] px-4 py-2 text-sm font-semibold text-[var(--accent)] cursor-wait':primary} disabled={joining!==null} onClick={()=>void join(item.id)}>{joining===item.id&&<Loader2 className="h-4 w-4 animate-spin"/>}{joining===item.id?'Joining…':'Join battle'}</button>}</div>
      </article>)}</section>}
    {data&&<section className="grid gap-2"><h2 className="font-semibold">Your battles</h2>
      {!data.history.length&&<p className={card}>No battle history yet.</p>}
      {data.history.map(item=><article key={item.id} className={card+' flex flex-wrap items-center justify-between gap-2'}>
        <RoomInfo item={item}/><span className="text-xs text-[var(--text-2)]">{names[item.status]??item.status}{item.score!=null?' · '+item.score+' pts':''}</span>
        {(['completed','forfeited'].includes(item.status)||data.paid)&&<Link className={button} href={'/arena/'+item.id+
          (['completed','forfeited'].includes(item.status)?'/results':'')}>{['completed','forfeited'].includes(item.status)?'View results':'Open battle'}</Link>}
      </article>)}</section>}
  </div>;
}

export function CreateBattle({initialSubject='',initialChapter='',initialDifficulty='medium',initialCount='5'}:{initialSubject?:string;initialChapter?:string;initialDifficulty?:string;initialCount?:string}){
  const {data,error}=useLobby();
  const {data:course,error:courseError}=useLearningCatalog();
  const {profile}=useStudent();
  const router=useRouter();
  const [subject,setSubject]=useState(initialSubject);
  const [chapter,setChapter]=useState(initialChapter);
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
        <Label text="Difficulty"><select className={field} name="difficulty" defaultValue={initialDifficulty}>
          <option value="easy">Easy · Fundamentals</option><option value="medium">Medium · Application</option><option value="hard">Hard · Multi-step reasoning</option></select></Label>
        <Label text="Question count"><select className={field} name="count" defaultValue={initialCount}><option>5</option><option>10</option><option>15</option></select></Label>
        <Label text="Seconds per question"><select className={field} name="timer" defaultValue="30"><option>30</option><option>45</option><option>60</option></select></Label>
        <Label text="Room visibility"><select className={field} name="visibility" defaultValue="public">
          <option value="public">Public lobby</option><option value="private">Invitation only</option></select></Label>
      </div>
      <button className={busy?'justify-self-start inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--accent)] bg-[var(--surface-3)] px-4 py-2 text-sm font-semibold text-[var(--accent-text)] cursor-wait':'justify-self-start '+primary} disabled={busy||!subject}>
        {busy&&<Loader2 className="h-4 w-4 animate-spin"/>}
        <span role="status">{busy?'Creating room…':'Create room'}</span>
      </button>
    </form>}
  </section>;
}

export function JoinBattle(){
  const {data,error}=useLobby();
  const [invite,setInvite]=useState('');
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState('');
  const [pending,setPending]=useState<string|null>(null);
  const router=useRouter();
  useEffect(()=>{
    const raw=window.location.hash.slice(1);
    if(/^[A-Za-z0-9_-]{43}$/.test(raw)){
      const timer=window.setTimeout(()=>setInvite(raw),0);
      window.history.replaceState(null,'',window.location.pathname);
      return()=>window.clearTimeout(timer);
    }
  },[]);
  useEffect(()=>{
    if(!pending)return;
    const controller=new AbortController();
    let timer:number;
    const check=async()=>{
      try{
        const result=await hubFetch<{id:string;status:string}>(api,{action:'seat-status',room:pending},controller.signal);
        if(controller.signal.aborted)return;
        if(result.status==='joined'){router.push('/arena/'+result.id);return;}
        if(result.status!=='pending'){setPending(null);setProblem(result.status==='declined'?'The host declined your request.':'This room is no longer open.');return;}
      }catch(error){
        if(controller.signal.aborted)return;
        if(error instanceof Error&&'status' in error&&[401,403,404].includes(Number(error.status))){
          setPending(null);setProblem(error.message);return;
        }
      }
      timer=window.setTimeout(check,2500);
    };
    timer=window.setTimeout(check,1000);
    return()=>{controller.abort();window.clearTimeout(timer);};
  },[pending,router]);
  return <section className="mx-auto grid max-w-xl gap-3">
    <Link className={button+' justify-self-start'} href="/arena">Back to Battle Arena</Link>
    <h1 className="text-2xl font-bold">Join a private battle</h1><ErrorLine text={problem||error}/>
    {!data&&!error&&<p role="status">Checking subscription…</p>}
    {data&&!data.paid&&<AccessCard/>}
    {pending&&<div className={card+' grid gap-2'}><p role="status">Waiting for the host to approve your request.</p>
      <button type="button" className={button+' justify-self-start'} onClick={()=>setPending(null)}>Back to join form</button></div>}
    {data?.paid&&!pending&&<form className={card+' grid gap-3'} onSubmit={async event=>{
      event.preventDefault();if(busy)return;setBusy(true);setProblem('');
      try{
        const token=invite.trim();
        const result=await hubFetch<{id:string;status:string}>(api,token.length===5
          ? {action:'request-seat',code:token.toUpperCase()} : {action:'join',invite:token});
        if(result.status==='pending')setPending(result.id);
        else if(result.status==='declined'||result.status==='closed')setProblem('The room is no longer accepting your request.');
        else router.push('/arena/'+result.id);
      }
      catch(error){setProblem(error instanceof Error?error.message:'Could not join.');}
      finally{setBusy(false);}
    }}><Label text="Room code"><input autoComplete="off" autoCapitalize="characters" className={field} required maxLength={43} value={invite}
      onChange={event=>setInvite(event.target.value)} placeholder="Enter the five-character code"/></Label>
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
  const realtimeStatus=usePrivateSignal(watching?'battle:'+id:null,refresh);
  useEffect(()=>{
    const run=()=>void refresh();
    const initial=window.setTimeout(run,0);
    const interval=window.setInterval(run,watching?2500:12000);
    window.addEventListener('focus',run);window.addEventListener('online',run);document.addEventListener('visibilitychange',run);
    return()=>{window.clearTimeout(initial);window.clearInterval(interval);window.removeEventListener('focus',run);
      window.removeEventListener('online',run);document.removeEventListener('visibilitychange',run);};
  },[refresh,watching]);
  const action=useCallback(async(input:Record<string,unknown>)=>{
    if(actionInFlight.current)return null;
    actionInFlight.current=true;version.current++;setBusy(true);setError('');
    const started=Date.now();
    try{const next=await hubFetch<BattleState>(api,{room:id,...input});update(next,started);return next;}
    catch(problem){setError(problem instanceof Error?problem.message:'Battle action failed.');return null;}
    finally{actionInFlight.current=false;setBusy(false);}
  },[id,update]);
  return {state,error,busy,offset,refresh,action,realtimeStatus};
}

export function BattleRoom({id,showResults=false}:{id:string;showResults?:boolean}){
  const {profile}=useStudent();
  const {state,error,busy,offset,refresh,action,realtimeStatus}=useRoom(id);
  const [clock,setClock]=useState(0);
  const [invite,setInvite]=useState('');
  const [copy,setCopy]=useState('');
  const [report,setReport]=useState<number|null>(null);
  const [selection,setSelection]=useState<{round:number;choice:number}|null>(null);
  const [prepareFailed,setPrepareFailed]=useState(false);
  const preparationRequested=useRef(false);
  const eligibleToPrepare=Boolean(state?.arena_v2&&state.status==='waiting'&&state.host_ready&&state.guest_ready);
  const shouldPrepare=eligibleToPrepare&&!state?.preparing&&!state?.preparation_error;
  useEffect(()=>{
    if(!shouldPrepare){preparationRequested.current=false;return;}
    if(busy||preparationRequested.current)return;
    const timer=window.setTimeout(()=>{
      preparationRequested.current=true;
      void action({action:'prepare'}).then(result=>setPrepareFailed(!result));
    },0);
    return()=>window.clearTimeout(timer);
  },[action,busy,shouldPrepare]);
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
  const answering=state?.status==='active'&&state.round!==null&&deadline!==null&&clock>0&&now<deadline&&state.question?.correct===undefined;
  useEffect(()=>{
    window.dispatchEvent(new CustomEvent('battle-question',{detail:answering}));
    return()=>{window.dispatchEvent(new CustomEvent('battle-question',{detail:false}));};
  },[answering]);
  const nextBoundary=beforeStart&&state.starts_at?Date.parse(state.starts_at):
    state?.status==='active'?(state.question?.correct===undefined?deadline:reveal):null;
  useEffect(()=>{
    if(nextBoundary===null)return;
    const timer=window.setTimeout(()=>void refresh(),Math.max(50,nextBoundary-(Date.now()+offset)+50));
    return()=>window.clearTimeout(timer);
  },[nextBoundary,offset,refresh]);
  const terminated=state&&['completed','forfeited'].includes(state.status);
  useEffect(()=>{
    if(terminated)window.dispatchEvent(new Event('student-xp-changed'));
  },[terminated]);
  const score=state?(state.mine?state.host_score:state.guest_score):0;
  const opponentScore=state?(state.mine?state.guest_score:state.host_score):0;
  const picked=state?.choice??(selection?.round===state?.round?selection?.choice:null)??null;
  const seconds=deadline&&clock?Math.max(0,Math.ceil((deadline-now)/1000)):state?.timer??0;
  const hostName=state?.hostName??(state?.mine?profile.nickname||profile.full_name||'Player 1':state?.opponent||'Player 1');
  const guestName=state?.guestName??(state?.guest?(state.mine?state.opponent||'Player 2':profile.nickname||profile.full_name||'Player 2'):'Waiting for player');
  const activeInvite=state?.invite||(state?.arena_v2?'':invite);
  const inviteLink=()=>{
    return new URL('/arena/join#'+activeInvite,window.location.origin).href;
  };
  return <section className="mx-auto grid max-w-3xl gap-3">
    <Link className={button+' justify-self-start'} href="/arena">Back to Battle Arena</Link>
    <ErrorLine text={error}/>
    {state&&<p role="status" className="text-xs text-[var(--text-2)]">{realtimeStatus==='connected'?'Live match connected':realtimeStatus==='reconnecting'?'Live match reconnecting; server refresh is active':realtimeStatus==='unavailable'?'Live match unavailable; server refresh is active':'Connecting to live match…'}</p>}
    {!state&&!error&&<div className={card+' min-h-32 motion-safe:animate-pulse'} role="status">Loading battle…</div>}
    {state&&<>
      <header className={card+' flex flex-wrap items-start justify-between gap-3'}>
        <div><h1 className="break-words text-2xl font-bold">{terminated&&showResults?'Battle results':state.subject}</h1>
          <p className="text-sm capitalize text-[var(--text-2)]">{state.difficulty} · {state.question_count} questions · {state.timer}s</p></div>
        <span className="rounded-md bg-[var(--accent-soft)] px-2 py-1 text-xs font-medium text-[var(--accent-text)]">{names[state.status]??state.status}</span>
      </header>
      {state.chapter&&<p className="text-sm text-[var(--text-2)]">{state.chapter}</p>}
      {state.status==='active'&&state.round!==null&&<progress aria-label="Match progress" max={state.question_count} value={state.round+(state.question?.correct===undefined?0:1)}
        className="h-1.5 w-full overflow-hidden rounded-full accent-[var(--accent)]"/>}
      {state.status!=='expired'&&<section className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4" aria-label="Battle scoreboard">
        <PlayerCard name={hostName} seed={state.host} avatar={state.hostAvatar} you={state.mine} points={state.host_score} info={playerInfo(state,true)}/>
        <span aria-hidden="true" className="text-xs font-bold text-[var(--accent-text)]">VS</span>
        <PlayerCard name={guestName} seed={state.guest ?? guestName} avatar={state.guestAvatar ?? undefined} you={!state.mine} points={state.guest_score} info={playerInfo(state,false)}/>
      </section>}
      {state.status==='waiting'&&<section className={card+' grid gap-3'}>
        <h2 className="font-semibold">Waiting room</h2>
        {!state.guest&&<p className="text-sm">Waiting for an opponent.</p>}
        {state.preparing&&<div role="status" className="grid gap-2 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-sm font-medium text-[var(--accent-text)]">
          <div className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin text-[var(--accent-text)]"/><span>Preparing questions…</span></div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg)]" aria-hidden="true"><div className="h-full w-2/5 mx-auto rounded-full bg-[var(--accent)] animate-pulse"/></div>
        </div>}
        <ErrorLine text={state.preparation_error??''}/>
        {eligibleToPrepare&&state.mine&&(state.preparation_error||prepareFailed)&&!state.preparing&&<button className={primary+' justify-self-start'}
          disabled={busy} onClick={()=>{setPrepareFailed(false);void action({action:'prepare',retry:true}).then(result=>setPrepareFailed(!result));}}>Retry preparation</button>}
        {state.mine&&state.joinRequests?.map(request=><div key={request.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--line-strong)] p-3">
          <span className="mr-auto break-words text-sm">{request.name} wants to join</span>
          <button className={primary} disabled={busy} onClick={()=>void action({action:'approve',student:request.id})}>Approve</button>
          <button className={button} disabled={busy} onClick={()=>void action({action:'decline',student:request.id})}>Decline</button>
        </div>)}
        {state.mine&&state.visibility==='private'&&!state.guest&&<div className="grid gap-2">
          {state.roomCode&&<div className="rounded-lg border border-[var(--line-strong)] p-3">
            <p className="text-xs text-[var(--text-2)]">Room code</p>
            <div className="mt-1 flex flex-wrap items-center gap-3"><strong className="font-mono text-xl tracking-widest text-[var(--accent-text)]">{state.roomCode}</strong>
              <button type="button" className={button} onClick={()=>void navigator.clipboard.writeText(state.roomCode!)
                .then(()=>setCopy('Room code copied.')).catch(()=>setCopy('Select and copy the room code.'))}>Copy code</button></div>
          </div>}
          {activeInvite&&<>
            <button type="button" className={button+' justify-self-start'} onClick={()=>void navigator.clipboard.writeText(inviteLink())
              .then(()=>setCopy('Invitation link copied.')).catch(()=>setCopy('Could not copy the invitation link.'))}>Copy invitation link</button></>}
          <button type="button" className={button+' justify-self-start'} disabled={busy} onClick={async()=>{
            const result=await action({action:'invite'});
            if(result?.invite){setInvite(result.invite);saveInvite(profile.id,id,result.invite);setCopy('');}
          }}>{activeInvite?'Renew invitation':'Create invitation'}</button>
          {copy&&<p className="text-xs" role="status">{copy}</p>}
        </div>}
        <div className="flex flex-wrap gap-2"><button className={primary} disabled={busy||!state.guest||(state.mine?state.host_ready:state.guest_ready)}
          onClick={()=>void action({action:'ready'})}>{(state.mine?state.host_ready:state.guest_ready)?'Ready':'I’m ready'}</button>
          <button className={button} disabled={busy} onClick={()=>{if(window.confirm('Close this waiting room?'))void action({action:'forfeit'});}}>Leave room</button></div>
      </section>}
      {state.status==='expired'&&<p className={card}>This room expired or was closed.</p>}
      {beforeStart&&<p className={card+' py-8 text-center text-3xl font-semibold text-[var(--accent-text)]'} role="status">
        {clock&&state.starts_at?Math.ceil((Date.parse(state.starts_at)-now)/1000)>0?Math.ceil((Date.parse(state.starts_at)-now)/1000):'BATTLE!':3}
      </p>}
      {state.status==='active'&&state.question&&state.round!==null&&<section className={card+' grid gap-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm">Question {state.round+1} / {state.question_count}</span>
          <span className={'flex items-center gap-1 rounded-full border px-3 py-1 text-sm tabular-nums '+(seconds<=5?'border-[var(--danger)] text-[var(--danger-text)]':'border-[var(--accent)] text-[var(--accent-text)]')} aria-label={seconds+' seconds remaining'}><Clock size={15}/>{seconds}s</span></div>
        <h2 className="whitespace-pre-wrap break-words font-semibold">{state.question.question}</h2>
        <KahootChoices
          options={state.question.options}
          selectedIndex={picked}
          correctIndex={state.question.correct}
          revealed={state.question.correct !== undefined}
          disabled={busy || !answering || state.choice !== null}
          onSelect={(index) => { if (state.round !== null) setSelection({ round: state.round, choice: index }); }}
          testIdPrefix="battle-option"
        />
        {state.question.correct!==undefined?<div role="status" className="rounded-lg border border-[var(--line-strong)] bg-[var(--surface-2)] p-3 text-sm">
          <p className="font-semibold">{state.choice===state.question.correct?'Correct · +100 pts':state.choice===null?'Time’s up · 0 pts':'Incorrect · 0 pts'}</p>
          <p className="mt-1 break-words text-[var(--text-2)]">{state.question.explanation}</p>
        </div>:state.choice!==null?<p role="status" className="flex items-center gap-2 text-sm text-[var(--accent)]"><Lock size={15}/>Answer Locked · Waiting for opponent</p>:
          <button type="button" className={primary+' justify-self-start'} disabled={busy||!answering||picked===null}
            onClick={()=>{if(picked!==null)void action({action:'answer',round:state.round,choice:picked});}}>{busy?'Locking…':'Lock Answer'}</button>}
      </section>}
      {state.status==='active'&&<button className={button+' justify-self-start'} disabled={busy}
        onClick={()=>{if(window.confirm('Forfeit this battle?'))void action({action:'forfeit'});}}>Forfeit battle</button>}
      {terminated&&<section className={card+' grid gap-3'}>
        <h2 className="flex items-center gap-2 font-semibold"><Trophy size={18} className="text-[var(--accent)]"/>
          {state.winner===profile.id?'You won':state.winner?'Opponent won':state.status==='forfeited'?'Match ended':'Draw'}</h2>
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div><dt className="text-[var(--text-2)]">Correct</dt><dd>{score/100} of {state.question_count}</dd></div>
          <div><dt className="text-[var(--text-2)]">Accuracy</dt><dd>{Math.round(score/state.question_count)}%</dd></div>
          <div><dt className="text-[var(--text-2)]">XP earned</dt><dd className="text-[var(--accent)]">+{state.xpEarned??0} XP</dd></div>
        </dl>
        {showResults&&<p className="text-sm text-[var(--text-2)]">Opponent · {opponentScore/100} correct · {Math.round(opponentScore/state.question_count)}% accuracy</p>}
        {!showResults?<Link className={primary+' justify-self-start'} href={'/arena/'+id+'/results'}>Review results</Link>:
          <>{!state.results?.length&&<p className="text-sm text-[var(--text-2)]">No rounds were revealed.</p>}
          {state.results?.map(item=><article className="grid gap-2 rounded-lg border border-[var(--line)] p-3" key={item.round}>
            <h3 className="break-words font-semibold">{item.round+1}. {item.question}</h3>
            <p className="text-sm text-[var(--accent-text)]">Correct answer · {item.options[item.correct]}</p>
            <p className="text-xs text-[var(--text-2)]">Your answer · {item.choice===null?'Missed':item.options[item.choice]}</p>
            <p className="whitespace-pre-wrap break-words text-sm">{item.explanation}</p>
            {item.source&&<p className="break-words text-xs text-[var(--accent-text)]">{item.source.title}{item.source.page?' · page '+item.source.page:''}</p>}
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

function playerInfo(state:BattleState,host:boolean){
  const own=state.mine===host;
  if(!host&&!state.guest)return 'Open seat';
  if(state.status==='waiting')return (host?state.host_ready:state.guest_ready)?'Ready':'Getting ready';
  if(state.status!=='active')return '';
  if(!own&&state.opponentConnected===false)return 'Reconnecting';
  if(!state.question)return 'Ready';
  return (own?state.choice!==null:state.opponentLocked)?'Locked In':'Thinking…';
}

function PlayerCard({name,seed,avatar,you,points,info}:{name:string;seed?:string;avatar?:BattleState['hostAvatar'];you:boolean;points:number;info:string}){
  return <article className={card+' grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 p-2 sm:gap-3 sm:p-4'}>
    <StudentAvatar
      name={name}
      seed={seed || name}
      avatarKey={avatar?.avatarKey}
      avatarUrl={avatar?.avatarUrl}
      avatarStatus={avatar?.avatarStatus}
      size="md"
    />
    <div className="min-w-0"><p className="break-words text-sm font-semibold">{name}{you&&<span className="ml-1 text-xs text-[var(--accent-text)]">You</span>}</p>
      <p className="text-xs text-[var(--text-2)]">{info}</p></div>
    <strong key={points} className="col-span-2 text-xl tabular-nums motion-safe:animate-in motion-safe:fade-in">{points} <span className="text-xs font-normal text-[var(--text-2)]">pts</span></strong>
  </article>;
}
