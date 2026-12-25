'use client';

import { AcademicEvaluation } from '@/components/ai/AcademicEvaluation';
import { AdminActivitySection } from '@/components/admin/AdminActivitySection';
import { StudentAllowance, type Allowance } from '@/components/ai/StudentAllowance';
import { useEffect, useState, type ReactNode } from 'react';
import { features, geminiModels, models, openAIModels, tasks, tiers, type GatewayConfig, type Model, type Rule, type Task, type TaskSetting } from '@/lib/ai/config';
import { contribution } from '@/lib/ai/contribution.mjs';

type Row = Record<string, string|number|boolean|null>;
type Report = {
  config: GatewayConfig;
  totals: Record<string, unknown> & { groups:Row[]; studentUsage:Row[]; recent:Row[] };
  pricing:Row[]; audit:Row[]; studentUsage: { tier:string; resetAt:string; usage:Record<string,number>; targets:Record<string,number>; spentInr?:number; spendCapInr?:number }|null;
  enforcementApproved:boolean;
  studentAIEligibility:{eligible:boolean;canVerify:boolean;verifiedAt:string|null}|null;
  adultEligibilityConfigured:boolean;
  provider:'openai'|'gemini';
  student:string|null;
  allowance:Allowance|null;
  finance:{plans:Row[];isTestMode:boolean;subsidyInr:number;inrToday:number;inrMonth:number;timeouts:number}|null;
};
const sections = ['Overview','Model routing','Budget policies','Student usage','Activity and cost','Contribution','Pricing','Safety'] as const;
const box = 'min-w-0 space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4';
const input = 'w-full min-w-0 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2 text-sm';
const button = 'rounded-lg border border-[var(--line)] px-3 py-2 text-sm hover:border-[var(--accent)] disabled:opacity-50';
const primary = 'rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50';
const number = (value:unknown) => Number(value) || 0;
const usd = (value: unknown) => value == null ? 'Unavailable' : '$' + number(value).toFixed(4);
const date = (value:string) => new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});

function Field({label, children}:{label:string;children:ReactNode}) {
  return <label className="grid gap-1 text-sm">{label}{children}</label>;
}
function Table({rows, columns}:{rows:Row[];columns:string[]}) {
  if (!rows.length) return <p className="text-sm text-[var(--text-2)]">No records in this period.</p>;
  return <div className="overflow-x-auto"><table className="w-full border-collapse text-left text-sm">
    <thead><tr>{columns.map(name=><th key={name} className="border-b border-[var(--line)] p-2 font-medium">{name.replaceAll('_',' ')}</th>)}</tr></thead>
    <tbody>{rows.map((row,index)=><tr key={index} className="border-b border-[var(--line)]">
      {columns.map(name=><td key={name} className="whitespace-nowrap p-2">{name==='standard_usd'||name==='usd'?usd(row[name]):String(row[name] ?? '—')}</td>)}
    </tr>)}</tbody>
  </table></div>;
}

async function fetchReport(id='', signal?:AbortSignal):Promise<Report> {
  const response=await fetch('/api/admin/ai-management'+(id?'?student='+encodeURIComponent(id):''),{cache:'no-store',signal});
  const report=await response.json();
  if(!response.ok) throw new Error(report.error||'AI Management could not load.');
  return report;
}

