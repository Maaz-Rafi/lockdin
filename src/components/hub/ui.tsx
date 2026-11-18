'use client';
import type { ReactNode } from 'react';

const actionBase = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-semibold leading-none whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B6F36A] disabled:opacity-50';
export const button = `${actionBase} border-[#414354] bg-[#14151b]/70 text-[#F1F2F4] hover:border-[#B6F36A] hover:bg-[#252832]`;
export const primary = `${actionBase} border-transparent bg-[#B6F36A] text-[#13151a] hover:bg-[#C8FC92]`;
export const field = 'w-full min-w-0 rounded-lg border border-[#414354] bg-[#14151b] px-3 py-2 text-sm text-[#F1F2F4]';
export const card = 'rounded-xl border border-[#333643] bg-[#1D1F26] p-4';
export const Label = ({text,children}:{text:string;children:ReactNode}) =>
  <label className="grid gap-1 text-xs text-[#BFC0CC]"><span>{text}</span>{children}</label>;
export const asText = (form:FormData,key:string) => String(form.get(key) ?? '');

export class HubError extends Error {
  constructor(message:string,public status:number) { super(message); }
}
export async function hubFetch<T>(url:string,input?:object,signal?:AbortSignal):Promise<T> {
  const response = await fetch(url,{cache:'no-store',signal,
    ...(input ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)} : {})});
  const data = await response.json().catch(()=>null);
  if (!response.ok || !data) throw new HubError(data?.error || 'Community could not load. Try again.',response.status);
  return data;
}
