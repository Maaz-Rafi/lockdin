'use client';

import { useState } from 'react';

const fields = [
  ['ordinary','Ordinary operations',10000],
  ['grades','Rescue Kit evaluations',10000],
  ['spend_inr','Spending ceiling (INR)',1000],
  ['bonus_credits','Bonus ordinary-operation credits',10000],
  ['bonus_tokens','Bonus tokens',1000000],
] as const;
type Key = typeof fields[number][0];
export type Allowance = {
  expiresAt:string;
  override:Record<Key,number|null>|null;
  usedBonusCredits:number;
  usedBonusTokens:number;
};

export function StudentAllowance({allowance,busy,onSave}:{
  allowance:Allowance; busy:boolean; onSave:(value:object|null)=>void;
}) {
  const [values,setValues]=useState(() => Object.fromEntries(fields.map(([key]) =>
    [key,String(allowance.override?.[key] ?? '')])));
  const expiry=new Date(allowance.expiresAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
  const limit=(key:Key)=>values[key]===''?null:Number(values[key]);
  return <form className="space-y-3 border-t border-[var(--line)] pt-3" onSubmit={event=>{
    event.preventDefault();
    onSave({ordinary:limit('ordinary'),grades:limit('grades'),spendInr:limit('spend_inr'),
      bonusCredits:limit('bonus_credits')??0,bonusTokens:limit('bonus_tokens')??0});
  }}>
    <h2 className="font-semibold">Current-period allowance</h2>
    <p className="text-sm text-[var(--text-2)]">Expires {expiry} IST. Blank base limits use the tier defaults. Shared spending caps still apply.</p>
    <div className="grid gap-2 sm:grid-cols-3">
      {fields.map(([key,label,max])=><label key={key} className="grid gap-1 text-sm">{label}
        <input className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2" type="number"
          min={0} max={max} step={key==='spend_inr'?'0.01':'1'} value={values[key]}
          onChange={event=>setValues({...values,[key]:event.target.value})}/>
      </label>)}
    </div>
    <p className="text-sm">Used in this period · {allowance.usedBonusCredits} credits · {allowance.usedBonusTokens} bonus tokens</p>
    <div className="flex flex-wrap gap-2">
      <button className="rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--on-accent)]" disabled={busy}>Save allowance</button>
      {allowance.override&&<button className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm" type="button"
        disabled={busy} onClick={()=>onSave(null)}>Revoke override and bonuses</button>}
    </div>
  </form>;
}
