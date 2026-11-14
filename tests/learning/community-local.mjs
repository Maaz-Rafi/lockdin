import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, readdir } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

export async function testCommunity({admin,owner,other,student,subject,chapter,db,run,json,call,workerToken,origin,url,publicKey,browser,expect}) {
  const api='/api/student/community';
  const modApi=api+'/moderation';
  const adminApi='/api/admin/community';
  const get={method:'GET'};
  const request=(user,space,body,fields={})=>json(api,user,{action:'send',space,requestId:randomUUID(),body,...fields});
  const free=await student('free');
  const moderator=await student('moderator');
  const revoked=await student('revoked');
  const {error:revokeError}=await db.from('subscription_entitlements').delete().eq('student_id',free.id);
  assert.ifError(revokeError);
  assert.ifError((await db.from('hub_moderators').insert({student_id:moderator.id})).error);
  await json(api,{cookie:''},null,401,get);
  await json(api,free,null,403,get);
  await json(modApi,other,null,403,get);
  const overview=await json(api,owner,null,200,get);
  assert.equal(overview.preference.presence,'hidden');
  assert.equal(overview.spaces.filter(item=>item.kind==='channel').length,5);
  const {id:general}=overview.spaces.find(item=>item.slug==='general');
  const {id:announcements}=overview.spaces.find(item=>item.slug==='announcements');
  await json(adminApi,other,null,403,get);
  const management=await json(adminApi,admin,null,200,get);
  assert.equal(management.usage.channels,5);
  await json(adminApi,admin,{action:'announce',space:announcements,body:'Test announcement '+run,pinned:true});
  await json(api,owner,{action:'send',space:announcements,requestId:randomUUID(),body:'Blocked announcement'},403);
  const originViolation=await call(api,owner,{action:'preferences'},{from:'https://example.invalid'});
  assert.equal(originViolation.status,403);
  const history=(user,space,suffix='')=>json(api+'?space='+space+suffix,user,null,200,get);
  const message='Anthropology fieldwork '+run;
  const sameId=randomUUID();
  const sockets=[];
  const connect=async(user,topic)=>{
    const client=createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false}});
    await client.realtime.setAuth(user.session.access_token);
    const channel=client.channel(topic,{config:{private:true}});
    sockets.push([client,channel]);
    return {channel,client};
  };
  try {
    const initial=await history(other,general);
    const {channel}=await connect(other,initial.topic);
    let observe;
    const delivered=new Promise(resolve=>{observe=resolve;});
    channel.on('broadcast',{event:'changed'},event=>observe(event.payload));
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Realtime subscription did not connect')),12000);
      channel.subscribe(status=>{
        if(status==='SUBSCRIBED'){clearTimeout(timer);resolve();}
        if(status==='CHANNEL_ERROR'){clearTimeout(timer);reject(new Error('Eligible realtime subscription rejected'));}
      });
    });
    const [first,retried]=await Promise.all([1,2].map(()=>request(owner,general,message,{requestId:sameId})));
    assert.equal(first.id,retried.id);
    assert.equal(first.message.id,first.id);
    assert.equal(retried.message.request_id,sameId);
    const notice=await Promise.race([delivered,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Realtime change did not arrive')),10000))]);
    assert.ok(Object.keys(notice).every(key=>key==='id') && notice.id!==first.id);
    assert.deepEqual((await history(other,general,'&q='+encodeURIComponent(message))).messages.map(item=>item.id),[first.id]);
    await json(api,owner,{action:'preferences',handle:'reader_'+run,presence:'online',notifications:true});
    const reply=await request(other,general,'@reader_'+run+' Compare observations?',{parent:first.id});
    const notifications=(await json(api,owner,null,200,get)).notifications;
    assert.ok(notifications.some(item=>item.message_id===reply.id));
    assert.equal((await history(other,general,'&thread='+first.id)).messages.length,2);
    assert.ok((await history(other,general,'&around='+reply.id)).messages.some(item=>item.id===first.id));
    await json(api,other,{action:'react',space:general,message:first.id,emoji:'👍🏽',add:true});
    await json(api,other,{action:'react',space:general,message:first.id,emoji:'hello',add:true},400);
    const poll=await request(owner,general,'Which topic should we review?',{poll:['Fieldwork','Social change']});
    await json(api,other,{action:'vote',space:general,message:poll.id,choice:1});
    let discussion=await history(other,general);
    assert.ok(discussion.messages.find(item=>item.id===first.id).reactions[0].mine);
    assert.deepEqual(discussion.messages.find(item=>item.id===poll.id).poll.votes,[0,1]);
    await json(api,owner,{action:'presence',space:general,typing:true});
    assert.ok((await history(other,general)).people.some(person=>person.id===owner.id&&person.typing));
    await json(api,other,{action:'edit',space:general,message:first.id,body:'Other edit'},400);
    await json(api,owner,{action:'edit',space:general,message:first.id,body:'Updated '+message},400);
    await json(api,other,{action:'hide',student:owner.id,hidden:true});
    assert.ok(!(await history(other,general,'&q='+encodeURIComponent(message))).messages.length);
    await json(api,other,{action:'hide',student:owner.id,hidden:false});
    const privateRoom=(await json(api,owner,{action:'createRoom',name:'Private '+run,description:'Review fieldwork together.',
      capacity:2,visibility:'private',subject:subject.id,chapter:chapter.id})).id;
    const pdfUnavailable='PDF uploads are unavailable in Community chat. You can share a Vault link instead.';
    for(const space of [general,privateRoom]){
      for(const mime of ['application/pdf','image/jpeg']){
        const rejected=await json(api,owner,{action:'upload',space,filename:'test.PDF',mime,bytes:100,rights:true},400);
        assert.equal(rejected.error,pdfUnavailable);
      }
    }
    await json(api+'?space='+privateRoom,other,null,404,get);
    assert.ok(!(await json(api,other,null,200,get)).spaces.some(item=>item.id===privateRoom));
    const invite=async()=>new URL((await json(api,owner,{action:'room',space:privateRoom,operation:'invite'})).invite,origin).searchParams.get('invite');
    const old=await invite();
    const token=await invite();
    const signedOut=await fetch(origin+'/community?room='+privateRoom+'&invite='+token,{redirect:'manual'});
    assert.equal(signedOut.status,307);
    assert.match(signedOut.headers.get('location'),/\/login\?error=session$/);
    assert.match(signedOut.headers.get('set-cookie'),/lockdin_community_invite=.*HttpOnly/i);
    await json(api,other,{action:'join',space:privateRoom,token:old},404);
    const current=await history(owner,privateRoom);
    const outsider=await connect(other,current.topic);
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Private realtime denial did not return')),12000);
      outsider.channel.subscribe(status=>{
        if(status==='CHANNEL_ERROR'){clearTimeout(timer);resolve();}
        if(status==='SUBSCRIBED'){clearTimeout(timer);reject(new Error('Private realtime topic leaked'));}
      });
    });
    const joins=await Promise.all([other,revoked].map(user=>call(api,user,{action:'join',space:privateRoom,token})));
    assert.deepEqual(joins.map(item=>item.status).sort(),[200,400]);
    const member=joins[0].ok?other:revoked;
    const outsiderStudent=joins[0].ok?revoked:other;
    const confidential=await request(owner,privateRoom,'Unreported private message '+run);
    const reported=await request(owner,privateRoom,'Reported private message '+run);
    await json(api,member,{action:'report',space:privateRoom,message:reported.id,reason:'spam',details:'Isolated report test'});
    const mod=await json(modApi,moderator,null,200,get);
    const item=mod.reports.find(row=>row.message_id===reported.id);
    assert.ok(item);
    const reviewed=(await json(modApi+'?report='+item.id,moderator,null,200,get)).report;
    assert.equal(reviewed.snapshot.message.id,reported.id);
    assert.ok(!JSON.stringify(reviewed).includes(confidential.id));
    await json(api+'?space='+privateRoom,moderator,null,404,get);
    assert.ifError((await db.from('hub_invites').update({expires_at:new Date(Date.now()-5000).toISOString()}).eq('space_id',privateRoom)).error);
    await json(api,outsiderStudent,{action:'join',space:privateRoom,token},404);
    const nextTopic=(await history(member,privateRoom)).topic;
    await json(api,owner,{action:'room',space:privateRoom,operation:'remove',student:member.id});
    await json(api+'?space='+privateRoom,member,null,404,get);
    assert.notEqual((await history(owner,privateRoom)).topic,nextTopic);
    const purge=await fetch(origin+'/api/internal/community-media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'purge'})});
    assert.equal(purge.status,401);
    const binRoot='test-results/community-ffmpeg';
    const portable=(await readdir(binRoot).catch(()=>[])).find(name=>name.startsWith('ffmpeg-'));
    const workerEnv={...process.env,WORKER_APP_URL:origin,WORKER_TOKEN:workerToken,
      ...(portable?{WORKER_FFMPEG_PATH:binRoot+'/'+portable+'/bin/ffmpeg.exe',WORKER_FFPROBE_PATH:binRoot+'/'+portable+'/bin/ffprobe.exe'}:{})};
    const runWorker=async(expected)=>{
      try{
        await promisify(execFile)('.venv-worker/Scripts/python.exe',['worker/community.py','--once'],{
          env:workerEnv,timeout:180000,
        });
        assert.equal(expected,0);
      }catch(problem){if(expected!==1||problem.code!==1)throw problem;}
    };
    const upload=async(name,mime,bytes,expected=0)=>{
      const ticket=await json(api,owner,{action:'upload',space:general,filename:name,mime,bytes:bytes.length,rights:true});
      const response=await fetch(ticket.uploadUrl,{method:'PUT',headers:{'Content-Type':mime},body:bytes});
      assert.equal(response.status,200);
      const queued=await json(api,owner,{action:'uploadComplete',space:general,media:ticket.id});
      assert.equal(queued.media.state,'queued');
      await json(api+'?space='+general+'&upload='+ticket.id,other,null,404,get);
      await runWorker(expected);
      const {media}=await json(api+'?space='+general+'&upload='+ticket.id,owner,null,200,get);
      assert.equal(media.state,expected?'failed':'ready');
      return media;
    };
    const {default:sharp}=await import('sharp');
    const png=await sharp(await readFile('test-results/learning-fixtures/scan.png'))
      .withMetadata({exif:{IFD0:{ImageDescription:run}}}).png().toBuffer();
    const failed=await upload('invalid.png','image/png',Buffer.from('invalid bytes'),1);
    assert.ifError((await db.from('hub_media').update({created_at:new Date(Date.now()-3*3600000).toISOString(),lease_until:null}).eq('id',failed.id)).error);
    const image=await upload('scan.png','image/png',png);
    const retired=await db.from('hub_media').select('state').eq('id',failed.id).single();
    assert.ifError(retired.error);
    assert.equal(retired.data.state,'purged');
    const protectedResource='protected-community-fixture-'+run;
    assert.ifError((await db.from('resources').insert({id:protectedResource,subject_id:subject.id,unit_id:chapter.id,
      category:'handwritten',file_kind:'png',requires_subscription:true,title:'Protected original fixture'})).error);
    assert.ifError((await db.from('resource_versions').insert({resource_id:protectedResource,original_path:protectedResource+'/scan.png',
      file_name:'scan.png',mime_type:'image/png',file_size:png.length,status:'ready',checksum:createHash('sha256').update(png).digest('hex')})).error);
    await upload('protected.png','image/png',png,1);
    // Recreate a pre-release upload with the local service client to exercise legacy previews.
    const oldPdf=async(filename)=>{
      const bytes=await readFile('test-results/learning-fixtures/accounting.pdf');
      const {data:id,error}=await db.rpc('hub_media_reserve',{p_student:owner.id,p_space:general,
        p_values:{filename,mime:'application/pdf',kind:'pdf',bytes:bytes.length}});
      assert.ifError(error);
      assert.ifError((await db.storage.from('hub-quarantine').upload(owner.id+'/'+id,bytes,{contentType:'application/pdf'})).error);
      assert.ifError((await db.from('hub_media').update({state:'queued'}).eq('id',id)).error);
      return id;
    };
    const pdfId=await oldPdf('accounting.pdf');
    await runWorker(0);
    const {media:pdf}=await json(api+'?space='+general+'&upload='+pdfId,owner,null,200,get);
    assert.ok(pdf.page_count>0);
    const rejectedSend=await json(api,owner,{action:'send',space:general,requestId:randomUUID(),body:'Unsent PDF',media:[pdf.id]},400);
    assert.equal(rejectedSend.error,pdfUnavailable);
    const {data:legacyMessage,error:legacyError}=await db.rpc('hub_send',{p_student:owner.id,p_space:general,p_request:randomUUID(),
      p_body:'Course review screenshots',p_parent:null,p_poll:null,p_resource:null,p_media:[image.id,pdf.id]});
    assert.ifError(legacyError);
    const legacyPdfPreview=await call(api+'/media/'+pdf.id,other,null,get);
    assert.equal(legacyPdfPreview.status,200);
    assert.match(legacyPdfPreview.headers.get('cache-control'),/private, no-store/);
    assert.equal((await call(api+'/media/'+pdf.id,free,null,get)).status,403);
    const mediaPath=api+'/media/'+image.id;
    const preview=await call(mediaPath,other,null,get);
    assert.equal(preview.status,200);
    assert.equal(preview.headers.get('content-type'),'image/jpeg');
    assert.match(preview.headers.get('cache-control'),/private, no-store/);
    assert.equal((await call(mediaPath,free,null,get)).status,403);
    const userDb=createClient(url,publicKey,{accessToken:async()=>owner.session.access_token});
    assert.ok((await userDb.from('hub_messages').select('body')).error);
    const storage=await userDb.storage.from('hub-quarantine').download(owner.id+'/'+image.id);
    assert.ok(storage.error);
    await json(api,other,{action:'report',space:general,message:legacyMessage,media:pdf.id,reason:'copyright'});
    const attachmentReport=(await json(modApi,moderator,null,200,get)).reports.find(row=>row.media_id===pdf.id);
    const reportPreview=await call(modApi+'?report='+attachmentReport.id+'&media=1',moderator,null,get);
    assert.equal(reportPreview.status,200);
    await json(modApi,moderator,{action:'report',report:attachmentReport.id,operation:'removeMedia'});
    assert.equal((await call(api+'/media/'+pdf.id,other,null,get)).status,404);
    assert.ifError((await db.from('hub_media').update({expires_at:new Date(Date.now()-1000).toISOString()}).eq('id',image.id)).error);
    assert.equal((await call(mediaPath,other,null,get)).status,404);
    const queuedPdf=await oldPdf('old-queued.pdf');

    const desktop=await browser.newContext({viewport:{width:1480,height:950},permissions:['microphone']});
    await desktop.addCookies(owner.cookies);
    const page=await desktop.newPage();
    const dashboard=await page.goto(origin+'/dashboard');
    assert.match(dashboard.headers()['permissions-policy'],/microphone=\(\)/);
    await Promise.all([
      page.waitForURL(url=>url.pathname==='/community'),
      page.getByRole('link',{name:'Community',exact:true}).click(),
    ]);
    assert.equal(await page.evaluate(()=>document.featurePolicy.allowsFeature('microphone')),true);
    await expect(page.getByRole('heading',{name:'Community',exact:true})).toBeVisible();
    const generalPanel=page.getByRole('region',{name:'General discussion'});
    await expect(generalPanel.getByText('PDF sharing unavailable')).toBeVisible();
    await generalPanel.getByText('Share image or Vault link').click();
    await expect(generalPanel.getByLabel('Upload image')).toHaveAttribute('accept','image/jpeg,image/png,image/webp');
    const pdfDrop=await page.evaluateHandle(()=>{const data=new DataTransfer();data.items.add(new File(['%PDF-'],'new.pdf',{type:'application/pdf'}));return data;});
    await generalPanel.getByRole('textbox',{name:'Write a message'}).dispatchEvent('drop',{dataTransfer:pdfDrop});
    await expect(generalPanel.getByRole('alert')).toHaveText(pdfUnavailable);
    await expect(generalPanel.locator('p').getByText(message,{exact:true})).toBeVisible();
    await expect(generalPanel.getByRole('button',{name:'Thread',exact:true})).toHaveCount(0);
    await expect(generalPanel.getByRole('button',{name:'Edit',exact:true})).toHaveCount(0);
    await generalPanel.getByRole('button',{name:'Emoji',exact:true}).click();
    await expect(page.getByRole('dialog',{name:'Choose an emoji'}).locator('em-emoji-picker')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog',{name:'Choose an emoji'})).toHaveCount(0);
    const outgoing='Retry check '+run;
    const sentRequests=[];
    await page.route('**/api/student/community',async route=>{
      if(route.request().method()!=='POST')return route.continue();
      const payload=route.request().postDataJSON();
      if(payload.action!=='send'||payload.body!==outgoing)return route.continue();
      sentRequests.push(payload.requestId);
      if(sentRequests.length===1){
        await new Promise(resolve=>setTimeout(resolve,250));
        return route.abort('failed');
      }
      return route.continue();
    });
    await generalPanel.getByRole('textbox',{name:'Write a message'}).fill(outgoing);
    await generalPanel.getByRole('button',{name:'Send',exact:true}).click();
    await expect(generalPanel.getByRole('list',{name:'Messages'}).getByText(outgoing,{exact:true})).toBeVisible();
    const retry=generalPanel.getByRole('button',{name:'Retry',exact:true});
    await expect(retry).toBeVisible();
    await retry.click();
    await expect(retry).toHaveCount(0);
    await expect.poll(()=>sentRequests.length).toBe(2);
    assert.equal(sentRequests[0],sentRequests[1]);
    await expect.poll(async()=>(await history(owner,general,'&q='+encodeURIComponent(outgoing))).messages
      .filter(item=>item.body===outgoing).length).toBe(1);
    await generalPanel.getByRole('button',{name:'Remove old-queued.pdf'}).click();
    await expect(generalPanel.getByText('old-queued.pdf')).toHaveCount(0);
    // Expire the fixtures' upload tickets, then release their quota via the real cleanup path.
    assert.ifError((await db.from('hub_media').update({created_at:new Date(Date.now()-3*3600000).toISOString(),lease_until:null})
      .in('id',[queuedPdf,image.id,pdf.id])).error);
    await runWorker(0);
    await generalPanel.getByRole('button',{name:'Record voice note'}).click();
    await expect(generalPanel.getByRole('button',{name:'Cancel recording'})).toBeVisible();
    await generalPanel.getByRole('button',{name:'Cancel recording'}).click();
    await expect(generalPanel.getByRole('button',{name:'Record voice note'})).toBeVisible();
    if(portable){
      await generalPanel.getByRole('button',{name:'Record voice note'}).click();
      const stop=generalPanel.getByRole('button',{name:'Stop',exact:true});
      await expect(stop).toBeVisible();
      await page.waitForTimeout(650);
      await stop.click();
      await expect(generalPanel.getByLabel('Preview recording')).toBeVisible();
      await generalPanel.getByRole('button',{name:'Attach voice note'}).click();
      await expect(generalPanel.getByText('Waiting for processing',{exact:true})).toBeVisible();
      await page.reload();
      await expect(generalPanel.getByText('Waiting for processing',{exact:true})).toBeVisible();
      await runWorker(0);
      await expect(generalPanel.getByText('Ready to send',{exact:true})).toBeVisible();
      const {media:uploads}=await json(api+'?space='+general+'&uploads=1',owner,null,200,get);
      const voice=uploads.find(item=>item.kind==='voice'&&item.state==='ready');
      assert.ok(voice);
      await generalPanel.getByRole('button',{name:'Send',exact:true}).click();
      const audio=api+'/media/'+voice.id;
      await expect(generalPanel.locator(`audio[src="${audio}"]`)).toBeVisible();
      const range=await fetch(origin+audio,{headers:{cookie:other.cookie,Range:'bytes=0-100'}});
      assert.equal(range.status,206);
      assert.equal(range.headers.get('content-type'),'audio/mp4');
    }
    await page.getByRole('button',{name:'Browse Study Rooms'}).click();
    await expect(page.getByRole('button',{name:'Create room',exact:true})).toBeVisible();
    await page.reload();
    await expect(generalPanel.locator('p').getByText(message,{exact:true})).toBeVisible();
    await page.screenshot({path:'test-results/community-desktop.png'});
    await desktop.close();

    const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    await mobile.addCookies(other.cookies);
    const small=await mobile.newPage();
    await small.goto(origin+'/community');
    const mobileGeneral=small.getByRole('region',{name:'General discussion'});
    await mobileGeneral.getByRole('button',{name:'Emoji',exact:true}).click();
    const mobilePicker=small.getByRole('dialog',{name:'Choose an emoji'});
    await expect(mobilePicker.locator('em-emoji-picker')).toBeVisible();
    const mobileSearch=mobilePicker.locator('input[type="search"]');
    await expect(mobileSearch).toBeVisible();
    const initialBounds=await mobilePicker.boundingBox();
    await mobileSearch.fill('heart');
    assert.equal((await mobilePicker.boundingBox()).height,initialBounds.height);
    assert.ok((await mobilePicker.boundingBox()).width<=390);
    await mobilePicker.getByRole('button',{name:'Close emoji picker'}).click();
    await expect(small.getByRole('navigation',{name:'Community panels'})).toBeVisible();
    await small.getByRole('button',{name:'Channels',exact:true}).click();
    await small.getByLabel('Find a channel').fill('Announcements');
    await small.getByRole('button',{name:/^Announcements/}).click();
    await expect(small.getByText('Only staff can post announcements here.')).toBeVisible();
    await small.screenshot({path:'test-results/community-mobile.png'});
    assert.ok(await small.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await mobile.close();

    assert.ifError((await db.from('hub_restrictions').upsert({student_id:other.id,blocked:true})).error);
    await json(api,other,null,403,get);
    console.log('PASS: Community API, realtime and private-topic denial, room capacity and invites, protected checksum and retention, moderation, and desktop/mobile navigation' + (portable ? ', including real image/PDF previews and browser-recorded voice playback' : ', including real image/PDF previews'));
  } finally {
    for(const [client,channel] of sockets) await client.removeChannel(channel);
  }
}
