/** @param {{state:string;remainingSeconds:number;endsAt:string|null}|null} timer @param {number} serverTimeMs */
export function remainingStudySeconds(timer,serverTimeMs){
  if(!timer)return 0;
  if(timer.state==='paused')return Math.max(0,Number(timer.remainingSeconds)||0);
  if(timer.state!=='running'||!timer.endsAt||!Number.isFinite(serverTimeMs))return 0;
  if(serverTimeMs<=0)return Math.max(0,Number(timer.remainingSeconds)||0);
  const deadline=Date.parse(timer.endsAt);
  if(!Number.isFinite(deadline))return 0;
  return Math.max(0,Math.ceil((deadline-serverTimeMs)/1000));
}
