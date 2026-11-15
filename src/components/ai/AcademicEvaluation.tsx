'use client';

import { useEffect,useState } from 'react';

type Fixture = {id:string; task:string; expected:string};
type Output = {model:string;available:boolean;formatValid?:boolean;firstMs?:number;response?:string;error?:string};
export function AcademicEvaluation() {
  const [fixtures,setFixtures]=useState<Fixture[]>([]);
  const [selection,setSelection]=useState('');
  const [results,setResults]=useState<Output[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    void fetch('/api/admin/ai-management/evaluate',{cache:'no-store',signal:controller.signal})
      .then(response=>response.ok?response.json():null)
      .then(data=>{if(data?.fixtures?.length){setFixtures(data.fixtures);setSelection(data.fixtures[0].id);}})
      .catch(()=>{});
    return ()=>controller.abort();
  },[]);
  if(!fixtures.length)return null;
  const fixture=fixtures.find(item=>item.id===selection);
  async function run(){
    setBusy(true);setError('');setResults([]);
    try {
      const response=await fetch('/api/admin/ai-management/evaluate',{
        method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fixture:selection}),
      });
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'Academic comparison failed.');
      setResults(result.outputs);
    }catch(problem){setError(problem instanceof Error?problem.message:'Academic comparison failed.');}
    finally{setBusy(false);}
  }
  return <details className="rounded-lg border border-[#343640] p-3 text-sm">
    <summary className="cursor-pointer font-semibold">Synthetic academic comparisons</summary>
    <label className="mt-3 flex flex-wrap items-center gap-2">Fixture
      <select disabled={busy} value={selection} className="rounded-lg bg-[#111218] p-2" onChange={event=>{setSelection(event.target.value);setResults([]);setError('');}}>
        {fixtures.map(item=><option key={item.id} value={item.id}>{item.id.replaceAll('-',' ')}</option>)}
      </select>
    </label>
    <p className="my-2">Expected result: {fixture?.expected}</p>
    <button disabled={busy} className="rounded-lg border border-[#B6F36A] px-3 py-2 disabled:opacity-50" onClick={()=>void run()}>
      {busy?'Comparing models…':'Compare both models'}
    </button>
    {error&&<p role="alert" className="mt-2 text-red-300">{error}</p>}
    <div aria-live="polite" className="mt-3 grid gap-2 lg:grid-cols-2">
      {results.map(item=><div className="min-w-0 rounded-lg bg-[#111218] p-3" key={item.model}>
        <h3 className="font-semibold">{item.model}</h3>
        <p>{!item.available?'Model unavailable to the configured key.':item.error??(item.formatValid?'Valid JSON':'Invalid JSON')}{item.firstMs!=null?' · '+item.firstMs+'ms to first response':''}</p>
        {item.response&&<pre className="mt-2 whitespace-pre-wrap break-words">{item.response}</pre>}
      </div>)}
    </div>
  </details>;
}
