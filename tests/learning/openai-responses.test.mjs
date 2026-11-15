import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateOpenAI, openAIRequest, schemaFromExample, openAITaskLimits } from '../../src/lib/ai/openai-responses.mjs';
import { normalizeUsage } from '../../src/lib/ai/usage.mjs';
import { numericalResult,verifyNumericalQuestion } from '../../src/lib/ai/numerical.mjs';
import { contribution,inferenceEstimate } from '../../src/lib/ai/contribution.mjs';

const payload=openAIRequest({model:'gpt-6-luna',prompt:'Synthetic journal entry. Return JSON.',
  schema:schemaFromExample({entries:[{account:'Cash',amount:1}]}),maxOutput:800,effort:'none'});

test('Responses request has a strict nested schema and avoids stored output and premium service tiers',()=>{
  assert.equal(payload.store,false);
  assert.equal(payload.service_tier,'default');
  assert.equal(payload.tools,undefined);
  const format=payload.text.format;
  assert.equal(format.strict,true);
  assert.equal(format.schema.additionalProperties,false);
  assert.deepEqual(format.schema.properties.entries.items.required,['account','amount']);
  assert.deepEqual(openAITaskLimits('rescue-grading','gpt-6.1-terra'),[7000,1200]);
});

test('Responses settlement separates cached input and reasoning without double counting',async()=>{
  const outcomes=[];
  const client={responses:{create:async(body,options)=>{
    assert.equal(body,payload);
    assert.equal(options.maxRetries,0);
    return {status:'completed',output_text:'{"entries":[]}',usage:{
      input_tokens:100,input_tokens_details:{cached_tokens:30},output_tokens:50,
      output_tokens_details:{reasoning_tokens:15},total_tokens:150,
    }};
  }}};
  const result=await generateOpenAI({client,payload,signal:new AbortController().signal,timeout:1000,onFinish:row=>outcomes.push(row)});
  assert.equal(result.model,'gpt-6-luna');
  assert.equal(outcomes.length,1);
  assert.equal(outcomes[0].status,'success');
  assert.deepEqual(normalizeUsage(outcomes[0].usage),{input:100,visible:35,thinking:15,cached:30,total:150,exact:true});
});

test('quota, unavailable, refusals, and truncated outputs settle once without retrying or returning private error text',async()=>{
  for(const [name,build,kind] of [
    ['quota',()=>{throw Object.assign(new Error('secret test detail'),{status:429});},'HTTP'],
    ['unavailable',()=>{throw Object.assign(new Error('secret test detail'),{status:503});},'HTTP'],
    ['refusal',()=>({status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'private input'}]}]}),'BLOCKED'],
    ['truncated',()=>({status:'incomplete',incomplete_details:{reason:'max_output_tokens'}}),'OUTPUT_LIMIT'],
  ]){
    let calls=0;
    let settled=0;
    await assert.rejects(generateOpenAI({client:{responses:{create:async()=>{calls++;return build();}}},
      payload,signal:new AbortController().signal,timeout:1000,onFinish:row=>{settled++;assert.equal(row.status,'failed');}
    }),error=>error.kind===kind&&!/secret test detail|private input/.test(error.message),name);
    assert.equal(calls,1);
    assert.equal(settled,1);
  }
});

test('supported numerical questions require one distinct correct option',()=>{
  assert.equal(numericalResult('Calculate 740 - 80.'),660);
  const question='What is the break-even volume in units for fixed costs of 1200, a unit price of 50, and a variable cost per unit of 30?';
  assert.equal(numericalResult(question),60);
  assert.equal(verifyNumericalQuestion({question,options:['150','60','24','40'],correctIndex:1}),true);
  assert.equal(verifyNumericalQuestion({question,options:['150','60','24','60.00'],correctIndex:1}),false);
  assert.equal(verifyNumericalQuestion({question,options:['150','60','24','40'],correctIndex:0}),false);
  assert.equal(verifyNumericalQuestion({question:'Why does cash go down?',options:['A','B','C','D'],correctIndex:0}),null);
});

test('an ambiguous timeout settles once and keeps usage unconfirmed',async()=>{
  let calls=0;
  const results=[];
  const client={responses:{create:async()=>{
    calls++;
    throw Object.assign(new Error('private error details'),{name:'APIConnectionTimeoutError'});
  }}};
  await assert.rejects(generateOpenAI({client,payload,signal:new AbortController().signal,timeout:20,
    onFinish:result=>results.push(result)}),{kind:'TIMEOUT'});
  assert.equal(calls,1);
  assert.deepEqual(results.map(result=>[result.status,result.http,result.usage]),[['timeout',null,undefined]]);
});

test('contribution uses tax-inclusive receipts and captured fees exactly once',()=>{
  assert.deepEqual(contribution({gross:118,refundLoss:0,taxRate:.18,fees:3,ai:4,other:20,subsidy:3}),
    {revenue:100,contribution:70,margin:.7});
  assert.equal(contribution({gross:118,taxRate:.18,fees:null,ai:4,other:20,subsidy:3}),null);
  assert.ok(inferenceEstimate({routine:14,large:3,advanced:3,grading:1},90,1.1)<10);
});
