'use client';

import { useEffect, useState } from 'react';

type Usage = { tier:string; mode:'shadow'|'enforced'|'unavailable'; resetAt:string|null; usage:Record<string,number>; targets:Record<string,number>; spentInr?:number; spendCapInr?:number };
const titles = { study:'Study Companion',rescue:'Mock exam evaluations',quiz:'Quiz Arena',battle:'Battle Arena' } as Record<string,string>;

export function AIUsage() {
  const [data,setData]=useState<Usage|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    const load=()=>void fetch('/api/student/ai-usage',{cache:'no-store',signal:controller.signal})
      .then(response=>response.ok?response.json():null).then(setData).catch(()=>{});
    load();window.addEventListener('focus',load);
    return ()=>{controller.abort();window.removeEventListener('focus',load);};
  },[]);
  if(!data)return null;
  const values=Object.entries(data.targets);
  return <details className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm">
    <summary className="cursor-pointer font-semibold">My AI usage</summary>
    <p className="mt-2 text-[var(--text-2)]">{data.mode==='unavailable'?'Your account has no paid AI allowance in this period.':data.mode==='shadow'
      ?'Preview allowance targets. Existing limits still apply.':'Completed operations count toward your allowance.'}</p>
    {data.spendCapInr!=null&&<p className="mt-1 text-[var(--text-2)]">Estimated inference used ₹{(data.spentInr??0).toFixed(2)} of ₹{data.spendCapInr.toFixed(2)}. Either your operation count or your spending limit can be reached first.</p>}
    {!!values.length&&<ul className="mt-2 space-y-1">{values.map(([feature,target])=><li key={feature}>{feature==='study'&&data.spendCapInr!=null?'Ordinary AI operations':titles[feature]??feature} · {data.usage[feature]??0} used of {target}</li>)}</ul>}
    {!values.length&&<p className="mt-2">Your existing feature allowances apply.</p>}
    {data.resetAt&&!!values.length&&<p className="mt-2">Period ends {new Date(data.resetAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST.</p>}
  </details>;
}
