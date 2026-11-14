import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {promisify} from 'node:util';

export async function testRescue({owner,other,admin,subject,db,json,call,browser,expect,origin,ok,workerToken}){
  const student='/api/student/rescue', manager='/api/admin/rescue';
  const get={method:'GET'};
  const scope={subject:subject.id};
  const view=student+'?subject='+subject.id;
  const q=(text,marks)=>({id:randomUUID(),text,marks,model:'A complete synthetic model answer.',criteria:'Award credit for two well-explained concepts.',alternatives:''});
  const first=q('Explain the first synthetic concept.',20);
  const second=q('Explain the second synthetic concept.',20);
  const optional=q('Apply these concepts to a short case.',40);
  const choice=q('Use a different example to compare these concepts.',40);
  const paper={title:'Synthetic 60-mark paper',description:'Staging exam exercise',instructions:'Choose one extended answer.',duration:60,marks:60,
    attemptLimit:null,reveal:true,opensAt:null,closesAt:null,sections:[
      {title:'Fundamentals',instructions:'Choose one.',choose:1,questions:[first,second]},
      {title:'Application',instructions:'Choose one.',choose:1,questions:[optional,choice]},
    ]};
  await json(manager,owner,null,403,get);
  await json(manager,admin,{action:'settings',enabled:false,override:'schedule',countdown:true,history:false,grace:0});
  assert.equal((await json(student,owner,null,200,get)).status.state,'disabled');
  await json(manager,admin,{action:'settings',enabled:true,override:'schedule',countdown:true,history:true,grace:0});
  const checklistItem=randomUUID();
  await json(manager,admin,{action:'subject',...scope,enabled:true,publish:true,content:{heading:'Synthetic rescue',checks:[{id:checklistItem,text:'Review the fixture',priority:true}]}});
  assert.equal((await json(view,owner,null,200,get)).content.heading,'Synthetic rescue');
  const pdf=await readFile('test-results/learning-fixtures/accounting.pdf');
  const upload=async(purpose)=>{
    const ticket=await json(manager,admin,{action:'ticket',...scope,purpose,name:'fixture.pdf',size:pdf.length,rights:true});
    const response=await fetch(ticket.uploadUrl,{method:'PUT',headers:{'Content-Type':ticket.mime},body:pdf});
    assert.equal(response.status,200);
    await json(manager,admin,{action:'complete',...scope,file:ticket.id});
    return ticket.id;
  };
  const packet=await upload('pack'), quizFile=await upload('quiz');
  await json(view+'&file='+packet,owner,null,404,get);
  const content={heading:'Synthetic rescue',pack:packet,checks:[{id:checklistItem,text:'Review the fixture',priority:true}],
    quizzes:[{id:randomUUID(),title:'Synthetic quiz',file:quizFile,download:false}]};
  await json(manager,admin,{action:'subject',...scope,enabled:true,publish:true,content},400);
  await promisify(execFile)('.venv-worker/Scripts/python.exe',['-c','from community import rescue_job; assert rescue_job()'],{
    env:{...process.env,PYTHONPATH:'worker',WORKER_APP_URL:origin,WORKER_TOKEN:workerToken},timeout:180000,
  });
  await json(manager,admin,{action:'subject',...scope,enabled:true,publish:true,content});
  assert.equal((await call(view+'&file='+packet,owner,null,get)).headers.get('content-type'),'application/pdf');
  await json(view+'&file='+quizFile,owner,null,404,get);
  const preview=await call(view+'&file='+quizFile+'&page=1',owner,null,get);
  assert.equal(preview.status,200);
  assert.equal(preview.headers.get('content-type'),'image/jpeg');
  await json(student,owner,{action:'check',...scope,item:checklistItem,done:true});
  assert.deepEqual((await json(view,owner,null,200,get)).checks,[checklistItem]);
  assert.deepEqual((await json(view,other,null,200,get)).checks,[]);
  await json(manager,admin,{action:'paper',...scope,definition:{...paper,marks:10},publish:true},400);
  const {id:paperId}=await json(manager,admin,{action:'paper',...scope,definition:paper,publish:true});
  const before=(await json(view,owner,null,200,get)).papers[0];
  assert.equal(before.sections[0].questions[0].model,undefined);
  const requestId=randomUUID();
  const started=await json(student,owner,{action:'start',paper:paperId,requestId});
  assert.equal((await json(student,owner,{action:'start',paper:paperId,requestId})).id,started.id);
  const attempt=student+'?attempt='+started.id;
  await json(attempt,other,null,404,get);
  await json(attempt+'&export=1',owner,null,403,get);
  await json(student,owner,{action:'evaluate',attempt:started.id},403);
  const answers={[first.id]:{text:'A synthetic answer explains the key idea.',selected:true,visited:true,review:true},[optional.id]:{text:'',selected:true,visited:true,review:false}};
  const {attempt:paused}=await json(student,owner,{action:'pause',attempt:started.id,revision:0,answers});
  assert.equal(paused.state,'paused');
  assert.ok(paused.remaining>=3500);
  await json(student,owner,{action:'resume',attempt:started.id,revision:0},409);
  const {attempt:active}=await json(student,owner,{action:'resume',attempt:started.id,revision:paused.revision});
  assert.equal(active.state,'active');
  const row=ok(await db.from('rescue_papers').select('updated_at').eq('id',paperId).single());
  await json(manager,admin,{action:'paper',...scope,paper:paperId,expected:row.updated_at,definition:{...paper,title:'New synthetic version'},publish:true});
  assert.equal((await json(attempt,owner,null,200,get)).paper.title,paper.title);
  const desktop=await browser.newContext({viewport:{width:1440,height:900}});
  await desktop.addCookies(owner.cookies);
  const page=await desktop.newPage();
  await page.goto(origin+'/rescue-kit/attempt/'+started.id);
  await expect(page.getByRole('heading',{name:paper.title})).toBeVisible();
  await expect(page.getByRole('textbox',{name:'Written answer'})).toHaveValue(answers[first.id].text);
  await page.getByRole('textbox',{name:'Written answer'}).fill('Updated on desktop');
  await expect(page.getByRole('status').filter({hasText:/^Saved$/})).toBeVisible();
  await desktop.close();
  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await mobile.addCookies(owner.cookies);
  const small=await mobile.newPage();
  await small.goto(origin+'/rescue-kit/attempt/'+started.id);
  await expect(small.getByRole('textbox',{name:'Written answer'})).toHaveValue('Updated on desktop');
  assert.ok(await small.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await mobile.close();
  ok(await db.from('rescue_attempts').update({deadline:new Date(Date.now()-1000).toISOString()}).eq('id',started.id));
  const final=await json(attempt,owner,null,200,get);
  assert.equal(final.attempt.submission_reason,'expired');
  assert.ok(final.paper.sections[0].questions[0].model);
  const result=await json(student,owner,{action:'evaluate',attempt:started.id});
  assert.equal(result.report.total,20);
  assert.equal(result.report.maximum,60);
  assert.equal(result.report.questions.find(q=>q.id===optional.id).marks,0);
  assert.deepEqual((await json(student,owner,{action:'evaluate',attempt:started.id})).report,result.report);
  assert.match(await (await call(attempt+'&export=1',owner,null,get)).text(),/Updated on desktop/);
  await json('/api/study-companion/chat',other,{question:'Explain my practice feedback',selectedResourceIds:[],rescueAttempt:started.id},404);
  const secondAttempt=await json(student,owner,{action:'start',paper:paperId,requestId:randomUUID()});
  assert.equal((await json(student+'?attempt='+secondAttempt.id,owner,null,200,get)).paper.title,'New synthetic version');
  await json(manager,admin,{action:'settings',enabled:true,override:'schedule',closesAt:new Date(Date.now()-1000).toISOString(),countdown:true,history:true,grace:0});
  await json(student+'?attempt='+secondAttempt.id,owner,null,403,get);
  await json(attempt,owner,null,200,get);
  ok(await db.from('subscription_entitlements').delete().eq('student_id',owner.id));
  await json(attempt,owner,null,403,get);
  await json(manager,admin,{action:'settings',enabled:false,override:'schedule',countdown:true,history:false,grace:0});
  console.log('PASS: Rescue Kit admin, schedules, checklist, immutable paper versions, private answers, desktop/mobile autosave, pause/resume, expiry, evaluation and subscription revocation');
}
