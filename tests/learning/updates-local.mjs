import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

export async function testUpdates({admin,owner,other,student,subject,chapter,db,run,json,call,origin,url,publicKey,browser,expect,ok}){
  const get={method:'GET'};
  const guest=await student('third-paid');
  const free=await student('free');
  ok(await db.from('subscription_entitlements').delete().eq('student_id',free.id));
  const taskApi='/api/student/tasks';
  const inbox='/api/student/notifications';
  const adminNotice='/api/admin/notifications';
  const battle='/api/student/battles';
  const bankApi='/api/admin/battle-questions';

  await json(taskApi,{cookie:''},null,401,get);
  const newTask=await json(taskApi,owner,{action:'create',title:'Read chapter '+run,due_date:'2026-12-01'});
  const second=await json(taskApi,owner,{action:'create',title:'Prepare flashcards'});
  await json(taskApi,other,{action:'edit',id:newTask.id,title:'Unowned'},404);
  await json(taskApi,other,{action:'delete',id:newTask.id},404);
  await json(taskApi,owner,{action:'up',id:second.id});
  assert.deepEqual((await json(taskApi,owner,null,200,get)).tasks.map(item=>item.id),[second.id,newTask.id]);
  await json(taskApi,owner,{action:'complete',id:newTask.id,completed:true});
  await json(taskApi,owner,{action:'delete',id:second.id});
  await json(taskApi,owner,{action:'restore',id:second.id});
  assert.equal((await json(taskApi,other,null,200,get)).tasks.length,0);
  const asOther=createClient(url,publicKey,{accessToken:async()=>other.session.access_token});
  assert.deepEqual(ok(await asOther.from('student_tasks').select('id').eq('id',newTask.id)),[]);
  assert.ok((await asOther.from('student_tasks').update({title:'Unowned'}).eq('id',newTask.id)).error);

  const announcement={title:'Local staging notice '+run,body:'Synthetic lesson notice',category:'academic',dashboard:true};
  await json(adminNotice,owner,{...announcement,action:'send',audience:'all'},403);
  const sent=await json(adminNotice,admin,{...announcement,action:'send',audience:'selected',selected:[owner.id]});
  const item='a:'+sent.id;
  const before=await json(inbox,owner,null,200,get);
  assert.equal(before.unread,1);
  assert.equal(before.items[0].key,item);
  assert.equal((await json(inbox,other,null,200,get)).unread,0);
  await json(inbox,other,{action:'dismiss',key:item});
  assert.equal((await json(inbox,owner,null,200,get)).unread,1);
  assert.equal((await json(inbox+'?announcements=1',owner,null,200,get)).items[0].id,sent.id);
  assert.ok(!(await json('/api/announcements',{cookie:''},null,200,get)).items.some(value=>value.id===sent.id));
  const publicNotice=await json(adminNotice,admin,{...announcement,title:'Public notice '+run,action:'send',audience:'all',public_home:true});
  assert.equal((await json('/api/announcements',{cookie:''},null,200,get)).items[0].id,publicNotice.id);
  await json(inbox,owner,{action:'read',key:item});
  await json(inbox,owner,{action:'dismiss',key:item});
  assert.ok(!(await json(inbox,owner,null,200,get)).items.some(value=>value.key===item));
  const future=new Date(Date.now()+3600000+19800000).toISOString().slice(0,16);
  const scheduled=await json(adminNotice,admin,{...announcement,action:'schedule',audience:'free',publish_at:future});
  assert.ok(!(await json(inbox,free,null,200,get)).items.some(value=>value.key==='a:'+scheduled.id));
  ok(await db.from('app_announcements').update({publish_at:new Date(Date.now()-1000).toISOString()}).eq('id',scheduled.id));
  await Promise.all([db.rpc('dispatch_announcements'),db.rpc('dispatch_announcements')]).then(results=>results.forEach(ok));
  assert.equal((await json(inbox,free,null,200,get)).items.filter(value=>value.key==='a:'+scheduled.id).length,1);
  assert.ok(!(await json(inbox,owner,null,200,get)).items.some(value=>value.key==='a:'+scheduled.id));
  const cancel=await json(adminNotice,admin,{...announcement,action:'schedule',audience:'all',publish_at:future});
  await json(adminNotice,admin,{action:'cancel',id:cancel.id});
  assert.equal(ok(await db.from('app_announcements').select('status').eq('id',cancel.id).single()).status,'cancelled');
  const hub='/api/student/community';
  const general=(await json(hub,owner,null,200,get)).spaces.find(item=>item.slug==='general');
  await json(hub,owner,{action:'preferences',handle:'mention_'+run,presence:'hidden',notifications:true});
  const message=await json(hub,other,{action:'send',space:general.id,requestId:randomUUID(),body:'Hello @mention_'+run+' private marker'});
  const community=(await json(inbox,owner,null,200,get)).items.find(item=>item.key==='c:'+message.id);
  assert.ok(community&&community.kind==='community'&&!community.description.includes('private marker'));
  await json(inbox,owner,{action:'dismiss',key:community.key});
  assert.ok(!(await json(hub,owner,null,200,get)).notifications.some(item=>item.message_id===message.id));

  const topic=ok(await db.from('topics').insert({unit_id:chapter.id,name:'Community norms',status:'published',
    description:'Shared practices are transmitted within communities through repeated interactions. Participants describe the meanings they attach to their routines.'}).select('id').single());
  const config={subject:subject.id,chapter:chapter.id,count:5,timer:30,difficulty:'easy',visibility:'public'};
  await json(battle,free,{action:'create',requestId:randomUUID(),...config},403);
  const make=(extra={})=>json(battle,owner,{action:'create',requestId:randomUUID(),...config,...extra});
  const requestId=randomUUID();
  const attempts=await Promise.all([1,2].map(()=>call(battle,owner,{action:'create',requestId,...config})));
  assert.ok(attempts.some(response=>response.ok));
  for(const response of attempts)assert.ok(response.ok||response.status===409);
  const room=(await make({requestId})).id;
  for(const response of attempts.filter(response=>response.ok))assert.equal((await response.json()).id,room);
  assert.equal((await json(bankApi,admin,null,200,get)).bank.filter(item=>item.subject_id===subject.id).length,0);
  assert.equal(ok(await db.from('ranked_battle_questions').select('question_id').eq('battle_id',room)).filter(item=>item.question_id===null).length,5);
  const state=(user,id=room)=>json(battle+'?room='+id,user,null,200,get);
  assert.ok((await json(battle,other,null,200,get)).lobby.some(item=>item.id===room));
  assert.equal((await json(battle,free,null,200,get)).lobby.length,0);
  await json(battle,free,{action:'join',room},403);
  await json(battle+'?room='+room,other,null,404,get);
  const joins=await Promise.all([other,guest].map(user=>call(battle,user,{action:'join',room})));
  assert.deepEqual(joins.map(response=>response.status).sort(),[200,400]);
  const opponent=joins[0].ok?other:guest;
  const third=joins[0].ok?guest:other;
  assert.equal((await state(owner)).guest,opponent.id);
  assert.ok((await json(inbox,owner,null,200,get)).items.some(item=>item.title==='Opponent joined'));
  await json(battle,owner,{action:'ready',room});
  assert.equal((await state(owner)).status,'waiting');
  await json(battle,opponent,{action:'ready',room});
  assert.equal((await state(owner)).status,'active');
  ok(await db.from('ranked_battles').update({starts_at:new Date(Date.now()-1000).toISOString()}).eq('id',room));
  const [first,secondState]=await Promise.all([state(owner),state(opponent)]);
  assert.deepEqual(first.question,secondState.question);
  assert.ok(!('correct' in first.question)&&!('source' in first.question));
  assert.equal(Date.parse(first.deadline)-Date.parse(first.starts_at),30000);
  await json(battle,owner,{action:'answer',room,round:0,choice:0});
  assert.equal((await json(battle,owner,{action:'answer',room,round:0,choice:1})).choice,0);
  ok(await db.from('ranked_battles').update({starts_at:new Date(Date.now()-31000).toISOString()}).eq('id',room));
  await json(battle,opponent,{action:'answer',room,round:0,choice:0},409);
  assert.equal((await state(owner)).question.correct,0);
  ok(await db.from('ranked_battles').update({starts_at:new Date(Date.now()-181000).toISOString()}).eq('id',room));
  const final=await state(owner);
  assert.equal(final.status,'completed');
  assert.equal(final.host_score,100);
  assert.equal(final.results.length,5);
  await json(battle,owner,{action:'report',room,round:0,reason:'Synthetic question report'});
  assert.ok((await json(bankApi,admin,null,200,get)).reports.some(item=>item.battle_id===room));
  assert.ok((await asOther.from('ranked_battle_questions').select('snapshot')).error);

  for(const [timer,difficulty] of [[45,'medium'],[60,'hard']]){
    const requestId=randomUUID();
    const created=await make({requestId,timer,difficulty,count:timer===45?10:15,visibility:'private'});
    assert.ok(created.invite);
    assert.deepEqual(await make({requestId,timer,difficulty,count:timer===45?10:15,visibility:'private'}),created);
    assert.ok(!(await json(battle,third,null,200,get)).lobby.some(item=>item.id===created.id));
    await json(battle,third,{action:'join',room:created.id},404);
    assert.equal((await json(battle,third,{action:'join',invite:created.invite})).id,created.id);
    await json(battle,owner,{action:'ready',room:created.id});
    await json(battle,third,{action:'ready',room:created.id});
    ok(await db.from('ranked_battles').update({starts_at:new Date(Date.now()-1000).toISOString()}).eq('id',created.id));
    const match=await state(third,created.id);
    assert.equal(Date.parse(match.deadline)-Date.parse(match.starts_at),timer*1000);
    if(timer===60){
      ok(await db.from('subscription_entitlements').delete().eq('student_id',third.id));
      await json(battle,third,{action:'answer',room:created.id,round:0,choice:0},403);
      assert.equal((await state(owner,created.id)).status,'forfeited');
    }
  }

  await make({chapter:'',count:5});
  for(const [marker,status] of [['Quota',429],['Outage',503],['Repair',200],['No evidence',422]]){
    const fixture=ok(await db.from('subjects').insert({name:'Battle Fixture '+marker,code:'B-'+run+'-'+marker,
      slug:'battle-'+run+'-'+marker.toLowerCase().replace(' ','-'),semester:1,status:'published'}).select('id').single());
    const unit=ok(await db.from('units').insert({subject_id:fixture.id,name:'Fixture chapter',unit_number:1,status:'published'}).select('id').single());
    if(marker!=='No evidence')ok(await db.from('topics').insert({unit_id:unit.id,name:'Fixture evidence',status:'published',
      description:'Shared practices are transmitted within communities through repeated interactions. Members describe the meanings they attach to their routines.'}));
    const generated=await json(battle,owner,{action:'create',requestId:randomUUID(),...config,subject:fixture.id,chapter:unit.id},status);
    if(marker==='Quota')assert.match(generated.error,/Gemini’s token or usage limit was reached/);
    const matches=ok(await db.from('ranked_battles').select('id').eq('subject_id',fixture.id));
    assert.equal(matches.length,status===200?1:0);
  }
  const withdrawn=await make();
  await json(battle,opponent,{action:'join',room:withdrawn.id});
  ok(await db.from('topics').update({status:'draft'}).eq('id',topic.id));
  await json(battle,owner,{action:'ready',room:withdrawn.id},400);
  assert.equal((await state(owner,withdrawn.id)).status,'waiting');
  ok(await db.from('topics').update({status:'published'}).eq('id',topic.id));

  const noteApi='/api/student/study-notes';
  const original=(await json(noteApi,owner,{title:'My private notes',content:'Synthetic ownership test material.'})).note;
  await json(noteApi+'?id='+original.id,opponent,{title:'Changed'},404,{method:'PATCH'});
  await json(noteApi+'?id='+original.id,owner,{title:'Renamed note'},200,{method:'PATCH'});
  assert.equal((await json(noteApi+'?id='+original.id,owner,null,200,get)).notes[0].title,'Renamed note');
  const docApi='/api/student/study-documents';
  const saved=ok(await db.from('study_personal_documents').insert({user_id:owner.id,title:'Local ownership fixture.pdf',mime_type:'application/pdf',
    file_size:500,status:'ready',indexed:true,page_count:1}).select('id').single());
  ok(await db.from('study_personal_document_chunks').insert({document_id:saved.id,chunk_index:0,page_number:1,content:'Synthetic indexed source text for ownership testing.'}));
  await json(docApi+'?id=document-'+saved.id,opponent,{title:'Changed'},404,{method:'PATCH'});
  await json(docApi+'?id=document-'+saved.id,owner,{title:'Renamed PDF'},200,{method:'PATCH'});
  await json(docApi+'/document-'+saved.id+'/manifest',opponent,null,404,get);
  assert.ok(!(await json(docApi+'?manage=1',opponent,null,200,get)).documents.some(item=>item.id===saved.id));
  ok(await db.from('subscription_entitlements').delete().eq('student_id',owner.id));
  await json(noteApi+'?id='+original.id,owner,null,403,get);
  assert.ok((await json(noteApi+'?manage=1',owner,null,200,get)).notes.some(item=>item.id===original.id));
  await json(noteApi+'?id='+original.id,owner,null,200,{method:'DELETE'});
  await json(docApi+'?id=document-'+saved.id,owner,null,200,{method:'DELETE'});
  const running=ok(await db.from('study_personal_documents').insert({user_id:owner.id,title:'Index lease fixture.pdf',mime_type:'application/pdf',
    file_size:500,status:'queued'}).select('id').single());
  const lease=ok(await db.rpc('claim_study_document',{p_mimes:['application/pdf']}))[0];
  assert.equal(lease.id,running.id);
  await json(docApi+'?id=document-'+running.id,owner,null,200,{method:'DELETE'});
  assert.equal(ok(await db.rpc('complete_study_document',{p_id:running.id,p_lease:lease.lease_token,p_pages:1,
    p_chunks:[{chunk_index:0,page_number:1,content:'This stale result must never be restored.'}]})),false);
  assert.deepEqual(ok(await db.from('study_personal_document_chunks').select('document_id').eq('document_id',running.id)),[]);
  assert.deepEqual(ok(await db.from('study_personal_document_chunks').select('document_id').eq('document_id',saved.id)),[]);

  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await context.addCookies(owner.cookies);
  const page=await context.newPage();
  await page.goto(origin+'/dashboard');
  await expect(page.getByRole('heading',{name:'My Tasks'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Announcements'})).toBeVisible();
  await page.bringToFront();
  const toastTitle='Live inbox verification '+run;
  await json(adminNotice,admin,{...announcement,title:toastTitle,action:'send',audience:'selected',selected:[owner.id]});
  await expect(page.getByRole('status').getByText(toastTitle,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Close notification popup'}).click();
  await page.getByRole('textbox',{name:'New task title'}).fill('Mobile review '+run);
  await page.getByRole('button',{name:'Add task',exact:true}).click();
  await expect(page.getByText('Mobile review '+run,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:/^Notifications/}).click();
  await expect(page.getByRole('link',{name:'View all notifications'})).toBeVisible();
  await page.getByRole('link',{name:'View all notifications'}).click();
  await expect(page.getByRole('heading',{name:'Notifications',exact:true})).toBeVisible();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.goto(origin+'/arena');
  await expect(page.getByRole('heading',{name:'Battle Arena is for active subscribers'})).toBeVisible();
  await page.goto(origin+'/arena/'+room+'/results');
  await expect(page.getByRole('heading',{name:'Battle results'})).toBeVisible();
  await context.close();
  console.log('PASS: notification targets, scheduling/idempotency, Community dismissal, task isolation, reviewed generation, 30/45/60 timers, late answers, two-player race, scoring, subscription revocation, private-source ownership/deletion, and mobile navigation');
}
