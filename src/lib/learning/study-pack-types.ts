import type { StudyCitation } from '@/types';

export type PackInput = {
  question: string;
  selectedResourceIds: string[];
  subjectId?: string;
  scope?: 'selected' | 'subject';
  split?: boolean;
  intent?: { first?: string; last?: string; words?: number; total?: boolean };
};
export type PackChapter = {
  id: string;
  number: number;
  title: string;
  words: number;
  parts: number[];
  files: { id: string; title: string; version: string; indexedPages: number; pages: number }[];
};
export type PackDraft = {
  subject: string;
  chapters: PackChapter[];
  requiresScope: boolean;
  requiresSplit: boolean;
};
export type PackResult = {
  text: string;
  citations: StudyCitation[];
  words: number;
  coverage: string[];
};
export type StudyPack = {
  id: string;
  subject: string;
  chapters: PackChapter[];
  results: Record<string, PackResult>;
};