export default function AIManagement() {
  const [tab,setTab]=useState<typeof sections[number]>('Overview');
  const [data,setData]=useState<Report>();
  const [draft,setDraft]=useState<GatewayConfig>();
  const [student,setStudent]=useState('');
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [tax,setTax]=useState('');
  const [operationsCost,setOperationsCost]=useState('');

  async function load(id='') {
    const report=await fetchReport(id);
    setData(report); setDraft(report.config);
  }
  useEffect(()=>{
    const controller=new AbortController();
    void fetchReport('',controller.signal).then(report=>{setData(report);setDraft(report.config);})
      .catch(reason=>{if(!controller.signal.aborted)setError(reason.message);});
    return ()=>controller.abort();
  },[]);
  async function save(payload:object, studentId?:string) {
    const action='action' in payload ? payload.action : undefined;
    const confirmation=action==='adult-ai-access'
      ? ('eligible' in payload && payload.eligible===true
        ? 'Confirm that an authorized external check verified this approved student as 18+? No DOB or identity document will be stored.'
        : 'Revoke this student’s adult-only AI access?')
      : studentId?'Apply this allowance change for the selected student?':'Apply this change to AI Management? It may affect all students.';
    if(!confirm(confirmation)) return;
    setBusy(true);setError('');setMessage('');
    try {
      const response=await fetch('/api/admin/ai-management',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...payload,confirm:true})});
      const body=await response.json();
      if(!response.ok) throw new Error(body.error||'Changes could not be saved.');
      await load(studentId);
      setMessage('Saved and recorded in the audit log.');
    } catch(reason) {setError(reason instanceof Error?reason.message:'Changes could not be saved.');}
    finally {setBusy(false);}
  }
  function task(name:Task, change:TaskSetting) {
    setDraft(current=>current&&({...current,tasks:{...current.tasks,[name]:{...current.tasks[name],...change}}}));
  }
  function rule(index:number, change:Partial<Rule>) {
    setDraft(current=>current&&({...current,rules:current.rules.map((item,i)=>index===i?{...item,...change}:item)}));
  }

  return <main className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
    <h1 className="text-2xl font-bold">AI Management</h1>
    <nav aria-label="AI Management" className="flex flex-wrap gap-2">{sections.map(name=><button key={name}
      className={button+(tab===name?' text-[var(--accent-text)]':'')} aria-pressed={tab===name} onClick={()=>setTab(name)}>{name}</button>)}</nav>
    {error&&<p role="alert" className="text-red-300">{error}</p>}
    {message&&<p role="status" className="text-[var(--accent-text)]">{message}</p>}
    {!data&&!error&&<p role="status">Loading AI controls…</p>}
    {data&&draft&&<>
      {tab==='Overview'&&<div className="space-y-6">
        <AdminActivitySection
          title="AI Management Overview"
          subtitle="Clear daily activity, cost in INR, monthly budget status, and plain-English insights."
        />
        <details className={box}>
          <summary className="cursor-pointer font-semibold text-sm text-[var(--accent-text)]">Show technical details</summary>
          <div className="mt-4 space-y-3">
            <h2 className="font-semibold">{data.config.enforce&&data.enforcementApproved?'Quota enforcement':'AI spending'}</h2>
            <div className="grid gap-3 sm:grid-cols-3">{Object.entries({
              'AI requests made today':data.totals.todayCalls,'AI requests made this month':data.totals.monthCalls,'Active AI students':data.totals.students,
              'Input tokens':data.totals.input,'Billed output tokens':data.totals.billedOutput,'Estimated usage calls':data.totals.estimatedCalls,
              'Standard-rate estimate':usd(data.totals.standardUsd),'Configured-tier estimate':usd(data.totals.accountEstimateUsd),
              'Confirmed billed cost':usd(data.totals.confirmedUsd),'Standard-rate INR':data.totals.standardInr==null?'Set exchange rate':'₹'+number(data.totals.standardInr).toFixed(2),
              'Average standard-rate cost per active student':number(data.totals.students)?usd(number(data.totals.standardUsd)/number(data.totals.students)):'—',
              'Failed calls':data.totals.failed,'Fallback calls':data.totals.fallbacks,'Over target in spending check':data.totals.shadowExceeded,
              ...(data.finance&&draft.paidControls?{'OpenAI estimated INR today':data.finance.inrToday,
                'OpenAI estimated INR this month':data.finance.inrMonth,'OpenAI timeouts this month':data.finance.timeouts,
              }:{}),
            }).map(([label,value])=><div key={label} className="rounded-lg bg-[var(--bg)] p-3"><p className="text-xs text-[var(--text-2)]">{label}</p><p className="font-mono text-sm">{String(value??'—')}</p></div>)}</div>
            {data.config.rules.filter(item=>!item.scope&&!item.feature&&!item.model&&item.window==='month'&&item.usd).map(item=>{
              const percent=Math.round(100*number(data.totals.standardUsd)/item.usd!);
              return <p key="monthly" role="status">Monthly budget used {percent}%{data.config.thresholds.some(t=>t<=percent)?' · Warning threshold reached':''}.</p>;
            })}
          </div>
        </details>
      </div>}
      {tab==='Model routing'&&<section className={box}>
        <AcademicEvaluation />
        <p className="text-sm text-[var(--text-2)]">Leave a model at Baseline until it passes the academic evaluation for that task.</p>
        {tasks.map(name=>{const value=draft.tasks[name]||{};return <article key={name} className="space-y-2 border-t border-[var(--line)] py-3">
          <h2 className="text-sm font-semibold">{name.replaceAll('-',' ')}</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="Primary model"><select className={input} value={value.model||''} onChange={e=>task(name,{model:(e.target.value||undefined) as Model|undefined})}>
              <option value="">Baseline</option>{(data.provider==='openai'?openAIModels:geminiModels).map(model=><option key={model}>{model}</option>)}
            </select></Field>
            {data.provider!=='openai'&&<Field label="Fallback model"><select className={input} value={value.fallback===false?'off':value.fallback||''}
              onChange={e=>task(name,{fallback:e.target.value==='off'?false:(e.target.value||undefined) as Model|undefined})}>
              <option value="">Baseline</option><option value="off">Off</option>{models.map(model=><option key={model}>{model}</option>)}
            </select></Field>}
            <Field label="Reasoning effort"><select className={input} value={value.thinking||''} onChange={e=>task(name,{thinking:(e.target.value||undefined) as TaskSetting['thinking']})}>
              <option value="">Baseline</option><option>LOW</option><option>MEDIUM</option><option>HIGH</option></select></Field>
            <Field label="Output token cap"><input className={input} type="number" min={64} max={32000} value={value.maxOutput??''} onChange={e=>task(name,{maxOutput:e.target.value?Number(e.target.value):undefined})}/></Field>
            <Field label="Timeout in milliseconds"><input className={input} type="number" min={1000} max={90000} value={value.timeoutMs??''} onChange={e=>task(name,{timeoutMs:e.target.value?Number(e.target.value):undefined})}/></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.enabled!==false} onChange={e=>task(name,{enabled:e.target.checked})}/>Task enabled</label>
            {data.provider!=='openai'&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.allowHigherCostFallback===true} onChange={e=>task(name,{allowHigherCostFallback:e.target.checked})}/>Allow higher-cost fallback</label>}
          </div>
        </article>;})}
      </section>}
      {tab==='Budget policies'&&<section className={box}>
        {draft.paidControls&&<div className="max-w-md space-y-2">
          <Field label="AI limit per student per month (₹)">
            <input className={input} type="number" min={0} max={1000} step="0.01" value={draft.paidControls.premiumInr}
              onChange={event=>setDraft({...draft,paidControls:{...draft.paidControls!,premiumInr:Number(event.target.value)}})}/>
          </Field>
          <p className="text-sm text-[var(--text-2)]">Everything a student does with AI counts here, on every model that costs you money. The change applies straight away. To give one student more or less, use the Student usage tab.</p>
          <Field label="AI Tutor doubts per student per month (₹)">
            <input className={input} type="number" min={0} max={1000} step="0.01" value={draft.paidControls.tutorInr??5}
              onChange={event=>setDraft({...draft,paidControls:{...draft.paidControls!,tutorInr:Number(event.target.value)}})}/>
          </Field>
          <p className="text-sm text-[var(--text-2)]">This is part of the limit above, not extra. Lessons, quizzes and already-answered doubts stay free after it runs out.</p>
          <Field label="Google voice: characters per month, all together">
            <input className={input} type="number" min={0} max={950000} step={10000} value={draft.paidControls.googleChars??950000}
              onChange={event=>setDraft({...draft,paidControls:{...draft.paidControls!,googleChars:Number(event.target.value)}})}/>
          </Field>
          <p className="text-sm text-[var(--text-2)]">Google charges you after 10,00,000, so 9,50,000 is the highest number allowed here. After this, Lockie uses the DeepInfra voice.</p>
          <Field label="Google voice: how many of those doubts may use">
            <input className={input} type="number" min={0} max={950000} step={10000} value={draft.paidControls.googleDoubtChars??250000}
              onChange={event=>setDraft({...draft,paidControls:{...draft.paidControls!,googleDoubtChars:Number(event.target.value)}})}/>
          </Field>
          <p className="text-sm text-[var(--text-2)]">The rest is kept for new chapters.</p>
          <Field label="DeepInfra credit you have added so far, in total ($)">
            <input className={input} type="number" min={0} max={100000} step="0.01" value={draft.paidControls.voiceCreditUsd??0}
              onChange={event=>setDraft({...draft,paidControls:{...draft.paidControls!,voiceCreditUsd:Number(event.target.value)}})}/>
          </Field>
          <p className="text-sm text-[var(--text-2)]">Only used to warn you before it runs out. Add to this number each time you top up.</p>
        </div>}
        <details open={data.provider!=='openai'}>
        <summary className="cursor-pointer text-sm font-semibold">{data.provider==='openai'?'Spending watch rules (reports only, these never stop a student)':'Usage rules'}</summary>
        <div className="mt-3 space-y-3">
        <p className="text-sm text-[var(--text-2)]">Blank scope means global. Cost targets use estimated standard rates.</p>
        {draft.rules.map((item,index)=><article className="grid gap-2 border-t border-[var(--line)] pt-3 sm:grid-cols-3" key={index}>
          <Field label="Scope"><select className={input} value={item.scope||''} onChange={e=>rule(index,{scope:(e.target.value||undefined) as Rule['scope']})}><option value="">Global</option>{tiers.map(t=><option key={t}>{t}</option>)}</select></Field>
          <Field label="Feature"><select className={input} value={item.feature||''} onChange={e=>rule(index,{feature:(e.target.value||undefined) as Rule['feature']})}><option value="">All features</option>{features.map(t=><option key={t}>{t}</option>)}</select></Field>
          <Field label="Model"><select className={input} value={item.model||''} onChange={e=>rule(index,{model:(e.target.value||undefined) as Rule['model']})}><option value="">All models</option>{models.map(t=><option key={t}>{t}</option>)}</select></Field>
          <Field label="Window"><select className={input} value={item.window} onChange={e=>rule(index,{window:e.target.value as Rule['window']})}>{['minute','hour','day','month','campaign'].map(t=><option key={t}>{t}</option>)}</select></Field>
          {(['operations','attempts','input','output','usd'] as const).map(field=><Field key={field} label={field==='usd'?'Standard-rate USD':field}>
            <input className={input} min={0} type="number" step={field==='usd'?'any':1} value={item[field]??''} onChange={e=>rule(index,{[field]:e.target.value?Number(e.target.value):undefined})}/>
          </Field>)}
          <button className={button} onClick={()=>setDraft({...draft,rules:draft.rules.filter((_,i)=>i!==index)})}>Remove policy</button>
        </article>)}
        <button className={button} onClick={()=>setDraft({...draft,rules:[...draft.rules,{window:'day'}]})}>Add policy</button>
        </div></details>
      </section>}
      {tab==='Student usage'&&<section className={box}>
        <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();void load(student.trim()).catch(reason=>setError(reason.message));}}>
          <Field label="Student UUID"><input className={input} value={student} onChange={e=>setStudent(e.target.value)}/></Field>
          <button className={button}>Search</button><button className={button} type="button" onClick={()=>{setStudent('');void load().catch(reason=>setError(reason.message));}}>Clear</button>
        </form>
        {student&&student===data.student&&<section className="space-y-2 rounded-lg border border-[var(--line)] p-3" aria-label="Adult-only AI eligibility">
          <h2 className="font-semibold">Adult-only AI access</h2>
          {!data.adultEligibilityConfigured
            ? <p className="text-sm text-[var(--text-2)]">Verification controls are unavailable until the staging eligibility migration is applied. Student AI remains blocked by the server.</p>
            : !data.studentAIEligibility
              ? <p className="text-sm text-[var(--text-2)]">No student profile was found for this UUID.</p>
              : <>
                <p className="text-sm text-[var(--text-2)]">{data.studentAIEligibility.eligible
                  ? `Verified for adult-only AI since ${date(data.studentAIEligibility.verifiedAt!)}`
                  : data.studentAIEligibility.canVerify?'Not verified. Student AI access is blocked.':'Only approved student accounts can be verified.'}</p>
                <div className="flex flex-wrap gap-2">
                  <button className={button} disabled={busy||!data.studentAIEligibility.canVerify||data.studentAIEligibility.eligible}
                    onClick={()=>void save({action:'adult-ai-access',student:data.student,eligible:true},data.student!)}>
                    Verify adult AI access
                  </button>
                  <button className={button} disabled={busy||!data.studentAIEligibility.eligible}
                    onClick={()=>void save({action:'adult-ai-access',student:data.student,eligible:false},data.student!)}>
                    Revoke adult AI access
                  </button>
                </div>
              </>}
        </section>}
        {data.studentUsage&&<p className="text-sm">{data.studentUsage.tier} · resets {date(data.studentUsage.resetAt)} IST · {typeof data.studentUsage.spendCapInr==='number'
          ? `₹${number(data.studentUsage.spentInr).toFixed(2)} of ₹${data.studentUsage.spendCapInr.toFixed(2)} used`
          : Object.entries(data.studentUsage.targets).map(([feature,target])=>feature+' '+(data.studentUsage!.usage[feature]??0)+'/'+target).join(' · ')}</p>}
        {data.provider==='openai'&&data.student&&data.student===student.trim().toLowerCase()&&(data.allowance
          ? <StudentAllowance key={data.student+JSON.stringify(data.allowance.override)} allowance={data.allowance} busy={busy}
              onSave={allowance=>void save({action:'student-allowance',student:data.student,allowance},data.student!)} />
          : <p className="text-sm">This student has no active AI allowance period.</p>)}
        <Table rows={data.totals.studentUsage} columns={['student_id','calls','input','output','usd','last_used']}/>
      </section>}
      {tab==='Activity and cost'&&<>
        <section className={box}><h2 className="font-semibold">Daily estimates by model and feature</h2><Table rows={data.totals.groups} columns={['usage_day','model','feature','calls','usd','inr']}/></section>
        <section className={box}><h2 className="font-semibold">Recent provider attempts</h2><Table rows={data.totals.recent} columns={['created_at','task','model','kind','status','http_status','input_tokens','visible_tokens','thinking_tokens','cached_tokens','exact_usage','standard_usd']}/></section>
      </>}
      {tab==='Contribution'&&<section className={box}>
        <h2 className="font-semibold">Estimated monthly contribution by plan</h2>
        <p className="text-sm text-[var(--text-2)]">Staging receipts are Test Mode data. Margin estimates require a tax rate, allocated operating costs, and recorded fees for the plan.</p>
        {data.finance&&<>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Applicable indirect tax (%)"><input className={input} type="number" min={0} max={100} step="0.01" value={tax} onChange={e=>setTax(e.target.value)}/></Field>
            <Field label="Monthly allocated operating costs (INR)"><input className={input} type="number" min={0} step="0.01" value={operationsCost} onChange={e=>setOperationsCost(e.target.value)}/></Field>
          </div>
          <Table rows={data.finance.plans.map(row=>{
            const gross=number(row.revenue_before_tax_inr);
            const all=data.finance!.plans.reduce((sum,item)=>sum+number(item.revenue_before_tax_inr),0);
            const share=all>0?gross/all:0;
            const estimate=tax!==''&&operationsCost!==''&&Number(tax)<=100&&number(row.missing_fees)===0
              ? contribution({gross,taxRate:Number(tax)/100,fees:number(row.recorded_fees_inr),ai:number(row.inference_inr),
                other:Number(operationsCost)*share,subsidy:data.finance!.subsidyInr*share}):null;
            return {...row,estimated_contribution_inr:estimate?.contribution.toFixed(2)??null,
              estimated_margin:estimate?.margin==null?null:(estimate.margin*100).toFixed(1)+'%'};
          })} columns={['plan','gross_allocated_inr','revenue_before_tax_inr','recorded_fees_inr','missing_fees','inference_inr','estimated_contribution_inr','estimated_margin']}/>
          <p className="text-sm">Trial and grant subsidy ₹{data.finance.subsidyInr.toFixed(2)}</p>
        </>}
      </section>}
      {tab==='Pricing'&&<section className={box}>
        <Table rows={data.pricing} columns={['model','effective_at','input_rate','output_rate','cached_rate','verified_on','source']}/>
        <form className="grid gap-2 sm:grid-cols-3" onSubmit={e=>{
          e.preventDefault();const f=new FormData(e.currentTarget);const time=f.get('effective');
          void save({action:'pricing',model:f.get('model'),effectiveAt:time?new Date(String(time)+':00+05:30').toISOString():'',
            input:Number(f.get('input')),output:Number(f.get('output')),cached:Number(f.get('cached')),source:f.get('source')});
        }}>
          <Field label="Model"><select className={input} name="model">{models.map(t=><option key={t}>{t}</option>)}</select></Field>
          <Field label="Effective time (IST)"><input className={input} type="datetime-local" name="effective" required/></Field>
          {['input','output','cached'].map(name=><Field key={name} label={name+' USD per million'}><input className={input} type="number" min={0} step="any" name={name} required/></Field>)}
          <Field label="Official pricing URL"><input className={input} type="url" name="source" defaultValue="https://ai.google.dev/gemini-api/docs/pricing" required/></Field>
          <button className={button} disabled={busy}>Save future prices</button>
        </form>
      </section>}
      {tab==='Safety'&&<section className={box}>
        <div className="flex flex-wrap gap-4 text-sm">
          <label><input type="checkbox" checked={draft.pause} onChange={e=>setDraft({...draft,pause:e.target.checked})}/> Emergency pause</label>
          <label><input type="checkbox" checked={draft.fallback} onChange={e=>setDraft({...draft,fallback:e.target.checked})}/> Allow fallback</label>
          <label><input type="checkbox" disabled={!data.enforcementApproved} checked={draft.enforce} onChange={e=>setDraft({...draft,enforce:e.target.checked})}/> Enforce approved quotas</label>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">{models.map(model=><label key={model}>
          <input type="checkbox" checked={!draft.disabledModels.includes(model)}
            onChange={e=>setDraft({...draft,disabledModels:e.target.checked?draft.disabledModels.filter(item=>item!==model):[...draft.disabledModels,model]})}/> {model} enabled
        </label>)}</div>
        <p className="text-sm">Active provider reservations {String(data.totals.reservations)} · Expired dispatched estimates {String(data.totals.expiredDispatched)}</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {(['maxConcurrent','maxInput','maxOutput'] as const).map(key=><Field key={key} label={{maxConcurrent:'Concurrent provider calls',maxInput:'Maximum estimated input tokens',maxOutput:'Maximum output tokens'}[key]}>
            <input className={input} type="number" min={1} value={draft[key]} onChange={e=>setDraft({...draft,[key]:Number(e.target.value)})}/>
          </Field>)}
          <Field label="Gemini key (paid calls count in the student limit)"><select className={input} value={draft.tier} onChange={e=>setDraft({...draft,tier:e.target.value as GatewayConfig['tier']})}><option value="unverified">Unverified</option><option value="free">Free key, costs ₹0</option><option value="paid">Paid key, billing is on</option></select></Field>
          <Field label="INR per USD"><input className={input} type="number" min={1} step="any" value={draft.fx??''} onChange={e=>setDraft({...draft,fx:e.target.value?Number(e.target.value):null})}/></Field>
          <Field label="FX verification date"><input className={input} type="date" value={draft.fxAt??''} onChange={e=>setDraft({...draft,fxAt:e.target.value||null})}/></Field>
          <Field label="Warning thresholds (%)"><input className={input} value={draft.thresholds.join(',')} onChange={e=>setDraft({...draft,thresholds:e.target.value.split(',').map(Number)})}/></Field>
        </div>
        <Table rows={data.audit} columns={['created_at','actor','action']}/>
      </section>}
      {['Model routing','Budget policies','Safety'].includes(tab)&&<button className={primary} disabled={busy} onClick={()=>void save({action:'settings',settings:draft})}>Save AI settings</button>}
    </>}
  </main>;
}
