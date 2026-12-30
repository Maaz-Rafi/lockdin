'use client';

import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Locate } from 'lucide-react';
import type { Show } from '@/lib/tutor/types';
import { BoardItem, Hand } from './BoardItem';
import { Ink } from './ink';
import styles from './tutor.module.css';

export type Block = {
  key: string;
  show: Show;
  picture?: string | null;
  /** A typed doubt or a second explanation gets its own look, so the lesson stays readable. */
  tone?: 'doubt' | 'again';
  label?: string;
  /** Everything Lockie says here, in small writing under the drawing. */
  words?: string;
  rings?: Array<{ key: string; style: 'circle' | 'underline' }>;
};

export type BoardHandle = {
  /** Moves the view to an item, unless the student is looking around on their own. */
  focus: (key: string) => void;
  /** Writes an item (or a ring around one) up to 0..1. */
  write: (key: string, progress: number) => void;
  lift: () => void;
};

type Camera = { x: number; y: number; scale: number };
const WIDE = { width: 560, gap: 90, height: 600 };
const NARROW = { width: 350, gap: 26, height: Infinity };
const limit = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function Board({ ref, blocks, inked, bottom }: {
  ref: React.Ref<BoardHandle>;
  blocks: Block[];
  /** Everything already written, shown in full. */
  inked: ReadonlySet<string>;
  /** Height of the controls at the bottom, kept clear of writing. */
  bottom: number;
}) {
  const view = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const pen = useRef<HTMLDivElement>(null);
  const camera = useRef<Camera>({ x: 0, y: 0, scale: 1 });
  const following = useRef(true);
  const focused = useRef<string | null>(null);
  const places = useRef(new Map<string, { x: number; y: number; h: number }>());
  const inks = useRef(new Map<string, Ink>());
  const [free, setFree] = useState(false);
  const [narrow, setNarrow] = useState(false);

  const place = useCallback((glide: boolean) => {
    const el = world.current;
    if (!el) return;
    const { x, y, scale } = camera.current;
    el.classList.toggle(styles.glide, glide);
    el.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    view.current?.style.setProperty('--dot', `${26 * scale}px`);
    view.current?.style.setProperty('--dot-x', `${x}px`);
    view.current?.style.setProperty('--dot-y', `${y}px`);
  }, []);

  const aim = useCallback((glide = true) => {
    const box = view.current?.getBoundingClientRect();
    const spot = places.current.get(focused.current ?? '') ?? [...places.current.values()].at(-1);
    if (!box || !spot || !box.width) return;
    const top = 74;
    const room = Math.max(160, box.height - top - bottom);
    if (box.width < 760) {
      const scale = limit((box.width - 28) / NARROW.width, 0.8, 1.25);
      const y = spot.h * scale > room ? top + 10 - spot.y * scale : top + (room - spot.h * scale) * 0.55 - spot.y * scale;
      camera.current = { scale, x: (box.width - NARROW.width * scale) / 2, y: Math.min(top + 14, y) };
    } else {
      const scale = limit(Math.min(room / (WIDE.height + 24), box.width / (WIDE.width * 2 + WIDE.gap + 80)), 0.55, 1.2);
      const column = Math.round(spot.x / (WIDE.width + WIDE.gap));
      // One column sits in the middle; after that the last two stay in view together.
      const centre = column === 0 ? spot.x + WIDE.width / 2 : spot.x - WIDE.gap / 2;
      const tall = spot.y + spot.h > WIDE.height + 40;
      camera.current = { scale, x: box.width / 2 - centre * scale, y: tall ? top + room - (spot.y + spot.h) * scale - 12 : top + 12 };
    }
    place(glide);
  }, [bottom, place]);

  const arrange = useCallback(() => {
    const el = world.current;
    const width = view.current?.clientWidth ?? 0;
    if (!el || !width) return;
    const small = width < 760;
    setNarrow(small);
    const grid = small ? NARROW : WIDE;
    let x = 0;
    let y = 0;
    places.current.clear();
    el.querySelectorAll<HTMLElement>('[data-block]').forEach((item) => {
      const h = item.offsetHeight;
      if (y > 0 && y + h > grid.height) {
        x += grid.width + grid.gap;
        y = 0;
      }
      item.style.left = `${x}px`;
      item.style.top = `${y}px`;
      places.current.set(item.dataset.block!, { x, y, h });
      y += h + (small ? 26 : 32);
    });
    if (following.current) aim();
  }, [aim]);

  useLayoutEffect(() => {
    inks.current.clear();
    arrange();
    const watch = new ResizeObserver(() => arrange());
    if (view.current) watch.observe(view.current);
    world.current?.querySelectorAll('[data-block]').forEach((item) => watch.observe(item));
    return () => watch.disconnect();
  }, [arrange, blocks, narrow]);

  useImperativeHandle(ref, () => ({
    focus(key) {
      focused.current = key;
      if (following.current) aim();
    },
    write(key, progress) {
      let ink = inks.current.get(key);
      if (!ink) {
        const root = world.current?.querySelector(`[data-write="${CSS.escape(key)}"]`);
        if (!root) return;
        ink = new Ink(root);
        inks.current.set(key, ink);
      }
      const tip = ink.write(progress);
      const marker = pen.current;
      const base = world.current?.getBoundingClientRect();
      if (!marker || !base) return;
      marker.style.opacity = tip ? '1' : '0';
      if (tip) marker.style.transform = `translate(${(tip.x - base.left) / camera.current.scale}px, ${(tip.y - base.top) / camera.current.scale}px)`;
    },
    lift() {
      if (pen.current) pen.current.style.opacity = '0';
    },
  }), [aim]);

  // Drag to move, scroll to move, pinch (or ctrl + scroll) to zoom.
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const fingers = new Map<number, { x: number; y: number }>();
    const wander = () => {
      following.current = false;
      setFree(true);
    };
    const zoom = (factor: number, cx: number, cy: number) => {
      const box = el.getBoundingClientRect();
      const now = camera.current;
      const scale = limit(now.scale * factor, 0.3, 2.6);
      const px = cx - box.left;
      const py = cy - box.top;
      camera.current = { scale, x: px - ((px - now.x) / now.scale) * scale, y: py - ((py - now.y) / now.scale) * scale };
    };
    const down = (event: PointerEvent) => {
      if (event.button > 0) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      el.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      const before = fingers.get(event.pointerId);
      if (!before) return;
      const now = { x: event.clientX, y: event.clientY };
      if (fingers.size === 1) {
        if (following.current && Math.hypot(now.x - before.x, now.y - before.y) < 4) return;
        camera.current = { ...camera.current, x: camera.current.x + now.x - before.x, y: camera.current.y + now.y - before.y };
      } else if (fingers.size === 2) {
        const other = [...fingers].find(([id]) => id !== event.pointerId)![1];
        const gap = Math.hypot(before.x - other.x, before.y - other.y) || 1;
        zoom(Math.hypot(now.x - other.x, now.y - other.y) / gap, (now.x + other.x) / 2, (now.y + other.y) / 2);
      }
      fingers.set(event.pointerId, now);
      wander();
      place(false);
    };
    const up = (event: PointerEvent) => fingers.delete(event.pointerId);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) zoom(Math.exp(-event.deltaY * 0.006), event.clientX, event.clientY);
      else camera.current = { ...camera.current, x: camera.current.x - event.deltaX, y: camera.current.y - event.deltaY };
      wander();
      place(false);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
    };
  }, [place]);

  return (
    <div ref={view} className={styles.view} data-testid="tutor-board">
      <div ref={world} className={styles.world} style={{ '--column': `${narrow ? NARROW.width : WIDE.width}px` } as React.CSSProperties}>
        {blocks.map((block) => (
          <section
            key={block.key}
            data-block={block.key}
            className={`${styles.block} ${block.tone ? styles[block.tone] : ''}`}
            aria-hidden={!inked.has(block.key) || undefined}
          >
            <div data-write={block.key} className={inked.has(block.key) ? styles.inked : styles.blank}>
              {block.label && <p className={styles.label}><Hand text={block.label} /></p>}
              <BoardItem show={block.show} picture={block.picture ?? null} />
            </div>
            {block.words && <p className={styles.words} data-on={inked.has(block.key) || undefined}>{block.words.replace(/\*\*/g, '')}</p>}
            {block.rings?.map((ring) => (
              <div key={ring.key} data-write={ring.key} className={inked.has(ring.key) ? styles.inked : styles.blank} aria-hidden="true">
                <svg data-ink="x" data-n="10" className={ring.style === 'circle' ? styles.ring : styles.underline} viewBox="0 0 100 100" preserveAspectRatio="none">
                  {ring.style === 'circle'
                    ? <path d="M12 20 C 40 -4, 92 2, 97 42 C 101 84, 60 101, 30 97 C 2 92, -4 48, 10 24 C 20 8, 48 3, 66 6" vectorEffect="non-scaling-stroke" />
                    : <path d="M1 40 C 30 15, 55 70, 99 35" vectorEffect="non-scaling-stroke" />}
                </svg>
              </div>
            ))}
          </section>
        ))}
        <div ref={pen} className={styles.pen} aria-hidden="true">
          <svg viewBox="0 0 64 64" width="58" height="58">
            <path d="M4 60 L12 38 L26 52 Z" fill="var(--ink)" />
            <path d="M12 38 L44 6 a7 7 0 0 1 10 0 l4 4 a7 7 0 0 1 0 10 L26 52 Z" fill="var(--accent)" />
            <path d="M38 12 L52 26" stroke="var(--paper)" strokeWidth="4" />
          </svg>
        </div>
      </div>
      {free && (
        <button
          type="button"
          className={styles.follow}
          style={{ bottom: bottom + 14 }}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => {
            following.current = true;
            setFree(false);
            aim();
          }}
        >
          <Locate size={16} aria-hidden="true" /> Follow Lockie
        </button>
      )}
    </div>
  );
}
