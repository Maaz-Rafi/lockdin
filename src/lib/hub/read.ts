import 'server-only';
import { LearningError } from '@/lib/learning/server';
import { discussionSpace, mediaFields, messageFields, people, plain, uuid, value, verifyAccess, type HubContext } from './server';
import type { Message, Overview } from './shared';

export async function sentMessage({ db, profile }: HubContext, space: string, id: string): Promise<Message | null> {
  const [message, attachments, authors] = await Promise.all([
    db.from('hub_messages').select(messageFields).eq('id', id).eq('space_id', space).eq('author_id', profile.id).maybeSingle(),
    db.from('hub_media').select(mediaFields).eq('message_id', id).eq('space_id', space).eq('state','ready').gt('expires_at', new Date().toISOString()),
    people(db, [profile.id]),
  ]);
  const row = value(message);
  await verifyAccess(db,profile.id,space);
  if (!row) return null;
  const removed = Boolean(row.deleted_at);
  return { id:row.id, request_id:row.request_id, body:removed?'':row.body, parent_id:row.parent_id, created_at:row.created_at,
    edited_at:row.edited_at,deleted_at:row.deleted_at,pinned:!removed&&row.pinned,official:row.official,
    own:true,author:authors.get(profile.id)??null,vault_resource_id:removed?null:row.vault_resource_id,
    media:removed?[]:value(attachments)??[],reactions:[],
    poll:!removed&&row.poll_options?{options:row.poll_options,votes:row.poll_options.map(()=>0),mine:null}:null };
}

export async function overview({ db, profile, paid }: HubContext): Promise<Overview> {
  const result = value(await db.rpc('hub_overview', { p_student: profile.id }));
  const [settings, pref, moderator, notifications] = await Promise.all([
    db.from('hub_settings').select('*').single(),
    db.from('hub_preferences').select('handle,presence,notifications').eq('student_id',profile.id).maybeSingle(),
    db.from('hub_moderators').select('student_id').eq('student_id',profile.id).maybeSingle(),
    db.rpc('hub_student_notifications', { p_student: profile.id }),
  ]);
  const config = value(settings);
  const preference = value(pref) ?? { handle:null,presence:'hidden',notifications:true };
  return { spaces: result, settings: config, staff: Boolean(value(moderator)),
    mayCreate: config.room_creation === 'students' || (paid && config.room_creation === 'subscribers'),
    preference, notifications: preference.notifications ? value(notifications) : [] };
}

function parseCursor(cursor: string | null) {
  if (!cursor) return null;
  const [at,id] = cursor.split('|');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|\+00:00)$/.test(at))
    throw new LearningError(400,'Invalid history cursor.');
  return { at,id:uuid(id) };
}

