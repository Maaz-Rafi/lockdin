'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {Bell,Check,Coins,Link2,Loader2,Lock,Swords,Users} from 'lucide-react';
import {KahootChoices} from '@/components/arena/KahootChoices';
import {Arena,ArenaTabs,Below,ChipPicker,CopyCode,Face,LevelPicker,LockieSays,OpponentPicker,Panel,RoundDots,RoundPicker,Scoreboard,Shout,
  Stage,Stat,SureButton,Trouble,Verdict,Versus,arena,shortName,useMe,useTopOn,type Fighter,type Level} from '@/components/arena/FightNight';
import {CodeJoin} from './CodeJoin';
import {NeedXp,PotRules,Xp,XpReceipt} from './Pot';
import {BATTLE_XP,STAKE,signed} from '@/lib/xp/pot.mjs';
import {StudentAvatar} from '@/components/ui/StudentAvatar';
import {useStudent} from '@/components/auth/StudentProvider';
import {useLearningCatalog} from '@/components/learning/use-learning';
import {asText,button,field,hubFetch,Label,primary} from '@/components/hub/ui';
import {usePrivateSignal} from '@/components/updates/realtime';
import {keep,peek} from '@/lib/client-cache';
import {arenaLine} from '@/lib/arena-poster.mjs';
import type {BattleListing,BattleState,BattleSummary} from '@/lib/battle-types';
import type {GroupBattleSummary} from '@/lib/learning/group-battles';

const api='/api/student/battles';
const names:Record<string,string>={waiting:'Waiting',full:'Full',active:'Fighting now',completed:'Done',forfeited:'Called off',expired:'Expired'};
const over=(status:string)=>['completed','forfeited'].includes(status);
const tokenKey=(student:string,room:string)=>'lockdin-battle-invite:'+student+':'+room;
const saveInvite=(student:string,room:string,token:string)=>{try{sessionStorage.setItem(tokenKey(student,room),token);}catch{}};

function useLobby(){
  const [data,setData]=useState<BattleListing|null>(()=>peek<BattleListing>(api));
  const [error,setError]=useState('');
  const revision=useRef(0);
  const askedAt=useRef(0);
  const reload=useCallback(async()=>{
    if(document.hidden)return;
    askedAt.current=Date.now();
    const version=++revision.current;
    try{
      const response=await hubFetch<BattleListing>(api);
      keep(api,response);
      if(version===revision.current){setData(response);setError('');}
    }catch(problem){
      if(version===revision.current){setData(null);setError(problem instanceof Error?problem.message:'Battle lobby unavailable.');}
    }
  },[]);
  const realtimeStatus=usePrivateSignal(data?.paid?'battle:lobby':null,
    // The list was just read when the live line opens.
    reason=>{if(reason==='changed'||Date.now()-askedAt.current>5000)void reload();});
  useEffect(()=>{
    const update=()=>void reload();
    const initial=window.setTimeout(update,0),timer=window.setInterval(update,12000);
    window.addEventListener('focus',update);
    return()=>{window.clearTimeout(initial);window.clearInterval(timer);window.removeEventListener('focus',update);};
  },[reload]);
  return {data,error,reload,realtimeStatus};
}
const Loading=({text}:{text:string})=><p role="status" className={arena.wait}><Face mood="idle"/>{text}</p>;
function AccessCard({title='1v1 battles need LOCKD+'}:{title?:string}){
  return <Panel title={title}><div className="grid gap-4"><p>Fresh questions from your own syllabus, a shared clock, and someone in your class to beat. Joining a group room with a code stays free.</p>
    <Link className={arena.cta+' '+arena.small+' justify-self-start'} href="/subscription-required">Get LOCKD+</Link></div></Panel>;
}
function Live({status}:{status:string}){
  return <span className={arena.live} data-on={status==='connected'} role="status">{status==='connected'?'Live':'Refreshing every few seconds'}</span>;
}
const rules=(item:{difficulty:string;question_count:number;timer:number})=>`${item.difficulty}, ${item.question_count} rounds, ${item.timer}s each`;

