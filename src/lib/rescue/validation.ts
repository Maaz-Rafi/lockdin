import 'server-only';
import { LearningError } from '@/lib/learning/server';
import { emptyContent, type Answers, type Content, type Paper } from './types';

export const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const invalid = (message: string): never => { throw new LearningError(400,message); };
export function record(value: unknown): Record<string,unknown> {
  if (!value || typeof value!=='object' || Array.isArray(value)) return invalid('Check the submitted fields.');
  return value as Record<string,unknown>;
}
export function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length>max) return invalid('Too many entries or an invalid list.');
  return value;
}
export function id(value: unknown): string {
  if (typeof value!=='string' || !uuidPattern.test(value)) return invalid('Choose a valid record.');
  return value;
}
export function str(value: unknown,max: number,required=false): string {
  if (typeof value!=='string' || value.length>max || (required && !value.trim())) return invalid('A text field is missing or too long.');
  return value.trim();
}
export function int(value: unknown, min: number, max: number): number {
  if (typeof value!=='number'||!Number.isInteger(value)||value<min||value>max) return invalid('A number is outside the allowed range.');
  return value;
}
export function windowOf(input: Record<string,unknown>) {
  const time = (v:unknown) => {
    if (v===null||v===undefined||v==='') return null;
    if (typeof v!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v)||!Number.isFinite(Date.parse(v))) return invalid('Choose a valid date and time.');
    return new Date(v).toISOString();
  };
  const opensAt=time(input.opensAt),closesAt=time(input.closesAt);
  if (opensAt&&closesAt&&opensAt>=closesAt) invalid('Closing time must follow opening time.');
  return {opensAt,closesAt};
}
function date(value:unknown) {
  const result=str(value??'',10);
  if(result&&(!/^\d{4}-\d\d-\d\d$/.test(result)||!Number.isFinite(Date.parse(result))||new Date(result).toISOString().slice(0,10)!==result)) invalid('Choose a valid calendar date.');
  return result;
}
const optionalId=(v:unknown)=>v ? id(v) : '';
export function contentOf(raw:unknown,publishing=false):Content {
  const x={...emptyContent,...record(raw)};
  const checks=list(x.checks,50).map(v=>{const item=record(v);return {id:id(item.id),text:str(item.text,300,publishing),priority:item.priority===true};});
  const quizzes=list(x.quizzes,20).map(v=>{const q=record(v);return {...windowOf(q),id:id(q.id),title:str(q.title,150,publishing),
    description:str(q.description??'',1000),date:date(q.date),file:q.file? id(q.file):publishing?id(q.file):'',download:q.download===true};});
  if(new Set(checks.map(x=>x.id)).size!==checks.length||new Set(quizzes.map(x=>x.id)).size!==quizzes.length) invalid('Duplicate checklist or quiz item.');
  return {heading:str(x.heading,140),subtitle:str(x.subtitle,500),examDate:date(x.examDate),pack:optionalId(x.pack),audio:optionalId(x.audio),
    transcript:str(x.transcript,25000),notes:[...new Set(list(x.notes,100).map(value=>str(value,100,true)))],
    hiddenChapters:[...new Set(list(x.hiddenChapters,100).map(id))],checks,quizzes};
}
export function paperOf(raw:unknown,publishing:boolean):Paper {
  const x=record(raw);
  const sections=list(x.sections,12).map(v=>{
    const s=record(v);
    const questions=list(s.questions,25).map(raw=>{
      const q=record(raw);
      const question={id:id(q.id),text:str(q.text,4000,publishing),marks:int(q.marks,1,100),model:str(q.model??'',6000),
        criteria:str(q.criteria??'',4000),alternatives:str(q.alternatives??'',2500),illustration:optionalId(q.illustration)};
      if(publishing&&!question.model&&!question.criteria) invalid('Give every question a reviewed model answer or marking criteria.');
      return question;
    });
    const choose=s.choose==null?null:int(s.choose,1,Math.max(1,questions.length));
    if(publishing&&(!questions.length||(choose!==null&&questions.some(q=>q.marks!==questions[0].marks))))
      invalid('Every section needs questions. Optional questions in a section must carry equal marks.');
    return {title:str(s.title,120,publishing),instructions:str(s.instructions??'',2000),choose,questions};
  });
  const questions=sections.flatMap(s=>s.questions);
  if(questions.length>30||new Set(questions.map(q=>q.id)).size!==questions.length) invalid('Use up to 30 distinct questions per paper.');
  const marks=int(x.marks,1,500);
  const effective=sections.reduce((total,s)=>total+(s.choose===null?s.questions.reduce((n,q)=>n+q.marks,0):s.choose*(s.questions[0]?.marks??0)),0);
  if(publishing&&(!questions.length||effective!==marks)) invalid('Configured marks must match the effective total in the sections.');
  return {...windowOf(x),title:str(x.title,150,publishing),description:str(x.description??'',1200),instructions:str(x.instructions??'',6000),
    duration:int(x.duration,1,360),marks,attemptLimit:x.attemptLimit==null?null:int(x.attemptLimit,1,100),reveal:x.reveal!==false,
    guidance:str(x.guidance??'',2000),keyFile:optionalId(x.keyFile),sections};
}
export function answersOf(raw:unknown,paper:Paper):Answers {
  const x=record(raw);
  const answers:Answers={};
  for(const section of paper.sections){
    let chosen=0;
    for(const q of section.questions){
      if(!Object.hasOwn(x,q.id)) continue;
      const a=record(x[q.id]);
      const selected=section.choose===null||a.selected===true;
      if(selected) chosen++;
      const text=typeof a.text==='string'&&a.text.length<=10000?a.text:invalid('An answer exceeds 10,000 characters.');
      answers[q.id]={text,visited:a.visited===true,review:a.review===true,selected};
    }
    if(section.choose!==null&&chosen>section.choose) invalid('Too many questions selected in an optional section.');
  }
  return answers;
}
export function studentPaper(paper:Paper,reveal=false) {
  return {title:paper.title,description:paper.description,instructions:paper.instructions,duration:paper.duration,
    marks:paper.marks,attemptLimit:paper.attemptLimit,sections:paper.sections.map(section=>({...section,questions:section.questions.map(q=>({
      id:q.id,text:q.text,marks:q.marks,illustration:q.illustration,...(reveal?{model:q.model,criteria:q.criteria,alternatives:q.alternatives}:{})
    }))}))};
}