export async function history(context: HubContext, spaceId: string, query: URLSearchParams) {
  const { db, profile } = context;
  const space = await discussionSpace(context,spaceId);
  const cursor = parseCursor(query.get('before'));
  const search = plain(query.get('q'), 100, 'search');
  const thread = query.get('thread');
  if (thread) uuid(thread,'thread');
  const around = query.get('around');
  const anchor = around ? value(await db.from('hub_messages').select('id,created_at,author_id')
    .eq('space_id',spaceId).eq('id',uuid(around,'message')).maybeSingle()) : null;
  const hidden = new Set((value(await db.from('hub_hidden').select('hidden_id').eq('student_id',profile.id)) ?? []).map(row=>row.hidden_id));
  const list = db.from('hub_messages').select(messageFields).eq('space_id',spaceId);
  if (thread) list.or(`id.eq.${thread},parent_id.eq.${thread}`);
  if (search) list.textSearch('search_vector',search,{config:'simple',type:'websearch'}).is('deleted_at',null);
  if (hidden.size) list.or(`author_id.is.null,author_id.not.in.(${[...hidden].join(',')})`);
  if (cursor) list.or(`created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`);
  else if (anchor) list.or(`created_at.lt.${anchor.created_at},and(created_at.eq.${anchor.created_at},id.lte.${anchor.id})`);
  const [data, pins, active, membership] = await Promise.all([
    list.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(41),
    db.from('hub_messages').select('id,body,author_id').eq('space_id',spaceId).eq('pinned',true).is('deleted_at',null).limit(30),
    db.from('hub_presence').select('student_id,typing_until').eq('space_id',spaceId).gt('expires_at',new Date().toISOString()).limit(100),
    space.kind==='room' ? db.from('hub_members').select('student_id,goal,goal_completed').eq('space_id',spaceId).is('removed_at',null) : null,
  ]);
  const recent = value(data) ?? [];
  const rows = around && !cursor && (!anchor || hidden.has(anchor.author_id)) ? [] : recent;
  const visible = rows.slice(0,40);
  const ids = visible.filter(row=>!row.deleted_at).map(row=>row.id);
  const members = membership ? value(membership) ?? [] : [];
  const presence = (value(active) ?? []).filter(row=>!hidden.has(row.student_id));
  const empty = { data:[], error:null };
  const [profiles, prefs, media, reactions, votes] = await Promise.all([
    people(db,[...visible.map(row=>row.author_id),...presence.map(row=>row.student_id),...members.map(row=>row.student_id)]),
    presence.length ? db.from('hub_preferences').select('student_id,presence').in('student_id',presence.map(row=>row.student_id)) : empty,
    ids.length ? db.from('hub_media').select('id,filename,kind,state,page_count,bytes,expires_at,message_id').in('message_id',ids).eq('state','ready').gt('expires_at',new Date().toISOString()) : empty,
    ids.length ? db.rpc('hub_reaction_counts',{p_ids:ids,p_student:profile.id}) : empty,
    ids.length ? db.rpc('hub_vote_counts',{p_ids:ids,p_student:profile.id}) : empty,
  ]);
  const states = new Map((value(prefs) ?? []).map(p=>[p.student_id,p.presence]));
  const mediaRows = value(media) ?? [];
  const reactionRows: (Message['reactions'][number] & { message_id:string })[] = value(reactions) ?? [];
  const voteRows: { message_id:string; choice:number; count:number; mine:boolean }[] = value(votes) ?? [];
  const messages: Message[] = visible.reverse().map(row=>{
    const removed = Boolean(row.deleted_at);
    const choices = voteRows.filter(vote=>vote.message_id===row.id);
    return { id:row.id, request_id:row.author_id===profile.id ? row.request_id : undefined,
      body:removed ? '' : row.body, parent_id:row.parent_id, created_at:row.created_at,
      edited_at:row.edited_at, deleted_at:row.deleted_at, pinned:!removed && row.pinned, official:row.official,
      own:row.author_id===profile.id, author:row.author_id ? profiles.get(row.author_id) ?? null : null,
      vault_resource_id:removed ? null : row.vault_resource_id,
      media:mediaRows.filter(item=>item.message_id===row.id).map(({message_id,...item})=>{void message_id;return item;}),
      reactions:reactionRows.filter(item=>item.message_id===row.id).map(({emoji,count,mine})=>({emoji,count:Number(count),mine})),
      poll:!removed && row.poll_options ? { options:row.poll_options,
        votes:row.poll_options.map((_:string,index:number)=>Number(choices.find(vote=>vote.choice===index)?.count ?? 0)),
        mine:choices.find(vote=>vote.mine)?.choice ?? null } : null };
  });
  const next = rows.length>40 ? messages[0] : null;
  const own = members.find(member=>member.student_id===profile.id);
  await verifyAccess(db,profile.id,spaceId);
  let roomTimer: unknown = null;
  let roomTimerStatus: 'ready'|'migration-required'|'unavailable' = space.kind==='room'?'unavailable':'ready';
  if(space.kind==='room'){
    const timer=await db.rpc('hub_room_timer',{p_student:profile.id,p_space:spaceId});
    // Keep message history available on deployments where the timer migration is not installed yet.
    if(!timer.error){roomTimer=timer.data;roomTimerStatus='ready';}
    else if(timer.error.code==='PGRST202'||timer.error.code==='42883')roomTimerStatus='migration-required';
  }
  return { messages, topic:`hub:${space.topic}`, cursor:next ? `${next.created_at}|${next.id}` : null,
    pins:(value(pins) ?? []).filter(row=>!hidden.has(row.author_id)).map(({id,body})=>({id,body})),
    people:presence.flatMap(row=>{
      const person = profiles.get(row.student_id);
      const status = states.get(row.student_id) ?? 'hidden';
      return person && status!=='hidden' ? [{...person,status,typing:Date.parse(row.typing_until)>Date.now()}] : [];
    }),
    members:(space.owner_id===profile.id?members:[]).flatMap(row=>profiles.get(row.student_id) ?? []),
    goal:own ? { goal:own.goal,goal_completed:own.goal_completed } : null,
    roomTimer:roomTimer as {state:'idle'|'running'|'paused'|'completed';durationSeconds:number;remainingSeconds:number;startedAt:string|null;endsAt:string|null;serverNow:string}|null,
    roomTimerStatus };
}
