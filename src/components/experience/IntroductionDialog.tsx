'use client';

import Image from 'next/image';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { poster } from '@/components/arena/poster';
import { Art, type ART } from './TourArt';
import styles from './tour.module.css';

type Place = { art: keyof typeof ART; name: string; line: string; href: string; guide?: boolean };
type Scene = { sky: string; time: string; title: string; lockie: string; places: Place[] };

/** One day on campus. Every section of the site is a thing Lockie walks past. */
const DAY: Scene[] = [
  { sky: 'morning', time: '9:00 AM', title: 'Class. Obviously late.', lockie: 'pointing', places: [
    { art: 'guide', name: 'Guide Home', line: 'Lockie plans it. You follow.', href: '/guide', guide: true },
    { art: 'tutor', name: 'AI Tutor', line: 'A whole teacher. Zero attendance.', href: '/ai-tutor', guide: true },
    { art: 'dashboard', name: 'Dashboard', line: 'Your day on one page.', href: '/dashboard' },
  ] },
  { sky: 'noon', time: '11:30 AM', title: 'Library run', lockie: 'focused', places: [
    { art: 'vault', name: 'The Vault', line: 'PPTs and notes, no begging.', href: '/vault' },
    { art: 'subjects', name: 'Subjects', line: 'Every chapter, in order.', href: '/subjects' },
    { art: 'companion', name: 'Study Companion', line: 'Ask your notes anything.', href: '/study-companion' },
  ] },
  { sky: 'lunch', time: '2:00 PM', title: 'Canteen gossip', lockie: 'talking', places: [
    { art: 'community', name: 'Community', line: 'Your batch, one chat.', href: '/community' },
    { art: 'doubts', name: 'Doubt Drop', line: 'Drop it. Someone knows.', href: '/doubts' },
    { art: 'toppers', name: 'Topper’s Corner', line: 'Steal their tricks.', href: '/toppers' },
  ] },
  { sky: 'evening', time: '6:00 PM', title: 'Time to fight', lockie: 'hyped', places: [
    { art: 'quiz', name: 'Quiz Arena', line: 'Solo practice, real XP.', href: '/quiz' },
    { art: 'battle', name: 'Battle Arena', line: '1v1. Winner takes the pot.', href: '/arena' },
    { art: 'leaderboard', name: 'Leaderboard', line: 'Flex responsibly.', href: '/leaderboard' },
  ] },
  { sky: 'night', time: '11:00 PM', title: 'Exam tomorrow. Panic.', lockie: 'concerned', places: [
    { art: 'rescue', name: 'Rescue Kit', line: 'One night. Only what matters.', href: '/rescue-kit' },
    { art: 'memory', name: 'Memory Lab', line: 'Flashcards that stick.', href: '/memory-lab' },
    { art: 'watch', name: 'Watch It Instead', line: 'Eyes tired? Play a video.', href: '/watch' },
  ] },
  { sky: 'late', time: '3:00 AM', title: 'I never sleep.', lockie: 'thumbsup', places: [] },
];

/** The picture tour a student sees on the first visit, and again from Settings. */
export default function IntroductionDialog({ onFinish, preview = false, guide = true }: {
  onFinish: (outcome: 'completed' | 'skipped', to?: string) => Promise<void> | void;
  preview?: boolean;
  /** Guide Home and AI Tutor are only shown when Guide Mode is on. */
  guide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scene = DAY[at], last = at === DAY.length - 1;
  const places = scene.places.filter((place) => guide || !place.guide);

  useEffect(() => {
    const dialog = ref.current, opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  const go = (to: number) => setAt(Math.max(0, Math.min(DAY.length - 1, to)));
  const finish = async (outcome: 'completed' | 'skipped', to?: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await onFinish(outcome, to); }
    catch (reason) { setError((reason as Error).message); setBusy(false); }
  };

  return (
    <dialog ref={ref} aria-label={preview ? 'Introduction preview' : 'A day at LOCKD.IN'} className={`${styles.tour} ${poster.variable}`} data-sky={scene.sky}
      onCancel={(event) => { event.preventDefault(); void finish('skipped'); }}
      onKeyDown={(event) => { if (event.key === 'ArrowRight') go(at + 1); if (event.key === 'ArrowLeft') go(at - 1); }}>
      <div className={styles.sky} aria-hidden="true"><i /></div>
      <header className={styles.top}>
        <div className={styles.steps}>
          {DAY.map((item, i) => <button key={item.time} type="button" aria-label={`${item.time}, ${item.title}`} aria-current={i === at ? 'step' : undefined} data-done={i <= at || undefined} onClick={() => go(i)} />)}
        </div>
        {!last && <button type="button" className={styles.skip} disabled={busy} onClick={() => void finish('skipped')}>Skip</button>}
      </header>
      <div key={at} className={styles.scene} data-last={last || undefined}>
        <div className={styles.title} aria-live="polite">
          <span className={styles.clock}>{scene.time}</span>
          <h2>{scene.title}</h2>
          {last && <p>Tap my face on any page and ask. Notes, doubts, “where is that thing”, all of it.</p>}
        </div>
        <Image src={`/lockie/lockie-${scene.lockie}.webp`} width={300} height={300} alt="" className={styles.lockie} priority unoptimized />
        {last ? (
          <div className={styles.anywhere} aria-hidden="true">
            <span className={styles.bubble}>what’s on the test bro 😭</span>
            <span className={styles.face}><Image src="/lockie/lockie-idle.webp" width={120} height={120} alt="" unoptimized /></span>
          </div>
        ) : (
          <ul className={styles.places}>
            {places.map((place, i) => (
              <li key={place.name} style={{ '--i': i } as CSSProperties}>
                <button type="button" disabled={busy || preview} onClick={() => void finish('completed', place.href)} aria-label={`${place.name}. ${place.line} Open it now.`}>
                  <Art name={place.art} />
                  <span><b>{place.name}</b><small>{place.line}</small></span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <footer className={styles.foot} data-last={last || undefined}>
        {at > 0 && <button type="button" className={styles.back} aria-label="Back" onClick={() => go(at - 1)}><ArrowLeft size={22} aria-hidden="true" /></button>}
        <p role={error ? 'alert' : undefined}>{error || (last ? 'Some rooms need LOCKD+. The rest are free.' : preview ? '' : 'Tap anything to go there.')}</p>
        {last
          ? <button type="button" className={styles.next} disabled={busy} onClick={() => void finish('completed')}>{preview ? 'Close' : 'Let’s lock in'}</button>
          : <button type="button" className={styles.next} onClick={() => go(at + 1)}>Next <ArrowRight size={22} aria-hidden="true" /></button>}
      </footer>
    </dialog>
  );
}