export function BattleLobby(){
  const {data,error,reload,realtimeStatus}=useLobby();
  const {xp}=useStudent();
  const short=xp!==null&&xp<STAKE;
  const me=useMe();
  const [problem,setProblem]=useState('');
  const [joining,setJoining]=useState<string|null>(null);
  const [groupRooms,setGroupRooms]=useState<GroupBattleSummary[]>([]);
  const router=useRouter();
  useEffect(()=>{
    let active=true;
    void hubFetch<{rooms:GroupBattleSummary[]}>('/api/student/group-battles')
      .then(res=>{if(active&&Array.isArray(res.rooms))setGroupRooms(res.rooms);})
      .catch(()=>{});
    return()=>{active=false;};
  },[]);
  const join=async(id:string)=>{
    if(joining)return;
    setJoining(id);setProblem('');
    try{await hubFetch<BattleState>(api,{action:'join',room:id});router.push('/arena/'+id);}
    catch(error){setProblem(error instanceof Error?error.message:'Could not join.');void reload();}
    finally{setJoining(null);}
  };
  const fights=[...(data?.lobby??[])].sort((a,b)=>Number(b.status==='waiting')-Number(a.status==='waiting'));
  return <Arena>
    <h1 className="sr-only">Battle Arena</h1>
    <Stage active="duel"><Shout me={me} lines={['Who wants','smoke?']}/></Stage>
    <Below>
      <Trouble text={problem||error}/>
      <div className={arena.lobby}>
        <div className={arena.stack}>
          {short&&data?.paid!==false&&<NeedXp xp={xp}/>}
          {data&&!data.paid?<AccessCard/>:!short&&<div className={arena.pair}>
            <Link className={arena.cta} href="/arena/create"><Swords size={34} strokeWidth={2.5} aria-hidden="true"/> Start a 1v1</Link>
            <Link className={arena.cta+' '+arena.plain} href="/arena/group"><Users size={34} strokeWidth={2.5} aria-hidden="true"/> Host group room</Link>
          </div>}
          {!data&&!error&&<Loading text="Checking who is around"/>}
          {data?.paid&&<Panel title="Open fights right now" extra={<Live status={realtimeStatus}/>}>
            {!fights.length&&<p className={arena.soft}>Nobody is in the ring. Start a 1v1 and your class can walk into it from here.</p>}
            <ul className={arena.fights}>{fights.map(item=><li key={item.id}>
              <span className={arena.pic}><StudentAvatar name={item.creator??'Student'} seed={item.creatorSeed??item.creator} avatarKey={item.creatorAvatar?.avatarKey}
                avatarUrl={item.creatorAvatar?.avatarUrl} avatarStatus={item.creatorAvatar?.avatarStatus} square/></span>
              <div className={arena.who}><b>{item.own?'You':item.creator}</b><small>{item.status==='waiting'?(item.own?'waiting for someone':'wants a fight'):names[item.status]??item.status}</small></div>
              <div className={arena.what}><b>{item.subject}</b><small>{rules(item)}</small></div>
              {item.own?<Link className={arena.quiet} href={'/arena/'+item.id+(over(item.status)?'/results':'')}>Open</Link>:
                item.status==='waiting'&&<button type="button" className={arena.cta+' '+arena.small} disabled={joining!==null||short} onClick={()=>void join(item.id)}
                  aria-label={'Accept the fight with '+(item.creator??'this student')}>
                  {joining===item.id?<Loader2 className="animate-spin" size={22} aria-label="Joining"/>:'Accept'}</button>}
            </li>)}</ul>
          </Panel>}
        </div>
        <div className={arena.stack}>
          <CodeJoin paid={data?.paid}/>
          <PotRules kind="duel"/>
          {data&&<Panel title="Your last fights">
            {!data.history.length&&<p className={arena.soft}>No fights yet. Your record is spotless, technically.</p>}
            <ul className={arena.fights}>{data.history.slice(0,8).map(item=><PastFight key={item.id} item={item} paid={data.paid}/>)}</ul>
          </Panel>}
          {groupRooms.length>0&&<Panel title="Group Quiz Rooms">
            <ul className={arena.fights}>{groupRooms.slice(0,4).map(room=><li key={room.id}>
              <div><b>{room.subjectName}</b><small>{room.status==='completed'?(room.myRank?`You came ${place(room.myRank)}`:'Finished'):`Code ${room.roomCode}`}, {room.participantCount} {room.participantCount===1?'player':'players'}{room.status==='completed'&&<>, <Xp value={room.xpAwarded}/></>}</small></div>
              <Link className={arena.quiet} href={'/arena/group/'+room.id}>{room.status==='completed'?'See it':'Open'}</Link>
            </li>)}</ul>
          </Panel>}
        </div>
      </div>
    </Below>
  </Arena>;
}
export const place=(rank:number)=>rank+(['th','st','nd','rd'][rank%100>10&&rank%100<14?0:rank%10]??'th');

