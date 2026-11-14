import 'server-only';
import { adminContext, body, failure, json, LearningError, mutationOrigin } from '@/lib/learning/server';
import { hubContext, integer, oneOf, plain, required, spaces, uuid, value } from './server';
import { streamMedia } from './media';

export async function manageHub(request:Request, admin:boolean) {
  try {
    const read = request.method==='GET';
    const url = new URL(request.url);
    if (!read) mutationOrigin(request);
    const context = admin ? await adminContext(request) : await hubContext();
    const {db} = context;
    const actor = 'actor' in context ? String(context.actor) : context.profile.id;
    if (!admin) {
      const moderator = value(await db.from('hub_moderators').select('student_id').eq('student_id',actor).maybeSingle());
      if (!moderator) throw new LearningError(403,'Community moderation is restricted.');
    }
    const audit = async(action:string,target:string) =>
      value(await db.from('hub_audit').insert({actor,action,target}));
    const reportId = url.searchParams.get('report');
    if (read && reportId) {
      const report = value(await db.from('hub_reports').select('*').eq('id',uuid(reportId,'report')).maybeSingle());
      if (!report) throw new LearningError(404,'Report not found.');
      await audit('read_report',report.id);
      if (url.searchParams.has('media')) {
        if (!report.media_id) throw new LearningError(404,'Reported attachment not available.');
        const item = value(await db.from('hub_media').select('id,kind,lease,page_count').eq('id',report.media_id)
          .eq('space_id',report.space_id).eq('message_id',report.message_id).eq('state','ready')
          .gt('expires_at',new Date().toISOString()).maybeSingle());
        if (!item) throw new LearningError(404,'Reported attachment not available.');
        return await streamMedia(db,item,request);
      }
      const attachment = report.media_id ? value(await db.from('hub_media').select('page_count').eq('id',report.media_id)
        .eq('space_id',report.space_id).eq('message_id',report.message_id).maybeSingle()) : null;
      return json({report:{...report,media_pages:attachment?.page_count??1}});
    }
    if (read) {
      const [reports, listing] = await Promise.all([
        db.from('hub_reports').select('id,space_id,reason,status,created_at,message_id,media_id').order('status',{ascending:false}).order('created_at',{ascending:false}).limit(100),
        db.from('hub_spaces').select(spaces).order('sort_order').limit(250),
      ]);
      const allSpaces = (value(listing) ?? []).map(({topic,...item})=>{void topic;return item;});
      const queue = value(reports) ?? [];
      const reportedSpaces = new Set(queue.map(item=>item.space_id));
      const base = { reports:queue, spaces:admin ? allSpaces : allSpaces.filter(item=>reportedSpaces.has(item.id))
        .map(({id,name,kind,visibility,archived_at,capacity})=>({id,name,kind,visibility,archived_at,capacity})) };
      if (!admin) return json(base);
      const [settings, auditLog, usage, moderators, students, restrictions, subjects, oldest, worker] = await Promise.all([
        db.from('hub_settings').select('*').single(),
        db.from('hub_audit').select('id,actor,action,target,created_at').order('id',{ascending:false}).limit(70),
        db.rpc('hub_admin_usage'),
        db.from('hub_moderators').select('student_id').limit(250),
        db.from('profiles').select('id,nickname,full_name,email,role').eq('status','approved').order('nickname').limit(300),
        db.from('hub_restrictions').select('*').limit(300),
        db.from('subjects').select('id,name').eq('status','published').order('sort_order'),
        db.from('hub_media').select('created_at').eq('state','queued').gt('expires_at',new Date().toISOString())
          .order('created_at').limit(1).maybeSingle(),
        db.from('worker_heartbeats').select('last_seen_at,supported_mimes').eq('id','community-media').maybeSingle(),
      ]);
      return json({...base,settings:value(settings),audit:value(auditLog),usage:value(usage),
        moderators:value(moderators),students:value(students),restrictions:value(restrictions),subjects:value(subjects),
        mediaQueue:{oldest:value(oldest)?.created_at??null,worker:value(worker)}});
    }
    const input = await body(request,12000);
    const action = input.action;
    if (action==='report') {
      const id = uuid(input.report,'report');
      const operation = oneOf(input.operation,['dismiss','removeMessage','removeMedia','closeRoom','mute','restrict'],'moderation action');
      const report = value(await db.from('hub_reports').select('id,space_id,message_id,media_id,snapshot').eq('id',id).maybeSingle());
      if (!report) throw new LearningError(404,'Report not found.');
      if ((operation==='removeMessage' || operation==='mute' || operation==='restrict') && !report.message_id)
        throw new LearningError(400,'This action requires a reported message.');
      if (operation==='removeMedia' && !report.media_id) throw new LearningError(400,'This report has no attachment.');
      if (operation==='closeRoom') {
        const room = value(await db.from('hub_spaces').select('id').eq('id',report.space_id).eq('kind','room').maybeSingle());
        if (!room) throw new LearningError(400,'This report is not about a Study Room.');
      }
      await audit(operation,id);
      if (operation==='removeMessage') {
        value(await db.from('hub_messages').update({body:'',deleted_at:new Date().toISOString(),pinned:false}).eq('id',report.message_id));
        value(await db.from('hub_media').update({state:'removed'}).eq('message_id',report.message_id).neq('state','purged'));
      }
      if (operation==='removeMedia') value(await db.from('hub_media').update({state:'removed'}).eq('id',report.media_id).neq('state','purged'));
      if (operation==='closeRoom') {
        value(await db.from('hub_spaces').update({archived_at:new Date().toISOString(),topic:crypto.randomUUID()}).eq('id',report.space_id).eq('kind','room'));
        value(await db.from('hub_invites').delete().eq('space_id',report.space_id));
      }
      if (operation==='mute' || operation==='restrict') {
        const student = report.snapshot?.message?.author_id;
        if (!student) throw new LearningError(400,'This message has no student author.');
        const fields = operation==='restrict' ? {blocked:true} : {muted_until:new Date(Date.now()+integer(input.hours,1,168,'mute hours')*3600000).toISOString()};
        value(await db.from('hub_restrictions').upsert({student_id:student,...fields,reason:`Community report ${id}`}));
      }
      value(await db.from('hub_reports').update({status:operation==='dismiss'?'dismissed':'actioned'}).eq('id',id));
      return json({});
    }
    if (!admin) throw new LearningError(403,'Only administrators can change these settings.');
    if (action==='settings') {
      if (!Array.isArray(input.roles)||!input.roles.length || !Array.isArray(input.kinds)) throw new LearningError(400,'Check Community access and file types.');
      await audit('settings','community');
      value(await db.from('hub_settings').update({
        enabled:input.enabled===true, access:oneOf(input.access,['students','subscribers'],'access'),
        room_creation:oneOf(input.roomCreation,['students','subscribers','disabled'],'room creation'),
        eligible_roles:[...new Set(input.roles.map(role=>oneOf(role,['student','moderator','admin'],'role')))],
        posts_per_minute:integer(input.rate,1,60,'posting limit'),
        file_kinds:[...new Set(input.kinds.map(kind=>oneOf(kind,['image','pdf','voice'],'file type')))],
        image_mb:integer(input.imageMb,1,5,'image limit'),pdf_mb:integer(input.pdfMb,1,10,'PDF limit'),
        voice_mb:integer(input.voiceMb,1,4,'voice limit'),voice_seconds:integer(input.voiceSeconds,5,90,'voice duration'),
        retention_days:integer(input.retention,1,90,'media retention'),
      }).eq('id',true));
      return json({});
    }
    if (action==='moderator' || action==='restriction') {
      const student = uuid(input.student,'student');
      await audit(action,student);
      if (action==='moderator') {
        if (input.enabled===true) value(await db.from('hub_moderators').upsert({student_id:student},{ignoreDuplicates:true}));
        else value(await db.from('hub_moderators').delete().eq('student_id',student));
      } else {
        const hours = integer(input.hours,0,168,'mute hours');
        value(await db.from('hub_restrictions').upsert({student_id:student,blocked:input.blocked===true,
          muted_until:hours ? new Date(Date.now()+hours*3600000).toISOString() : null,
          reason:plain(input.reason,500,'moderation reason')}));
      }
      return json({});
    }
    if (action==='channel') {
      const id = input.space ? uuid(input.space,'channel') : null;
      const slug = plain(input.slug,60,'channel slug',true);
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new LearningError(400,'Use lowercase words separated by dashes.');
      const subject = input.subject ? uuid(input.subject,'subject') : null;
      if (subject && !value(await db.from('subjects').select('id').eq('id',subject).eq('status','published').maybeSingle()))
        throw new LearningError(400,'Choose a published subject.');
      const fields = {slug,name:plain(input.name,80,'channel name',true),description:plain(input.description,1200,'description'),
        category:plain(input.category,60,'category',true),sort_order:integer(input.order,0,9999,'display order'),
        subject_id:subject,
        visibility:oneOf(input.visibility,['students','subscribers'],'visibility'),
        posting:oneOf(input.posting,['members','staff'],'posting rules')};
      if (id) {
        await audit('update_channel',id);
        value(await db.from('hub_spaces').update({...fields,topic:crypto.randomUUID()}).eq('id',id).eq('kind','channel'));
      } else {
        const item = required(await db.from('hub_spaces').insert({...fields,kind:'channel'}).select('id').single());
        await audit('create_channel',item.id);
      }
      return json({});
    }
    if (action==='announce') {
      const space = uuid(input.space,'channel');
      const channel = value(await db.from('hub_spaces').select('id').eq('id',space).eq('kind','channel').is('archived_at',null).maybeSingle());
      if (!channel) throw new LearningError(404,'Channel not available.');
      await audit('announce',space);
      value(await db.from('hub_messages').insert({space_id:space,official:true,request_id:crypto.randomUUID(),
        body:plain(input.body,4000,'announcement',true),pinned:input.pinned===true}));
      return json({});
    }
    const space = uuid(input.space,'space');
    if (action==='pins') {
      const message = uuid(input.message,'message');
      const channel = value(await db.from('hub_spaces').select('id').eq('id',space).eq('kind','channel').maybeSingle());
      if (!channel) throw new LearningError(404,'Channel not found.');
      await audit('channel_pin',message);
      value(await db.from('hub_messages').update({pinned:input.pinned===true}).eq('id',message).eq('space_id',space).is('deleted_at',null));
      return json({});
    }
    if (action==='room' || action==='archive' || action==='deleteChannel') {
      const changes = action==='room' ? {visibility:oneOf(input.visibility,['students','private'],'room visibility'),
        capacity:integer(input.capacity,2,30,'room capacity')} : {};
      value(await db.rpc('hub_manage_space',{p_space:space,p_action:action,p_values:changes,p_actor:actor}));
      return json({});
    }
    throw new LearningError(400,'Unknown Community management action.');
  } catch (error) { return failure(error); }
}

export async function channelMessages(request:Request) {
  try {
    const {db} = await adminContext();
    const id = uuid(new URL(request.url).searchParams.get('space'),'channel');
    const channel = value(await db.from('hub_spaces').select('id').eq('id',id).eq('kind','channel').maybeSingle());
    if (!channel) throw new LearningError(404,'Channel not found.');
    return json({messages:value(await db.from('hub_messages').select('id,body,pinned')
      .eq('space_id',id).is('deleted_at',null).order('created_at',{ascending:false}).limit(35))});
  } catch (error) { return failure(error); }
}
