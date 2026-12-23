'use client';

import { useEffect,useState } from 'react';

type Fixture = {id:string; task:string; expected:string; model?:string; ceiling?:number};
type Diagnostics = {
  status:string; http:number|null; latency:number; headersMs?:number; firstEventMs?:number;
  finishReason?:string; timeoutPhase?:string; networkCode?:string; usage:{input:number;cached?:number;visible:number;thinking:number|null;total:number}|null;
  costInr?:number;
};
type Output = {model:string;available:boolean;formatValid?:boolean;firstMs?:number;response?:string;error?:string;providerCode?:string|null;diagnostics?:Diagnostics;transport?:'stream'|'unary';probe?:{http:number|null;elapsedMs:number};suite?:boolean;score?:{passed:number;total:number;checks:Record<string,boolean>;missingSections:string[];awardedMarks?:number}|null};
type Catalog = {http:number|null;listed:string[];complete:boolean};

const timeoutLabels:Record<string,string> = {
  'before-headers':'Timed out before HTTP response headers',
  'before-visible-text':'Timed out before the first visible answer text',
  'before-completion':'Timed out before the response completed',
};
export function AcademicEvaluation() {
  const [fixtures,setFixtures]=useState<Fixture[]>([]);
  const [selection,setSelection]=useState('');
  const [results,setResults]=useState<Output[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [baseline,setBaseline]=useState('');
  const [catalog,setCatalog]=useState<Catalog|null>(null);
  const [openAI,setOpenAI]=useState<{configured:boolean;liveApproved:boolean;verifyApproved?:boolean;hybridGeminiConfigured?:boolean;hybridGeminiApproved?:boolean;geminiModels?:string[]}|null>(null);
  const [access,setAccess]=useState<{model:string;available:boolean;http:number|null}[]>([]);
  const [geminiProbe,setGeminiProbe]=useState<{model:string;available:boolean;http:number|null;elapsedMs?:number}[]>([]);
  const [expected,setExpected]=useState('');
  useEffect(()=>{
    const controller = new AbortController();
    void fetch('/api/admin/ai-management/evaluate',{cache:'no-store',signal:controller.signal})
      .then(response=>response.ok?response.json():null)
      .then(data=>{
        if(data?.provider==='openai'){
          setOpenAI({configured:data.configured,liveApproved:data.liveApproved,verifyApproved:Boolean(data.verifyApproved),
            hybridGeminiConfigured:Boolean(data.hybridGeminiConfigured),hybridGeminiApproved:Boolean(data.hybridGeminiApproved),
            geminiModels:Array.isArray(data.geminiModels)?data.geminiModels:[]});
          setFixtures(data.fixtures??[]);setSelection(data.fixtures?.[0]?.id??'');
        }
        else if(data?.fixtures?.length){setFixtures(data.fixtures);setSelection(data.fixtures[0].id);setBaseline(data.baseline);}
      })
      .catch(()=>{});
    return ()=>controller.abort();
  },[]);
  if(!fixtures.length&&!openAI)return null;
  const fixture=fixtures.find(item=>item.id===selection);
  async function run(mode?:'flash-transport'|'model-catalog'|'gemini-hybrid-probe'|'candidate'|'academic-suite'|'openai-models'|'openai-benchmark'|'openai-verify',model?:string){
    setBusy(true);setError('');setResults([]);setExpected('');
    if(mode==='model-catalog')setCatalog(null);
    if(mode==='gemini-hybrid-probe')setGeminiProbe([]);
    try {
      const response=await fetch('/api/admin/ai-management/evaluate',{
        method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fixture:selection,mode,model}),
      });
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'Academic comparison failed.');
      if(mode==='model-catalog')setCatalog(result.catalog);
      else if(mode==='gemini-hybrid-probe')setGeminiProbe(result.models??[]);
      else if(mode==='openai-models')setAccess(result.models);
      else {setResults(result.outputs);setExpected(result.expected??'');}
    }catch(problem){setError(problem instanceof Error?problem.message:'Academic comparison failed.');}
    finally{setBusy(false);}
  }
  return <details className="rounded-lg border border-[var(--line)] p-3 text-sm">
    <summary className="cursor-pointer font-semibold">Synthetic academic comparisons</summary>
    {openAI?<div className="space-y-2">
      <div role="status" className="space-y-0.5 text-xs text-[var(--text-2)]">
        <p>{openAI.configured?'Staging OpenAI key configured.':'Staging OpenAI key required.'}</p>
        <p>{openAI.verifyApproved?'Live dual-model test authorized (LOCKDIN_OPENAI_LIVE_APPROVED=true).':'Live dual-model test disabled (requires LOCKDIN_OPENAI_LIVE_APPROVED=true).'}</p>
        <p>{openAI.liveApproved?'Academic benchmark fixture authorized.':'Academic benchmark fixture disabled (requires LOCKDIN_OPENAI_ACADEMIC_RUN=luna-pdf-retest-20261118).'}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy||!openAI.configured} className="rounded-lg border border-[var(--line)] px-3 py-2 disabled:opacity-50" onClick={()=>void run('openai-models')}>
          Verify model access
        </button>
        <button disabled={busy||!openAI.configured||!openAI.verifyApproved} className="rounded-lg border border-[var(--accent)] px-3 py-2 text-[var(--accent-text)] disabled:opacity-50" onClick={()=>void run('openai-verify')}>
          {busy?'Testing OpenAI models…':'Test both OpenAI models (gpt-6-luna & gpt-6.1-terra)'}
        </button>
      </div>
      {access.map(item=><p key={item.model}>{item.model} · HTTP {item.http??'unavailable'}</p>)}
      <div className="flex flex-wrap gap-2">
        <select value={selection} onChange={event=>{setSelection(event.target.value);setResults([]);setExpected('');}} aria-label="Benchmark fixture">
          {fixtures.map(item=><option key={item.id} value={item.id}>{item.task}</option>)}
        </select>
        <button disabled={busy||!openAI.configured||!openAI.liveApproved||!fixture?.model}
          className="rounded-lg border border-[var(--line)] px-3 py-2 disabled:opacity-50"
          onClick={()=>void run('openai-benchmark',fixture?.model)}>Run approved fixture</button>
      </div>
      {fixture&&<p>Request ceiling ₹{fixture.ceiling?.toFixed(2)} · {fixture.expected}</p>}
      <div className="mt-3 border-t border-[var(--line)] pt-3 space-y-2">
        <div role="status" className="space-y-0.5 text-xs text-[var(--text-2)]">
          <p>{openAI.hybridGeminiConfigured ? 'Gemini API key configured.' : 'Gemini API key missing.'} · {openAI.hybridGeminiApproved ? 'Hybrid Student Pool enabled (LOCKDIN_GEMINI_STUDENT_HYBRID_APPROVED=true).' : 'Hybrid Student Pool disabled (LOCKDIN_GEMINI_STUDENT_HYBRID_APPROVED!=true).'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={busy||!openAI.hybridGeminiConfigured} className="rounded-lg border border-[var(--line)] px-3 py-2 disabled:opacity-50" onClick={()=>void run('model-catalog')}>
            Check Gemini connection and model list
          </button>
          <button disabled={busy||!openAI.hybridGeminiConfigured} className="rounded-lg border border-[var(--accent)] px-3 py-2 text-[var(--accent-text)] disabled:opacity-50" onClick={()=>void run('gemini-hybrid-probe')}>
            {busy?'Probing Gemini models…':'Probe 4 Hybrid Gemini models'}
          </button>
        </div>
        {geminiProbe.map(item=><p key={item.model} className="text-xs text-[var(--text-2)]">{item.model} · HTTP {item.http??'unavailable'}{item.elapsedMs!=null?` · ${item.elapsedMs} ms`:''}</p>)}
        {catalog&&<p className="mt-1 text-xs text-[var(--text-2)]" role="status">
          Model catalog HTTP {catalog.http??'unavailable'}
          {catalog.listed.length>0 ? ' · '+catalog.listed.join(', ') : ''}
          {catalog.http===200&&!catalog.complete ? ' · partial list' : ''}
        </p>}
      </div>
    </div>:<>
    {baseline&&<p className="mt-2">Configured default model {baseline}</p>}
    <label className="mt-3 flex flex-wrap items-center gap-2">Fixture
      <select disabled={busy} value={selection} className="rounded-lg bg-[var(--bg)] p-2" onChange={event=>{setSelection(event.target.value);setResults([]);setError('');}}>
        {fixtures.map(item=><option key={item.id} value={item.id}>{item.id.replaceAll('-',' ')}</option>)}
      </select>
    </label>
    <p className="my-2">Expected result: {fixture?.expected}</p>
    <button disabled={busy} className="rounded-lg border border-[var(--accent)] px-3 py-2 disabled:opacity-50" onClick={()=>void run()}>
      {busy?'Comparing models…':'Compare both models'}
    </button>
    <button disabled={busy} className="ml-2 rounded-lg border border-[var(--line)] px-3 py-2 disabled:opacity-50" onClick={()=>void run('flash-transport')}>
      Compare Flash streaming and non-streaming
    </button>
    <div className="mt-2 flex flex-wrap gap-2">
      <button disabled={busy} className="rounded-lg border border-[var(--line)] px-3 py-2 disabled:opacity-50" onClick={()=>void run('model-catalog')}>
        Check Gemini connection and model list
      </button>
      <button disabled={busy} className="rounded-lg border border-[var(--line)] px-3 py-2 disabled:opacity-50" onClick={()=>void run('candidate')}>
        Test Gemini 3.6 Flash once
      </button>
      <button disabled={busy} className="rounded-lg border border-[var(--line)] px-3 py-2 disabled:opacity-50" onClick={()=>void run('academic-suite','gemini-3.6-flash')}>
        Academic suite · 3.6 Flash
      </button>
      <button disabled={busy} className="rounded-lg border border-[var(--line)] px-3 py-2 disabled:opacity-50" onClick={()=>void run('academic-suite','gemini-3.5-flash-lite')}>
        Academic suite · 3.5 Flash-Lite
      </button>
    </div>
    {catalog&&<p className="mt-2" role="status">
      Model catalog HTTP {catalog.http??'unavailable'}
      {catalog.listed.length>0 ? ' · '+catalog.listed.join(', ') : ''}
      {catalog.http===200&&!catalog.complete ? ' · partial list' : ''}
    </p>}
    </>}
    {expected&&<p className="mt-2">Expected result: {expected}</p>}
    {results.some(item=>item.transport&&!item.suite)&&<p className="mt-2">Fixed accounting check. Expected ending cash ₹740 and zero change in total assets.</p>}
    {error&&<p role="alert" className="mt-2 text-red-300">{error}</p>}
    <div aria-live="polite" className="mt-3 grid gap-2 lg:grid-cols-2">
      {results.map(item=><div className="min-w-0 rounded-lg bg-[var(--bg)] p-3" key={item.model+(item.transport??'')}>
        <h3 className="font-semibold">{item.model}{item.transport==='stream'?' · Streaming':item.transport==='unary'?' · Non-streaming':''}</h3>
        {item.probe&&<p>Model lookup HTTP {item.probe.http??'unavailable'} · {item.probe.elapsedMs} ms</p>}
        <p>{!item.available?'Model unavailable to the configured key.':item.diagnostics?.timeoutPhase
          ? timeoutLabels[item.diagnostics.timeoutPhase] ?? item.error
          : item.error??(item.formatValid?'Valid JSON. Check against the answer key.':'Invalid JSON')}{item.providerCode?' · '+item.providerCode:''}{item.firstMs!=null?' · '+item.firstMs+' ms to response':''}</p>
        {item.diagnostics&&<div className="mt-1 text-[var(--text-2)]">
          <p>{item.diagnostics.latency} ms total · HTTP {item.diagnostics.http??'unavailable'}
            {item.diagnostics.headersMs!=null?' · headers at '+item.diagnostics.headersMs+' ms':''}
            {item.diagnostics.firstEventMs!=null?' · first '+(item.transport==='unary'?'JSON response':'stream event')+' at '+item.diagnostics.firstEventMs+' ms':''}
            {item.diagnostics.networkCode?' · '+item.diagnostics.networkCode:''}
            {item.diagnostics.finishReason?' · '+item.diagnostics.finishReason:''}</p>
          <p>{item.diagnostics.usage
            ? item.diagnostics.usage.total+' confirmed tokens · '+item.diagnostics.usage.input+' input · '+item.diagnostics.usage.visible+' visible · '+(item.diagnostics.usage.thinking??0)+' thinking'
            : 'Actual provider token usage unavailable'}</p>
          {item.diagnostics.usage?.cached!=null&&<p>{item.diagnostics.usage.cached} cached input tokens</p>}
          {item.diagnostics.costInr!=null&&<p>Estimated standard-rate cost ₹{Number(item.diagnostics.costInr).toFixed(4)}</p>}
        </div>}
        {item.score?.missingSections.length ? <p className="mt-1">
          Unexpected response structure. Missing required sections: {item.score.missingSections.join(', ')}. Review the answer content separately.
        </p> : item.score&&<p className="mt-1">
          {item.score.passed}/{item.score.total} automated checks passed. Review explanations and evidence separately.
          {item.score.passed<item.score.total?' Failed checks: '+Object.keys(item.score.checks).filter(key=>!item.score?.checks[key]).join(', '):''}
        </p>}
        {item.score?.awardedMarks!=null&&<p>Server total {item.score.awardedMarks}/15</p>}
        {item.response&&<pre className="mt-2 whitespace-pre-wrap break-words">{item.response}</pre>}
      </div>)}
    </div>
  </details>;
}
