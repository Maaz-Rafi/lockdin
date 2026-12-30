'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, History, LoaderCircle, Lock, Trash2, X } from 'lucide-react';
import type { TutorSession } from '@/lib/tutor/types';
import { ThemeToggle } from '@/components/theme/ThemeProvider';
import { deleteBoard, loadCatalog, openBoard, startBoard, type Catalog, type PastBoard } from './api';
import { Player } from './Player';
import { unlockVoice } from './useVoice';
import { peek, readKept } from '@/lib/client-cache';
import styles from './tutor.module.css';

const CATALOG = 'tutor-catalog';
const message = (error: unknown) => (error instanceof Error ? error.message : 'That did not work. Please try again.');
const when = (date: string) => new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export function TutorHome({ fontClass }: { fontClass: string }) {
  const [catalog, setCatalog] = useState<Catalog | null>(() => peek<Catalog>(CATALOG));
  const [subject, setSubject] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<{ session: TutorSession; resumed: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [past, setPast] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    // The first look can use what was fetched while the pointer was on the link. Later ones always ask again.
    readKept(CATALOG, attempt ? 0 : 5000, loadCatalog)
      .then((data) => { if (active) setCatalog(data); })
      .catch((reason) => active && setError(message(reason)));
    return () => { active = false; };
  }, [attempt]);

  const reload = () => {
    setError('');
    setAttempt((n) => n + 1);
  };

  const run = async (name: string, job: () => Promise<TutorSession>, resumed: boolean) => {
    setBusy(name);
    setError('');
    // Phones only allow sound that began with a tap, so this tap opens the door for Lockie's voice.
    unlockVoice();
    try {
      setOpen({ session: await job(), resumed });
      setPast(false);
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (board: PastBoard) => {
    setBusy(board.id);
    try {
      await deleteBoard(board.id);
      setCatalog((before) => before && { ...before, sessions: before.sessions.filter((item) => item.id !== board.id) });
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(null);
    }
  };

  if (open)
    return (
      <div className={`${styles.root} ${fontClass}`}>
        <Player key={open.session.id} session={open.session} resumed={open.resumed} onExit={() => { setOpen(null); setPicked([]); setSubject(null); reload(); }} />
      </div>
    );

  const chosen = catalog?.subjects.find((item) => item.id === subject) ?? null;
  const count = chosen?.chapters.filter((chapter) => picked.includes(chapter.id)).reduce((sum, chapter) => sum + chapter.topics.length, 0) ?? 0;
  const boards = catalog?.sessions ?? [];
  const free = Boolean(catalog && !catalog.access.premium);
  const freeUnit = catalog?.access.freeUnit ?? null;

  return (
    <main className={`${styles.root} ${styles.picker} ${fontClass}`}>
      <header className={styles.top}>
        <Link href="/guide" className={styles.icon} aria-label="Back to Guide Home"><ArrowLeft size={18} aria-hidden="true" /></Link>
        <span className={styles.brand}>AI Tutor</span>
        <div className={styles.topRight}>
          <ThemeToggle compact />
          <button type="button" className={styles.icon} onClick={() => setPast(true)} aria-label="Past boards" title="Past boards"><History size={18} aria-hidden="true" /></button>
        </div>
      </header>

      <section className={styles.centre}>
        <Image src={`/lockie/lockie-${chosen ? 'pointing' : 'happy'}.webp`} alt="Lockie, your tutor" width={132} height={132} className={styles.hero} unoptimized priority />
        {error && <div className={styles.error} role="alert"><p>{error}</p>{!catalog && <button type="button" onClick={reload}>Try again</button>}{free && <Link href="/premium">See Premium</Link>}</div>}
        {!catalog && !error && <p className={styles.hint}><LoaderCircle size={18} className={styles.spin} aria-hidden="true" /> Finding your subjects…</p>}

        {catalog && !chosen && (
          <>
            <h1>What are we cooking today?</h1>
            <p className={styles.hint}>{!free ? 'Pick a subject. I will teach it from zero on the whiteboard.' : freeUnit ? 'Your free lesson is still yours to replay. Premium opens every other lesson.' : 'Your first lesson is on me. Pick a subject, then the chapter you want to try.'}</p>
            {catalog.subjects.length ? (
              <div className={styles.subjects}>
                {catalog.subjects.map((item) => {
                  const ready = item.chapters.filter((chapter) => chapter.topics.length).length;
                  return (
                    <button key={item.id} type="button" onClick={() => { setSubject(item.id); setPicked(freeUnit && item.chapters.some((chapter) => chapter.id === freeUnit) ? [freeUnit] : []); setError(''); }} disabled={!ready}>
                      <b>{item.name}</b><small>{ready ? `${ready} ${ready === 1 ? 'chapter' : 'chapters'} ready` : 'Coming soon'}</small>
                    </button>
                  );
                })}
              </div>
            ) : <p className={styles.hint}>No subjects for your semester yet. Check back soon.</p>}
          </>
        )}

        {chosen && (
          <>
            <h1>{chosen.name}. Bet.</h1>
            <p className={styles.hint}>{!free ? 'Tick one chapter or a few. Every topic you finish is 20 XP, and a whole chapter is 50 more.' : freeUnit ? 'You have used your one free lesson. Premium opens the rest.' : 'You get the first topic of one chapter free. Just one, so choose wisely.'}</p>
            <div className={styles.chapters} role="group" aria-label="Chapters">
              {chosen.chapters.map((chapter) => {
                const on = picked.includes(chapter.id);
                const ready = chapter.topics.length > 0;
                if (ready && free && freeUnit && freeUnit !== chapter.id)
                  return (
                    <Link key={chapter.id} href="/premium" className={styles.lockedRow}>
                      <i aria-hidden="true"><Lock size={14} /></i>
                      <span><b>{chapter.number}. {chapter.name}</b><small>{chapter.topics.length} topics with Premium</small></span>
                    </Link>
                  );
                return (
                  <button key={chapter.id} type="button" role="checkbox" aria-checked={on} disabled={!ready}
                    onClick={() => setPicked(on ? picked.filter((id) => id !== chapter.id) : free ? [chapter.id] : [...picked, chapter.id])}>
                    <i aria-hidden="true">{on && <Check size={15} />}</i>
                    <span><b>{chapter.number}. {chapter.name}</b><small>{!ready ? 'Lockie is still preparing this one' : free ? `Free: ${chapter.topics[0]}` : `${chapter.topics.length} topics${chapter.done === chapter.topics.length ? ', all done' : chapter.done ? `, ${chapter.done} done` : ''}`}{chapter.complete ? ' · Chapter complete ✓' : ''}</small></span>
                  </button>
                );
              })}
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.chip} onClick={() => setSubject(null)}>Change subject</button>
              <button type="button" className={styles.primary} disabled={!picked.length || busy === 'start'} onClick={() => void run('start', () => startBoard(picked), false)} data-testid="tutor-start">
                {busy === 'start' ? <LoaderCircle size={18} className={styles.spin} aria-hidden="true" /> : null}
                {free ? (freeUnit ? 'Open my free lesson' : 'Start my free lesson') : picked.length ? `Continue with ${count} ${count === 1 ? 'topic' : 'topics'}` : 'Continue'} <ArrowRight size={18} aria-hidden="true" />
              </button>
            </div>
            {free && <p className={styles.hint}><Link href="/premium">Get Premium</Link> to open every topic of every chapter.</p>}
          </>
        )}
      </section>

      {past && (
        <div className={styles.shade} onClick={() => setPast(false)}>
          <aside className={`${styles.drawer} ${styles.right}`} role="dialog" aria-modal="true" aria-label="Past boards" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.key === 'Escape' && setPast(false)}>
            <header><h2>Past boards</h2><button type="button" className={styles.icon} onClick={() => setPast(false)} aria-label="Close" autoFocus><X size={18} aria-hidden="true" /></button></header>
            <p className={styles.hint}>Kept for 90 days. Open one to continue or revise.</p>
            {boards.length ? (
              <ul>
                {boards.map((board) => (
                  <li key={board.id} className={styles.pastRow}>
                    <button type="button" disabled={Boolean(busy)} onClick={() => void run(board.id, () => openBoard(board.id), true)}>
                      <span><b>{board.title}</b><small>{board.subject} · {board.done} of {board.topics} topics · {when(board.updatedAt)}</small></span>
                      {busy === board.id && <LoaderCircle size={16} className={styles.spin} aria-hidden="true" />}
                    </button>
                    <button type="button" className={styles.icon} disabled={Boolean(busy)} onClick={() => void remove(board)} aria-label={`Delete ${board.title}`}><Trash2 size={16} aria-hidden="true" /></button>
                  </li>
                ))}
              </ul>
            ) : <p className={styles.hint}>Nothing here yet. Your first board is one tap away.</p>}
            {Boolean(catalog?.otherSemester) && <p className={styles.hint}>{catalog!.otherSemester} from another semester {catalog!.otherSemester === 1 ? 'is' : 'are'} hidden. Switch your semester in <Link href="/settings">Settings</Link> to see {catalog!.otherSemester === 1 ? 'it' : 'them'}.</p>}
            {error && <p className={styles.error} role="alert">{error}</p>}
          </aside>
        </div>
      )}
    </main>
  );
}
