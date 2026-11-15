import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeUsage } from '../../src/lib/ai/usage.mjs';
import { streamStudyContent } from '../../src/lib/gemini/stream-study.mjs';

const controls={signal:new AbortController().signal};
const args={apiKey:'synthetic-key',model:'gemini-3.8-flash',prompt:'Synthetic academic exercise.'};
const packet = payload => 'data: '+JSON.stringify(payload)+'\n\n';

test('Gemini reported totals reconcile input, cached, visible, and reasoning tokens',()=>{
  const u=normalizeUsage({promptTokenCount:100,cachedContentTokenCount:50,candidatesTokenCount:24,thoughtsTokenCount:13,totalTokenCount:137});
  assert.deepEqual(u,{input:100,visible:24,thinking:13,cached:50,total:137,exact:true});
  assert.equal(normalizeUsage({promptTokenCount:100,candidatesTokenCount:24,thoughtsTokenCount:13,totalTokenCount:124}).exact,false);
  assert.equal(normalizeUsage(undefined).exact,false);
});

test('stream uses the terminal cumulative totals once, and records each attempted model',async()=>{
  const attempts=[];
  const outcome=await streamStudyContent({...args,startAttempt: async ({kind,model})=> result=>attempts.push({kind,model,...result})},
    {...controls,fetcher:async url=>url.includes('3.8-flash')
      ? new Response(null,{status:503})
      : new Response(packet({usageMetadata:{promptTokenCount:100,totalTokenCount:100},
          candidates:[{content:{parts:[{text:'{"answer":1}'}]}}]})
        +packet({usageMetadata:{promptTokenCount:100,candidatesTokenCount:20,thoughtsTokenCount:5,totalTokenCount:125},
          candidates:[{finishReason:'STOP'}]}))
    });
  assert.equal(outcome.model,'gemini-3.5-flash-lite');
  assert.deepEqual(attempts.map(item=>[item.kind,item.status,item.http]),[['primary','failed',503],['fallback','success',200]]);
  assert.equal(normalizeUsage(attempts[1].usage).total,125);
  assert.equal(normalizeUsage(attempts[0].usage).exact,false);
});

test('an explicit fallback pause makes one attempt, and quota errors never fall back',async()=>{
  for(const [status,fallback] of [[503,false],[429,'gemini-3.5-flash-lite']]){
    let calls=0;
    await assert.rejects(streamStudyContent({...args,fallback},{...controls,fetcher:async()=>{calls++;return new Response(null,{status});}}));
    assert.equal(calls,1);
  }
});
