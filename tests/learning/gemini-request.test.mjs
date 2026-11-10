import test from 'node:test';
import assert from 'node:assert/strict';
import { generateStudyContent } from '../../src/lib/gemini/request.mjs';
import { geminiFailure } from '../../src/lib/gemini/failure.mjs';

const args={apiKey:'synthetic-private-key',model:'gemini-3.8-flash',prompt:'Explain a study habit.'};
const answer=parts=>Response.json({candidates:[{finishReason:'STOP',content:{parts}}]});
test('Gemini REST request keeps the key in headers, trims pasted whitespace, and bounds low-thinking output',async()=>{
  const result=await generateStudyContent({...args,apiKey:' \nsynthetic-private-key\n '},async(url,init)=>{
    assert.ok(!url.includes(args.apiKey));
    assert.equal(init.headers['x-goog-api-key'],args.apiKey);
    assert.equal(init.cache,'no-store');
    assert.equal(init.redirect,'error');
    const body=JSON.parse(init.body);
    assert.equal(body.generationConfig.maxOutputTokens,2048);
    assert.deepEqual(body.generationConfig.thinkingConfig,{thinkingLevel:'LOW'});
    assert.equal(body.contents[0].parts[0].text,args.prompt);
    return answer([{thought:true,text:'Hidden reasoning'},{text:'Use spaced practice.'}]);
  });
  assert.equal(result,'Use spaced practice.');
});
test('Studio requests JSON; other configured models omit model-specific thinking options',async()=>{
  await generateStudyContent({...args,model:'gemini-2.5-flash',studio:true},async(url,init)=>{
    const config=JSON.parse(init.body).generationConfig;
    assert.equal(config.responseMimeType,'application/json');
    assert.ok(!Object.hasOwn(config,'thinkingConfig'));
    return answer([{text:'{"title":"Study"}'}]);
  });
});
test('Malformed keys and model destinations fail before any network call',async()=>{
  let called=false;
  const fetcher=async()=>{called=true;return answer([{text:'Unexpected'}]);};
  for(const apiKey of ['', 'embedded\nnewline','key with space','key\u201d'])
    await assert.rejects(generateStudyContent({...args,apiKey},fetcher),e=>e.kind==='KEY_FORMAT');
  await assert.rejects(generateStudyContent({...args,model:'https://other.example/'},fetcher),e=>e.status===404);
  assert.equal(called,false);
});
test('HTTP errors preserve classification without retaining provider messages or metadata',async()=>{
  await assert.rejects(generateStudyContent(args,async()=>Response.json({error:{message:args.apiKey,details:[{reason:'API_KEY_INVALID',metadata:{key:args.apiKey}},{reason:args.apiKey}]}},{status:400})),e=>{
    assert.equal(geminiFailure(e).code,'AI_KEY_REJECTED');
    assert.ok(!JSON.stringify(e).includes(args.apiKey));
    return true;
  });
  await assert.rejects(generateStudyContent(args,async()=>new Response('Unavailable',{status:502})),e=>e.status===502);
});
test('Timeouts and network errors remain distinct without raw exception text',async()=>{
  for(const [original,code]of[[new DOMException('timeout','AbortError'),'AI_TIMEOUT'],[new TypeError(args.apiKey),'AI_NETWORK_ERROR']])
    await assert.rejects(generateStudyContent(args,async()=>{throw original;}),e=>{
      assert.equal(geminiFailure(e).code,code);
      assert.ok(!JSON.stringify(e).includes(args.apiKey));
      return true;
    });
});
test('Unreadable, blocked, truncated and empty model responses are actionable failures',async()=>{
  for(const [response,code]of[
    [new Response('not JSON'),'AI_RESPONSE_INVALID'],
    [Response.json({promptFeedback:{blockReason:'SAFETY'}}),'AI_RESPONSE_BLOCKED'],
    [Response.json({candidates:[{finishReason:'MAX_TOKENS'}]}),'AI_OUTPUT_LIMIT'],
    [Response.json({candidates:[]}), 'AI_EMPTY_RESPONSE'],
  ]) await assert.rejects(generateStudyContent(args,async()=>response),e=>geminiFailure(e).code===code);
});
