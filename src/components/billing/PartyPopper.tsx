'use client';

import { useEffect } from 'react';
import styles from './plans.module.css';

const COLORS = ['#FF9F1C', '#FFC766', '#4F7391', '#2FA67A', '#D9483B', '#FFFFFF'];

/** Two party poppers go off from the bottom corners. Students who turned motion off see nothing move. */
export function PartyPopper({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const timers: number[] = [];
    let live = true;
    void import('canvas-confetti').then(({ default: confetti }) => {
      if (!live) return;
      const pop = (count: number, speed: number) => {
        for (const [x, angle] of [[0.06, 62], [0.94, 118]]) {
          void confetti({ particleCount: count, angle, spread: 62, startVelocity: speed, origin: { x, y: 0.92 }, colors: COLORS, ticks: 320, scalar: 1.15, zIndex: 95, disableForReducedMotion: true });
        }
      };
      timers.push(window.setTimeout(() => pop(110, Math.min(78, 40 + window.innerWidth / 34)), 380));
      timers.push(window.setTimeout(() => pop(70, Math.min(62, 34 + window.innerWidth / 44)), 900));
      timers.push(window.setTimeout(() => pop(45, 46), 1450));
    }).catch(() => {});
    timers.push(window.setTimeout(onDone, 2700));
    return () => { live = false; timers.forEach(clearTimeout); };
  }, [onDone]);
  return <div aria-hidden="true"><span className={styles.popper}>🎉</span><span className={styles.popper}>🎉</span></div>;
}
