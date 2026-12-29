'use client';

import { useCallback, useEffect, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { LoaderCircle, PenLine, Sparkles } from 'lucide-react';
import { useAdminSemester } from '@/components/admin/AdminSemesterContext';
import { ChapterEditor } from './ChapterEditor';
import { CloneBox } from './CloneBox';
import { VoiceBox } from './VoiceBox';
import { adminTutor, box, button, FILE_NAMES, primary, problem, rupees, type ChapterRow, type Overview } from './api';

export function AdminTutor({ fontClass }: { fontClass: string }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const { matchesSubject, semesters, assignments, selectedSemester } = useAdminSemester();

  const load = useCallback(async () => {
    try {
      setData(await adminTutor<Overview>());
    } catch (reason) {
      setError(problem(reason));
    }
  }, []);
  useEffect(() => {
    let active = true;
    adminTutor<Overview>().then((next) => active && setData(next)).catch((reason) => active && setError(problem(reason)));
    return () => { active = false; };
  }, []);

  const writing = data?.subjects.some((subject) => subject.chapters.some((chapter) => chapter.status === 'running' || chapter.recording)) ?? false;
  useEffect(() => {
    if (!writing) return;
    const timer = setInterval(() => void load(), 4000);
    return () => clearInterval(timer);
  }, [load, writing]);

  const write = async (chapter: ChapterRow) => {
    setBusy(chapter.id);
    setError('');
    try {
      await adminTutor(chapter.id, { action: 'write' });
      await load();
    } catch (reason) {
      setError(problem(reason));
    } finally {
      setBusy('');
    }
  };

  // The semester picked at the top decides which subjects are here, like on every other Admin page.
  const shown = (data?.subjects ?? []).filter((subject) => subject.chapters.length && matchesSubject(subject.id, subject.semester));
  const semesterName = semesters.find((item) => item.id === selectedSemester)?.name ?? '';
  const semesterOf = (subject: Overview['subjects'][number]) => {
    const names = semesters.filter((item) => assignments.some((link) => link.semester_id === item.id && link.subject_id === subject.id)).map((item) => item.name);
    return names.join(', ') || (subject.semester ? `Semester ${subject.semester}` : 'No semester');
  };

  if (open) return <ChapterEditor unitId={open} fontClass={fontClass} onBack={() => { setOpen(null); void load(); }} />;

  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 p-4 md:p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">AI Tutor lessons</h1>
        <p className="text-sm text-[var(--text-2)]">
          One click writes a whole chapter. Lockie reads every page of its files, your Explain the PPT text and the syllabus, looks up the web where they say too little, and then lists what is covered. Check it, change what you like, then publish.
        </p>
        <p className="text-sm text-[var(--text-2)]">A chapter gets at most 7 topics of 5 to 7 minutes, with everything from your files and the syllabus inside them. Writing it costs roughly ₹5 to ₹15 once and takes about 5 to 15 minutes. You can close this page meanwhile. Premium students get every lesson, everyone else gets one free topic.</p>
      </header>
      {error && <p role="alert" className="rounded-lg bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger-text)]">{error}</p>}
      {!data && !error && <Shimmer label="Loading chapters…" rows={5} />}
      {data && !data.writer && <p className={`${box} text-sm`}>OpenAI is not switched on for this server, so new lessons cannot be written yet.</p>}
      {data && <CloneBox shown={new Set(shown.flatMap((subject) => subject.chapters.map((chapter) => chapter.id)))} onChange={() => void load()} />}
      {data && <VoiceBox voices={data.voices} />}
      {data && !shown.length && (
        <p className={`${box} text-sm`}>
          {semesterName ? `No chapters in ${semesterName} yet. Link its subjects in Semesters, then add chapters in Subjects.` : 'No chapters match the semester picked at the top.'}
        </p>
      )}
      {shown.map((subject) => (
        <section key={subject.id} className={box}>
          <h2 className="mb-2 text-lg font-semibold">{subject.name} <span className="text-sm font-normal text-[var(--text-2)]">{semesterOf(subject)}</span></h2>
          <ul className="divide-y divide-[var(--line)]">
            {subject.chapters.map((chapter) => {
              const running = chapter.status === 'running';
              const written = chapter.live || chapter.draft;
              return (
                <li key={chapter.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="font-medium">{chapter.number}. {chapter.name}</p>
                    <p className="text-sm text-[var(--text-2)]">
                      {chapter.files.length ? `Will use: ${chapter.files.map((file) => FILE_NAMES[file]).join(', ')}` : 'No published file with text yet'}
                    </p>
                    {running && (
                      <div className="mt-2 max-w-sm" role="status">
                        <p className="text-sm">{chapter.step}…</p>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                          <div className="h-full bg-[var(--accent)] transition-[width]" style={{ width: `${chapter.total ? Math.max(6, (chapter.done / chapter.total) * 100) : 6}%` }} />
                        </div>
                      </div>
                    )}
                    {chapter.recording && (
                      <div className="mt-2 max-w-sm" role="status">
                        <p className="text-sm">Recording Lockie’s voice{chapter.recording.total ? `, ${chapter.recording.done} of ${chapter.recording.total} lines` : ''}. {chapter.live && !chapter.draft ? 'Students can keep using it.' : 'It goes live by itself when this is done.'}</p>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                          <div className="h-full bg-[var(--accent)] transition-[width]" style={{ width: `${chapter.recording.total ? Math.max(6, (chapter.recording.done / chapter.recording.total) * 100) : 6}%` }} />
                        </div>
                      </div>
                    )}
                    {chapter.voiceNote && <p className="mt-1 text-sm text-[var(--danger-text)]">Voice: {chapter.voiceNote}</p>}
                    {chapter.status === 'failed' && <p className="mt-1 text-sm text-[var(--danger-text)]">{chapter.error}</p>}
                    {!running && written && chapter.tooMany > 0 && !chapter.recording && <p className="mt-1 text-sm text-[var(--accent-text)]">{chapter.tooMany} topics is too much for one chapter. Open it and press Write whole chapter again: you get at most 7 topics with the same content.</p>}
                    {!running && written && chapter.old && !chapter.tooMany && !chapter.recording && <p className="mt-1 text-sm text-[var(--accent-text)]">Short, older lesson. Open it and press Write whole chapter again to get the deeper kind.</p>}
                    {!running && written && (
                      <p className="mt-1 text-sm">
                        {chapter.live ? <span className="text-[var(--success-text)]">Live, {chapter.liveTopics} topics{chapter.voice ? `, ${chapter.voice === 'google' ? 'Google' : 'DeepInfra'}${data?.voices.own ? ' as the backup voice' : ' voice'}` : ''}</span> : null}
                        {chapter.live && chapter.draft ? '. ' : ''}
                        {chapter.draft && !chapter.recording && chapter.status === 'ready' ? 'New version waiting for your check' : ''}
                        {chapter.cost ? <span className="text-[var(--text-2)]"> · writing cost so far {rupees(chapter.cost)}</span> : null}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {written && !running && !chapter.recording && chapter.status !== 'failed' && (
                      <button type="button" className={chapter.draft ? primary : button} onClick={() => setOpen(chapter.id)}>
                        <PenLine size={16} aria-hidden="true" /> {chapter.draft ? 'Check and publish' : 'Open and edit'}
                      </button>
                    )}
                    {!running && !chapter.recording && (chapter.status === 'failed' || !written) && (
                      <button type="button" className={primary} disabled={Boolean(busy) || !chapter.files.length || !data?.writer} onClick={() => void write(chapter)}>
                        {busy === chapter.id ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
                        {chapter.status === 'failed' ? 'Continue' : 'Write lessons'}
                      </button>
                    )}
                    {running && <button type="button" className={button} disabled><LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> Writing</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {data && <p className="text-sm text-[var(--text-2)]">Each student can use up to ₹{data.tutorInr} a month on typed doubts here. Change it in AI Management, Budget policies.</p>}
    </main>
  );
}
