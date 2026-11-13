export type Notice = { id:string; title:string; body:string; category:string; destination:string|null; sent_at:string };
export type InboxItem = { key:string; kind:string; title:string; description:string; href:string|null; created_at:string; read_at:string|null };
export type Task = { id:string; title:string; description:string; subject_id:string|null; due_date:string|null; priority:'low'|'medium'|'high'; completed:boolean };
export const announcementLinks = [
  ['/dashboard','Dashboard'],['/subjects','Subjects'],['/vault','Vault'],['/arena','Battle Arena'],['/community','Community'],
  ['/quiz','Quiz Arena'],['/doubts','Doubt Drop'],['/study-companion','Study Companion'],
] as const;
export function kolkataDate(date=new Date()) {
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  return ['year','month','day'].map(type=>parts.find(item=>item.type===type)?.value).join('-');
}
