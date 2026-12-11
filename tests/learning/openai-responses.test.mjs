import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateOpenAI, openAIErrorCode, openAIRequest, schemaFromExample, openAITaskLimits } from '../../src/lib/ai/openai-responses.mjs';
import { normalizeUsage } from '../../src/lib/ai/usage.mjs';
import { numericalResult,verifyNumericalQuestion } from '../../src/lib/ai/numerical.mjs';
import { contribution,inferenceEstimate } from '../../src/lib/ai/contribution.mjs';
import { openAIAcademicCase, openAIAcademicFixtures, openAIAcademicRun, openAIAcademicRunFixtures, checkOpenAIAcademicCase } from '../../src/lib/ai/openai-academic.mjs';

test('approved staging cases have fixed routing, bounded payloads and independently checked outputs',async()=>{
  const answers = {
    'luna-pdf':{answer:'Equity remains after liabilities are deducted.',citation:'P1',page:1},
    'luna-quiz':{questions:[
      {question:'Which account is debited for services sold on credit?',options:['Cash','Accounts Receivable','Capital','Service Revenue'],correctIndex:1,explanation:'Receivables increase.',citation:'[S1]',general:false},
      {question:'Which account is debited when a customer pays an invoice?',options:['Cash','Accounts Receivable','Capital','Service Revenue'],correctIndex:0,explanation:'Cash increases.',citation:'[S2]',general:false},
      {question:'Which account is debited when buying a machine in cash?',options:['Cash','Accounts Receivable','Equipment','Service Revenue'],correctIndex:2,explanation:'Equipment increases.',citation:'[S3]',general:false},
    ]},
    'terra-numerical':{accounting:{journals:[{debit:'Equipment',credit:'Cash',amount:250},{debit:'Cash',credit:'Accounts Receivable',amount:80},{debit:'Accounts Receivable',credit:'Service Revenue',amount:150}],endingCash:830,assetChange:0,trialDebit:1350,trialCredit:1350},math:{discountedPrice:2040,x:4,breakEvenUnits:60,matrixProduct:[7,6],determinant:5,derivativeAt2:20}},
    'terra-rubric':{grading:[{id:'A',marks:5,feedback:'Full credit.'},{id:'B',marks:2,feedback:'Only the Equipment debit is shown.'},{id:'C',marks:1,feedback:'Amount only.'}]},
  };
  assert.equal(openAIAcademicFixtures.length,4);
  assert.equal(Math.round(openAIAcademicFixtures.reduce((sum,fixture)=>sum+fixture.ceiling,0)*100),248);
  assert.match(openAIAcademicCase('terra-numerical').prompt,/Opening debit balances.*Business mathematics/s);
  assert.match(openAIAcademicCase('terra-rubric').prompt,/“Debit Equipment 250”|"Debit Equipment 250\."/);
  for (const listed of openAIAcademicFixtures) {
    const fixture=openAIAcademicCase(listed.id);
    const serialized=JSON.stringify(answers[listed.id]);
    const payload=openAIRequest({model:fixture.model,prompt:fixture.prompt,schema:fixture.schema,maxOutput:fixture.output,
      effort:fixture.model==='gpt-6-luna'?'none':'low'});
    assert.ok(Buffer.byteLength(JSON.stringify(payload))+384<=openAITaskLimits(fixture.task,fixture.model)[0]);
    const result=await generateOpenAI({client:{responses:{create:async()=>({status:'completed',output_text:serialized})}},
      payload,signal:new AbortController().signal,timeout:1000,onFinish:()=>{}});
    const score=checkOpenAIAcademicCase(fixture.id,result.text);
    assert.equal(score.passed,score.total,fixture.id);
  }
  assert.equal(checkOpenAIAcademicCase('terra-rubric',JSON.stringify(answers['terra-rubric'])).awardedMarks,8);
  assert.equal(checkOpenAIAcademicCase('luna-pdf',JSON.stringify({...answers['luna-pdf'],page:2})).checks.citation,false);
  const partialPdf = checkOpenAIAcademicCase('luna-pdf',JSON.stringify({answer:'The owners’ residual interest remains.',citation:'[P1]',page:1}));
  assert.deepEqual(partialPdf.checks,{citation:true,answer:false});
  answers['luna-quiz'].questions[0].correctIndex=0;
  assert.equal(checkOpenAIAcademicCase('luna-quiz',JSON.stringify(answers['luna-quiz'])).checks['[S1]'],false);
  answers['terra-numerical'].accounting.trialDebit=1270;
  assert.ok(checkOpenAIAcademicCase('terra-numerical',JSON.stringify(answers['terra-numerical'])).passed<
    checkOpenAIAcademicCase('terra-numerical',JSON.stringify(answers['terra-numerical'])).total);
  assert.equal(openAIErrorCode({code:'credit_balance_exhausted'}),'credit_balance_exhausted');
  assert.equal(openAIErrorCode({code:'possible secret provider text'}),null);
  assert.equal(checkOpenAIAcademicCase('luna-pdf','malformed'),null);
});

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
  assert.deepEqual(openAITaskLimits('rescue-grading','gpt-6.1-terra'),[12000,8192]);
  assert.deepEqual(openAITaskLimits('studio','gpt-6-luna'),[24000,16384]);
  assert.deepEqual(openAITaskLimits('study-basic','gpt-6-luna'),[24000,16384]);
  assert.deepEqual(openAITaskLimits('study-advanced','gpt-6.1-terra'),[16000,8192]);
  assert.deepEqual(openAITaskLimits('study-advanced','gpt-6-luna'),[24000,16384]);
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
  assert.ok(inferenceEstimate({routine:14,large:3,advanced:3,grading:1},94.1997,1.1)<5);
  assert.ok(inferenceEstimate({routine:40,large:12,advanced:8,grading:4},94.1997,1.1)>10);
});

test('Stage A live academic run is hard-locked to the single luna-pdf fixture with ₹0.08 ceiling',()=>{
  assert.equal(openAIAcademicRun,'luna-pdf-retest-20261118');
  assert.deepEqual(openAIAcademicRunFixtures,['luna-pdf']);
  const stageA=openAIAcademicCase('luna-pdf');
  assert.equal(stageA.model,'gpt-6-luna');
  assert.equal(stageA.ceiling,0.08);
});
