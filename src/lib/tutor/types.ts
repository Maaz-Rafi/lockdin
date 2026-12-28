export type Show =
  | { t: 'title' | 'note' | 'exam'; text: string }
  | { t: 'define'; term: string; meaning: string }
  | { t: 'list' | 'steps'; title: string; items: string[] }
  | { t: 'formula'; text: string; meaning: string }
  | { t: 'table'; title: string; head: string[]; rows: string[][] }
  | { t: 'sketch'; title: string; items: Array<{ icon: string; label: string }>; link: 'arrow' | 'vs' | 'plus' | 'none' }
  | { t: 'trick'; text: string; items: string[]; meaning: string }
  | { t: 'tree'; root: string; branches: Array<{ label: string; items: string[] }> }
  | { t: 'chat'; title: string; lines: Array<{ who: string; text: string }> }
  | { t: 'myth'; myth: string; fact: string }
  | { t: 'picture'; prompt: string; caption: string; icon: string; id?: string }
  | { t: 'slide'; page: number; caption: string; icon: string; version?: string };

export type Question = { q: string; options: string[]; answer: number; right: string; wrong: { say: string; show?: Show } };
export type Beat = {
  say: string; mood: string; show?: Show; point?: { beat: number; style: 'circle' | 'underline' };
  /** Asked right after this line. */
  check?: Question;
};
export type Written = { q: string; marks: number; points: string[]; model: string };
export type WebSource = { title: string; url: string };
export type Lesson = { warm?: Question[]; beats: Beat[]; quiz: Question[]; write?: Written[]; sources?: WebSource[] };

export type TutorDoubt = { id: string; after: number; question: string; beats: Beat[] };
export type TopicProgress = { beat: number; done?: boolean; right?: number; total?: number; /** The guesses before the lesson were answered or skipped. */ warm?: boolean; marks?: number; outOf?: number; doubts?: Array<{ id: string; after: number; q: string }> };
export type SessionState = {
  current?: string; topics?: Record<string, TopicProgress>;
  /** Finished topics whose XP is dealt with. Written by the server only. */
  credited?: string[];
};
/** What finishing a topic gave: XP, and chapters that are now complete on the whole site. `bonus` are the chapters that just paid extra. */
export type Earned = { xp: number; topics: string[]; chapters: string[]; bonus: string[] };

/** What a student sees of a written question. The marking points stay on the server until they answer. */
export type StudentLesson = Omit<Lesson, 'write'> & { write?: Array<{ q: string; marks: number }> };
export type TutorTopic = { id: string; title: string; chapterId: string; chapter: string; lesson: StudentLesson; voice?: string; /** Part of Premium: the name only, no lesson. */ locked?: boolean };
export type TutorSession = {
  id: string;
  title: string;
  subject: string;
  state: SessionState;
  topics: TutorTopic[];
  doubts: Record<string, TutorDoubt[]>;
};
