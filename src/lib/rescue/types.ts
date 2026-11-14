export type Window = { opensAt: string | null; closesAt: string | null };
export type Question = { id: string; text: string; marks: number; model: string; criteria: string; alternatives: string; illustration?: string };
export type Section = { title: string; instructions: string; choose: number | null; questions: Question[] };
export type Paper = Window & {
  title: string; description: string; instructions: string; duration: number; marks: number;
  attemptLimit: number | null; reveal: boolean; sections: Section[]; keyFile?: string; guidance?: string;
};
export type Content = {
  heading: string; subtitle: string; examDate: string; pack: string; audio: string;
  transcript: string; notes: string[]; hiddenChapters: string[];
  quizzes: (Window & { id: string; title: string; description: string; date: string; file: string; download: boolean; pageCount?: number; renderState?: string })[];
  checks: { id: string; text: string; priority: boolean }[];
};
export type Answer = { text: string; visited: boolean; review: boolean; selected: boolean };
export type Answers = Record<string, Answer>;
export const emptyAnswer: Answer = { text: '', visited: false, review: false, selected: false };
export const emptyContent: Content = {heading:'',subtitle:'',examDate:'',pack:'',audio:'',transcript:'',notes:[],hiddenChapters:[],quizzes:[],checks:[]};
export const emptyPaper: Paper = {title:'',description:'',instructions:'',duration:120,marks:60,attemptLimit:null,reveal:true,opensAt:null,closesAt:null,sections:[]};
export const ist = (value: string) => new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value));
export const toUtc = (value: string) => value ? new Date(value + ':00+05:30').toISOString() : null;
export const toLocal = (value: string | null) => value ? new Date(Date.parse(value) + 19_800_000).toISOString().slice(0,16) : '';
