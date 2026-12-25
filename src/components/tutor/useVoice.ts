'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';

type Clip = string | null;
export type Speech = { url: string | null; text: string };

/** A short silent sound. Playing it inside the first tap lets phones play the lesson afterwards. */
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
let player: HTMLAudioElement | null = null;
/** One player for the whole visit: phones allow sound per player, so it must be the one that was tapped. */
const sharedPlayer = () => (player ??= new Audio());
export function unlockVoice() {
  const audio = sharedPlayer();
  audio.src = SILENCE;
  void audio.play().catch(() => {});
}
const readingTime = (text: string) => Math.max(2.2, text.split(/\s+/).length / 2.7);

/**
 * Plays one line at a time and reports how far it is, 0 to 1. Lines are fetched ahead of time.
 * If a line has no voice (no key, no network, limit reached) the same clock runs silently.
 */
export function useVoice() {
  const clips = useRef(new Map<string, Promise<Clip>>());
  const live = useRef<{ stop: () => void; pause: () => void; resume: () => void } | null>(null);
  const rate = useRef(1);
  const muted = useRef(false);

  const load = useCallback((url: string | null): Promise<Clip> => {
    if (!url) return Promise.resolve(null);
    const known = clips.current.get(url);
    if (known) return known;
    const job = fetch(url, { signal: AbortSignal.timeout(25000) })
      .then(async (response) => (response.status === 200 ? URL.createObjectURL(await response.blob()) : null))
      .catch(() => null)
      .then((clip) => {
        // A line that failed may work the next time it is played.
        if (!clip) clips.current.delete(url);
        return clip;
      });
    clips.current.set(url, job);
    return job;
  }, []);

  const stop = useCallback(() => {
    live.current?.stop();
    live.current = null;
  }, []);

  /** Resolves true when the line was heard to the end, false when something else took over. */
  const speak = useCallback(async (line: Speech, tick: (progress: number) => void, wait?: (loading: boolean) => void): Promise<boolean> => {
    stop();
    let cancelled = false;
    let paused = false;
    let finish: (heard: boolean) => void = () => {};
    const done = new Promise<boolean>((resolve) => { finish = resolve; });
    const player = sharedPlayer();
    let frame = 0;
    let voiced = false;
    const self = {
      stop() {
        cancelled = true;
        cancelAnimationFrame(frame);
        player.pause();
        finish(false);
      },
      pause() {
        paused = true;
        player.pause();
      },
      resume() {
        paused = false;
        if (voiced) void player.play().catch(() => {});
      },
    };
    live.current = self;

    const slow = setTimeout(() => wait?.(true), 350);
    const clip = await load(line.url);
    clearTimeout(slow);
    if (cancelled) return false;
    wait?.(false);

    if (clip) {
      player.src = clip;
      player.playbackRate = rate.current;
      player.muted = muted.current;
      try {
        if (!paused) await player.play();
        voiced = true;
      } catch {
        voiced = false;
      }
      if (cancelled) return false;
    }

    const guess = readingTime(line.text);
    let spent = 0;
    let before = performance.now();
    const step = (now: number) => {
      if (cancelled) return;
      if (!paused) spent += ((now - before) / 1000) * rate.current;
      before = now;
      const length = voiced && Number.isFinite(player.duration) && player.duration > 0 ? player.duration : guess;
      const progress = Math.min(1, (voiced ? player.currentTime : spent) / length);
      tick(progress);
      if (voiced ? player.ended : progress >= 1) {
        tick(1);
        finish(true);
      } else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return done;
  }, [load, stop]);

  useEffect(() => {
    const kept = clips.current;
    return () => {
      stop();
      for (const clip of kept.values()) void clip.then((url) => url && URL.revokeObjectURL(url));
      kept.clear();
    };
  }, [stop]);

  return useMemo(() => ({
    load,
    speak,
    stop,
    unlock: unlockVoice,
    pause: () => live.current?.pause(),
    resume: () => live.current?.resume(),
    setRate(value: number) {
      rate.current = value;
      sharedPlayer().playbackRate = value;
    },
    setMuted(value: boolean) {
      muted.current = value;
      sharedPlayer().muted = value;
    },
  }), [load, speak, stop]);
}