function PastFight({item,paid}:{item:BattleSummary;paid:boolean}){
  const done=over(item.status),rival=item.opponent?shortName(item.opponent):'a classmate';
  const title=!done?(item.status==='waiting'?'Waiting for a rival':`Fighting ${rival}`):
    item.won===true?`Beat ${rival}`:item.won===false?`Lost to ${rival}`:item.status==='completed'?`Tied with ${rival}`:'Called off';
  return <li>
    <span className={arena.mark} data-won={item.won===true} aria-hidden="true">{!done?'?':item.won===true?'W':item.won===false?'L':item.status==='completed'?'T':'X'}</span>
    <div><b>{title}</b><small>{item.subject}{done&&item.score!=null&&item.opponentScore!=null?`, ${item.score/100} to ${item.opponentScore/100}`:''}{done&&item.xp!=null&&<>, <Xp value={item.xp}/></>}</small></div>
    {(done||paid)&&<Link className={arena.quiet} href={'/arena/'+item.id+(done?'/results':'')}>{done?'See it':'Open'}</Link>}
  </li>;
}

export function CreateBattle({initialSubject='',initialChapter='',initialDifficulty='medium',initialCount='5',initialTimer='30'}:
  {initialSubject?:string;initialChapter?:string;initialDifficulty?:Level;initialCount?:string;initialTimer?:string}){
  const {data,error}=useLobby();
  const {data:course,error:courseError}=useLearningCatalog();
  const {profile,xp}=useStudent();
  const me=useMe();
  const router=useRouter();
  const [chosen,setSubject]=useState(initialSubject);
  const [chosenChapter,setChapter]=useState(initialChapter);
  const [difficulty,setDifficulty]=useState<Level>(initialDifficulty);
  const [count,setCount]=useState(Number(initialCount));
  const [timer,setTimer]=useState(initialTimer);
  const [visibility,setVisibility]=useState<'public'|'private'>('public');
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState('');
  const request=useRef<{signature:string;id:string}|null>(null);
  const pendingKey='lockdin-pending-battle:'+profile.id;
  const picked=course?.subjects.find(item=>item.id===chosen)??course?.subjects[0];
  const subject=picked?.id??'';
  const chapters=(course?.chapters??[]).filter(item=>item.subject_id===subject);
  const chapter=chapters.some(item=>item.id===chosenChapter)?chosenChapter:'';
  const submit=async(event:FormEvent)=>{
    event.preventDefault();if(busy||!subject)return;
    const settings={subject,chapter,difficulty,count,timer:Number(timer),visibility};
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
  return <Arena>
    <h1 className="sr-only">Create battle</h1>
    <Stage active="duel"><Versus me={me} title={picked?.name??'Pick a subject'} note="You both fight over"/></Stage>
    <Below>
      <Trouble text={problem||error||courseError}/>
      {!data&&!error&&<Loading text="Setting up the ring"/>}
      {data&&!data.paid&&<div className={arena.lobby}><AccessCard/><CodeJoin paid={false}/></div>}
      {data?.paid&&xp!==null&&xp<STAKE&&<NeedXp xp={xp}/>}
      {data?.paid&&(xp===null||xp>=STAKE)&&<form className="grid gap-4" onSubmit={event=>void submit(event)}>
        <OpponentPicker title="What are you fighting over?" subjects={course?.subjects??[]} subject={subject} chapters={chapters} chapter={chapter}
          onSubject={id=>{setSubject(id);setChapter('');}} onChapter={setChapter} disabled={busy}/>
        <div className={arena.two}><LevelPicker value={difficulty} onChange={setDifficulty} disabled={busy} pays={BATTLE_XP}/><RoundPicker value={count} onChange={setCount} disabled={busy}/></div>
        <div className={arena.panel}><div className={arena.options}>
          <ChipPicker title="Time per round" value={timer} onChange={setTimer} options={['30','45','60'].map(value=>({value,label:value+' seconds'}))}/>
          <ChipPicker title="Who can walk in?" value={visibility} onChange={setVisibility}
            options={[{value:'public',label:'Anyone in the lobby'},{value:'private',label:'Only with my code'}]}/>
        </div></div>
        <PotRules kind="duel" level={difficulty}/>
        <button className={arena.cta} disabled={busy||!subject} aria-busy={busy}>
          {busy?<Loader2 className="animate-spin" size={32} aria-hidden="true"/>:<Swords size={32} strokeWidth={2.6} aria-hidden="true"/>}
          <span aria-live="polite">{busy?'Opening the ring':'Open the ring'}</span></button>
      </form>}
    </Below>
  </Arena>;
}

export function JoinBattle(){
  const {data,error}=useLobby();
  const me=useMe();
  const [invite,setInvite]=useState('');
  useEffect(()=>{
    const timer=window.setTimeout(()=>{
      const raw=window.location.hash.slice(1);
      if(!/^[A-Za-z0-9_-]{43}$/.test(raw))return;
      setInvite(raw);window.history.replaceState(null,'',window.location.pathname);
    },0);
    return()=>window.clearTimeout(timer);
  },[]);
  return <Arena>
    <h1 className="sr-only">Join a battle</h1>
    <Stage active="duel"><Shout me={me} lines={['Someone','called you out']}/></Stage>
    <Below narrow>
      <Trouble text={error}/>
      {data&&!data.paid&&<AccessCard/>}
      {(!invite||data?.paid)&&<CodeJoin paid={data?.paid} invite={invite||undefined}/>}
    </Below>
  </Arena>;
}

function useRoom(id:string){
  const [state,setState]=useState<BattleState|null>(null);
  const [offset,setOffset]=useState(0);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const actionInFlight=useRef(false);
  const version=useRef(0);
  const [rounds,setRounds]=useState<Record<number,boolean>>({});
  const entered=useRef<{round:number;score:number}|null>(null);
  const update=useCallback((next:BattleState,started:number)=>{
    const {round,question,choice}=next,mine=next.mine?next.host_score:next.guest_score,before=entered.current;
    if(round!==null&&question?.correct!==undefined)setRounds(seen=>round in seen?seen:{...seen,[round]:choice===question.correct});
    if(round!==null&&before?.round!==round){
      // The reveal lasts 1.5 seconds. If this screen slept through it, the score still tells who got the round.
      if(before&&round===before.round+1)setRounds(seen=>before.round in seen?seen:{...seen,[before.round]:mine>before.score});
      entered.current={round,score:mine};
    }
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
  // Locked in and waiting: look often enough to never miss the short reveal, even without the live signal.
  const pace=!watching?12000:state?.status==='active'&&state.choice!==null&&state.question?.correct===undefined?1200:2500;
  const realtimeStatus=usePrivateSignal(watching?'battle:'+id:null,refresh);
  useEffect(()=>{
    const run=()=>void refresh();
    const initial=window.setTimeout(run,0);
    const interval=window.setInterval(run,pace);
    window.addEventListener('focus',run);window.addEventListener('online',run);document.addEventListener('visibilitychange',run);
    return()=>{window.clearTimeout(initial);window.clearInterval(interval);window.removeEventListener('focus',run);
      window.removeEventListener('online',run);document.removeEventListener('visibilitychange',run);};
  },[refresh,pace]);
  const action=useCallback(async(input:Record<string,unknown>)=>{
    if(actionInFlight.current)return null;
    actionInFlight.current=true;version.current++;setBusy(true);setError('');
    const started=Date.now();
    try{const next=await hubFetch<BattleState>(api,{room:id,...input});update(next,started);return next;}
    catch(problem){setError(problem instanceof Error?problem.message:'Battle action failed.');return null;}
    finally{actionInFlight.current=false;setBusy(false);}
  },[id,update]);
  return {state,rounds,error,busy,offset,refresh,action,realtimeStatus};
}

export function BattleRoom({id,showResults=false}:{id:string;showResults?:boolean}){
  const {profile}=useStudent();
  const {state,rounds,error,busy,offset,refresh,action,realtimeStatus}=useRoom(id);
  const [clock,setClock]=useState(0);
  const [invite,setInvite]=useState('');
  const [copy,setCopy]=useState('');
  const {data:course}=useLearningCatalog();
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
  useTopOn(`${state?.status} ${state?.round}`);
  const seconds=deadline&&clock?Math.max(0,Math.ceil((deadline-now)/1000)):state?.timer??0;
  const picked=state?.choice??(selection?.round===state?.round?selection?.choice:null)??null;
  const activeInvite=state?.invite||(state?.arena_v2?'':invite);
  const inviteLink=()=>new URL('/arena/join#'+activeInvite,window.location.origin).href;
  if(!state)return <Arena><h1 className="sr-only">Battle</h1><Stage compact><ArenaTabs active="duel"/></Stage>
    <Below narrow><Trouble text={error}/>{error?<Link className={arena.quiet+' justify-self-start'} href="/arena">Back to the arena</Link>:<Loading text="Opening the ring"/>}</Below></Arena>;

  const hostName=state.hostName??(state.mine?profile.nickname||profile.full_name||'Player 1':state.opponent||'Player 1');
  const guestName=state.guestName??(state.mine?state.opponent||'Player 2':profile.nickname||profile.full_name||'Player 2');
  const host:Fighter={name:shortName(hostName),seed:state.host,avatar:state.hostAvatar};
  const guest:Fighter|null=state.guest?{name:shortName(guestName),seed:state.guest,avatar:state.guestAvatar}:null;
  const me=state.mine?host:guest!;
  const rival=state.mine?guest:host;
  const them=rival?.name??'They';
  const score=state.mine?state.host_score:state.guest_score;
  const rivalScore=state.mine?state.guest_score:state.host_score;
  const best=state.question_count*100;

  if(over(state.status)){
    const won=state.winner===profile.id,quit=state.status==='forfeited';
    const subject=course?.subjects.find(item=>item.name===state.subject);
    const again='/arena/create?'+new URLSearchParams({...(subject?{subject:subject.id}:{}),difficulty:state.difficulty,count:String(state.question_count),timer:String(state.timer)});
    const title=won?(quit?`${them} ran away`:`${them} got cooked`):state.winner?(quit?'You left the ring':`${them} cooked you`):quit?'Fight called off':'Nobody got cooked';
    return <Arena>
      <Verdict letter={won?'W':state.winner?'L':quit?'Off':'Tie'} title={title} me={me} rival={rival} happy={won}
        stats={<><Stat value={`${score/100} of ${state.question_count}`} label="you"/>{rival&&<Stat value={`${rivalScore/100} of ${state.question_count}`} label={them}/>}
          <Stat value={Math.round(score/state.question_count)+'%'} label="accuracy"/><Stat value={signed(state.slip?.total??state.xpEarned??0)} label={(state.slip?.total??0)<0?'XP lost':'XP earned'}/></>}>
        <Link className={arena.cta+' '+arena.mid} href={again}>Run it back</Link>
        {showResults?<Link className={arena.cta+' '+arena.mid+' '+arena.plain} href="/arena">Back to the arena</Link>:
          <Link className={arena.cta+' '+arena.mid+' '+arena.plain} href={'/arena/'+id+'/results'}>See every answer</Link>}
      </Verdict>
      <Below narrow>
        <Trouble text={error}/>
        {state.slip&&<XpReceipt slip={state.slip} note={!state.slip.stake?'This one was for fun: no pot. Either you two already fought three pots today, or one of you hit the daily loss limit.':
          won?`You took the whole pot. ${them} is ${state.slip.stake} XP lighter because of you.`:state.winner?`Your ${state.slip.stake} XP now lives with ${them}. A solo quiz or an AI Tutor topic earns it back.`:'No winner, so everyone got their XP back.'}/>}
        {!showResults?<LockieSays mood={won?'smirk':'talking'} live={false}>{won?'Screenshot this before they ask for a rematch.':
          state.winner?'Losing to a classmate is just free revision with extra pain. See every answer, then run it back.':'Unfinished business. Run it back.'}</LockieSays>:
        <Panel title="Every answer">
          {!state.results?.length&&<p className={arena.soft}>No rounds were played.</p>}
          {state.results?.map(item=><article className={arena.review} key={item.round}>
            <h3>{item.round+1}. {item.question}</h3>
            <p className={arena.good}>Right answer: {item.options[item.correct]}</p>
            {item.choice!==item.correct&&<p className={arena.bad}>{item.choice===null?'You ran out of time':'You said: '+item.options[item.choice]}</p>}
            <p>{item.explanation}</p>
            {item.source&&<p className={arena.soft}>From {item.source.title}{item.source.page?', page '+item.source.page:''}</p>}
            {report===item.round?<form className="grid gap-2" onSubmit={async event=>{
              event.preventDefault();
              const reason=asText(new FormData(event.currentTarget),'reason');
              if(await action({action:'report',round:item.round,reason}))setReport(null);
            }}><Label text="What is wrong with this question?"><textarea name="reason" className={field} required maxLength={500}/></Label>
              <div className="flex gap-2"><button className={primary} disabled={busy}>Send report</button>
                <button type="button" className={button} onClick={()=>setReport(null)}>Cancel</button></div></form>:
              <button type="button" className={arena.quiet+' justify-self-start'} disabled={item.reported} onClick={()=>setReport(item.round)}>{item.reported?'Reported':'Report question'}</button>}
          </article>)}
        </Panel>}
      </Below>
    </Arena>;
  }

  if(state.status==='active'&&state.question&&state.round!==null){
    const {question,round}=state;
    const shown=question.correct!==undefined,right=shown&&state.choice===question.correct;
    const moment=shown?(right?'right':state.choice===null?'late':'wrong'):state.choice!==null?(state.opponentLocked?'both':'locked'):state.opponentLocked?'hurry':'race';
    const info=(own:boolean)=>{const text=playerInfo(state,own===state.mine);return <>{text==='Locked in'&&<Check size={16} strokeWidth={3} aria-hidden="true"/>}{text}</>;};
    return <Arena>
      <h1 className="sr-only">{state.subject} battle</h1>
      <Stage compact>
        <Scoreboard label="Battle scoreboard" hot={!shown&&seconds<=5}
          left={{who:me,name:me.name,points:score,share:score/best,info:info(true)}}
          right={{who:rival??undefined,badge:'?',name:them,points:rivalScore,share:rivalScore/best,info:info(false)}}
          middle={<span aria-label={shown?'Round over':seconds+' seconds remaining'}>{shown?<Bell size={48} aria-hidden="true"/>:seconds}</span>}/>
      </Stage>
      <Below narrow><div className={arena.match}>
        <div className={arena.roundTop}><span className={arena.roundName}>Round {round+1} of {state.question_count}</span>
          <span className={arena.potNow}><Coins size={18} aria-hidden="true"/> {state.stake?`${state.stake*2} XP in the pot`:'Just for fun'}</span>
          <RoundDots total={state.question_count} current={round} results={Array.from({length:state.question_count},(_,index)=>rounds[index])}/></div>
        <h2 className={arena.question}>{question.question}</h2>
        <KahootChoices
          options={question.options}
          selectedIndex={picked}
          correctIndex={question.correct}
          revealed={shown}
          locked={state.choice!==null}
          disabled={busy||!answering||state.choice!==null}
          onSelect={index=>setSelection({round,choice:index})}
          testIdPrefix="battle-option"
        />
        <Trouble text={error}/>
        <div className={arena.foot}>
          <LockieSays mood={{right:'thumbsup',wrong:'concerned',late:'concerned',locked:'smirk',both:'hyped',hurry:'pointing',race:'focused'}[moment]!}>
            <p>{arenaLine(moment,round,them)}</p>
            {shown&&<><p>{question.explanation}</p><small>{right?'+100 points':'No points this round'}</small></>}
          </LockieSays>
          {!shown&&state.choice===null&&<button type="button" className={arena.cta+' '+arena.mid} disabled={busy||!answering||picked===null}
            onClick={()=>{if(picked!==null)void action({action:'answer',round,choice:picked});}}>
            {busy?<Loader2 className="animate-spin" size={26} aria-hidden="true"/>:<Lock size={26} strokeWidth={2.8} aria-hidden="true"/>} Lock it in</button>}
        </div>
        <div className={arena.top}>
          <SureButton label="Forfeit" question={state.stake?`Leave and hand ${them} the whole ${state.stake*2} XP pot?`:`Leave and hand ${them} the win?`} yes="Forfeit" disabled={busy} onYes={()=>void action({action:'forfeit'})}/>
          <Live status={realtimeStatus}/>
        </div>
      </div></Below>
    </Arena>;
  }

  const ready=state.mine?state.host_ready:state.guest_ready;
  const rivalReady=state.mine?state.guest_ready:state.host_ready;
  const countdown=beforeStart&&clock&&state.starts_at?Math.max(0,Math.ceil((Date.parse(state.starts_at)-now)/1000)):null;
  return <Arena>
    <h1 className="sr-only">{state.subject} battle</h1>
    <Stage active="duel">
      <Versus me={me} rival={rival} title={rival?.name??'Nobody yet'}
        middle={countdown===null?'VS':<span role="status" aria-label={countdown?`Starts in ${countdown}`:'Fight'}>{countdown||'Fight'}</span>}/>
    </Stage>
    <Below narrow>
      <Trouble text={error||state.preparation_error}/>
      {state.status==='expired'?<Panel title="This ring is closed"><div className="grid gap-4"><p>It expired or someone shut it.</p>
        <Link className={arena.cta+' '+arena.small+' justify-self-start'} href="/arena">Find another fight</Link></div></Panel>:<>
      <Panel title={state.subject} extra={<Live status={realtimeStatus}/>}>
        <p className={arena.soft}>{state.chapter?state.chapter+'. ':''}<span className="inline-block first-letter:uppercase">{rules(state)}</span></p>
      </Panel>
      {state.status==='active'?<LockieSays mood="hyped">{state.stake?`Your ${state.stake} XP is in. ${state.stake*2} XP on the table.`:'No pot this time, just pride.'} First question in a second.</LockieSays>:<>
        {state.mine&&state.joinRequests?.map(request=><div key={request.id} className={arena.panel+' '+arena.knock}>
          <b>{request.name} wants in</b>
          <button type="button" className={arena.cta+' '+arena.small} disabled={busy} onClick={()=>void action({action:'approve',student:request.id})}>Let them in</button>
          <button type="button" className={arena.quiet} disabled={busy} onClick={()=>void action({action:'decline',student:request.id})}>Not today</button>
        </div>)}
        {state.mine&&state.visibility==='private'&&!state.guest&&<Panel title={state.roomCode?'Send them this code':'Send them a link'}>
          <div className="grid gap-4">
            {state.roomCode&&<CopyCode code={state.roomCode}/>}
            <div className="flex flex-wrap items-center justify-center gap-3">
              {activeInvite&&<button type="button" className={arena.quiet} onClick={()=>void navigator.clipboard.writeText(inviteLink())
                .then(()=>setCopy('Link copied')).catch(()=>setCopy('Could not copy the link'))}><Link2 size={17} aria-hidden="true"/> <span aria-live="polite">{copy||'Copy invite link'}</span></button>}
              <button type="button" className={arena.quiet} disabled={busy} onClick={async()=>{
                const result=await action({action:'invite'});
                if(result?.invite){setInvite(result.invite);saveInvite(profile.id,id,result.invite);setCopy('');}
              }}>{activeInvite?'Make a new code':'Make an invite'}</button>
            </div>
          </div>
        </Panel>}
        <LockieSays mood={state.preparing?'thinking':state.preparation_error?'concerned':!rival?'idle':ready&&rivalReady?'focused':ready?'smirk':'hyped'}>
          {state.preparing?'Writing your questions. No, I will not leak them.':state.preparation_error?`The questions tripped on the way in. ${state.mine?'Hit the button and I will go again.':`${them} can try again.`}`:!rival?(state.visibility==='public'?'Your fight is up in the lobby. Someone will bite.':'Send the code. I will wait here and judge your notes.'):
            ready&&rivalReady?'Both ready. Getting the questions.':ready?`Waiting on ${them}. Probably revising in a panic.`:`${them} is here. Say when.`}
        </LockieSays>
        <div className={arena.ready}>
          {eligibleToPrepare&&state.mine&&(state.preparation_error||prepareFailed)&&!state.preparing?<button type="button" className={arena.cta}
            disabled={busy} onClick={()=>{setPrepareFailed(false);void action({action:'prepare',retry:true}).then(result=>setPrepareFailed(!result));}}>Try the questions again</button>:
          <button type="button" className={arena.cta} disabled={busy||!state.guest||ready} onClick={()=>void action({action:'ready'})}>
            {state.preparing?<Loader2 className="animate-spin" size={30} aria-hidden="true"/>:ready&&<Check size={32} strokeWidth={3} aria-hidden="true"/>}
            {state.preparing?'Getting questions':ready?'You are ready':state.guest?`Put ${STAKE} XP in`:'Waiting for a rival'}</button>}
          <SureButton label="Leave" question="Close this ring?" yes="Leave" disabled={busy} onYes={()=>void action({action:'forfeit'})}/>
        </div>
        <PotRules kind="duel" level={state.difficulty}/>
      </>}</>}
    </Below>
  </Arena>;
}

function playerInfo(state:BattleState,host:boolean){
  const own=state.mine===host;
  if(!own&&state.opponentConnected===false)return 'Reconnecting';
  if(state.question?.correct!==undefined)return '';
  return (own?state.choice!==null:state.opponentLocked)?'Locked in':'Thinking...';
}
