export type Show =
  | { t: 'title' | 'note' | 'exam'; text: string }
  | { t: 'define'; term: string; meaning: string }
  | { t: 'list' | 'steps'; title: string; items: string[] }
  | { t: 'formula'; text: string; meaning: string }
  | { t: 'table'; title: string; head: string[]; rows: string[][] }
  | { t: 'sketch'; title: string; items: Array<{ icon: string; label: string }>; link: 'arrow' | 'vs' | 'plus' | 'none' }
  | { t: 'picture'; prompt: string; caption: string; icon: string; id?: string }
  | { t: 'slide'; page: number; caption: string; icon: string; version?: string };

export type Beat = { say: string; mood: string; show?: Show; point?: { beat: number; style: 'circle' | 'underline' } };
export type Question = { q: string; options: string[]; answer: number; right: string; wrong: { say: string; show?: Show } };
export type Lesson = { beats: Beat[]; quiz: Question[] };

export type TutorDoubt = { id: string; after: number; question: string; beats: Beat[] };
export type TopicProgress = { beat: number; done?: boolean; right?: number; total?: number; doubts?: Array<{ id: string; after: number; q: string }> };
export type SessionState = { current?: string; topics?: Record<string, TopicProgress> };

export type TutorTopic = { id: string; title: string; chapterId: string; chapter: string; lesson: Lesson; voice?: string; /** Part of Premium: the name only, no lesson. */ locked?: boolean };
export type TutorSession = {
  id: string;
  title: string;
  subject: string;
  state: SessionState;
  topics: TutorTopic[];
  doubts: Record<string, TutorDoubt[]>;
};
