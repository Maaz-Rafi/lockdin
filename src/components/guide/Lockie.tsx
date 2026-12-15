'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { LOCKIE_DEFAULT_MANIFEST, resolveLockieAsset, resolveLockieMotion } from '@/lib/guide/lockie.mjs';
import styles from './Lockie.module.css';

export type LockieState =
  | 'idle'
  | 'greeting'
  | 'thinking'
  | 'working'
  | 'talking'
  | 'pointing'
  | 'thumbsup'
  | 'celebrating'
  | 'concerned'
  | 'sleeping'
  | 'focused'
  | 'logo'
  | 'fullbody-front'
  | 'fullbody-three-quarter'
  | 'fullbody-side';

export type MotionIntensity = 'full' | 'reduced' | 'off';

export const MOTION_INTENSITY_KEY = 'lockdin-motion-intensity';

let cachedManifest: typeof LOCKIE_DEFAULT_MANIFEST | null = null;
let cachedEnabled = true;
let cachedServerMotion: MotionIntensity | null = null;

function subscribeReducedMotion(cb: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const m = window.matchMedia('(prefers-reduced-motion: reduce)');
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
}

export function useReducedMotionPreference(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) || false,
    () => false,
  );
}

function subscribeMotionSetting(cb: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('storage', cb);
  window.addEventListener('lockdin-motion-changed', cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener('lockdin-motion-changed', cb);
  };
}

export function setLockieMotionIntensity(value: MotionIntensity) {
  try {
    localStorage.setItem(MOTION_INTENSITY_KEY, value);
    window.dispatchEvent(new Event('lockdin-motion-changed'));
  } catch {
    // Ignore storage errors
  }
}

export function useLockieMotionIntensity(defaultSetting: MotionIntensity = 'full'): MotionIntensity {
  return useSyncExternalStore(
    subscribeMotionSetting,
    () => {
      try {
        const raw = localStorage.getItem(MOTION_INTENSITY_KEY);
        if (raw === 'full' || raw === 'reduced' || raw === 'off') return raw;
      } catch {
        // Ignore storage errors
      }
      return defaultSetting;
    },
    () => defaultSetting,
  );
}

interface LockieProps {
  state?: LockieState;
  size?: number | 'sm' | 'md' | 'lg' | 'xl';
  message?: string | null;
  isWorking?: boolean;
  isSpeaking?: boolean;
  className?: string;
}

const SIZE_MAP: Record<'sm' | 'md' | 'lg' | 'xl', number> = {
  sm: 120,
  md: 160,
  lg: 220,
  xl: 270,
};

export function Lockie({
  state = 'idle',
  size = 'md',
  message = null,
  isWorking = false,
  isSpeaking = false,
  className = '',
}: LockieProps) {
  const [manifest, setManifest] = useState(cachedManifest ?? LOCKIE_DEFAULT_MANIFEST);
  const [avatarEnabled, setAvatarEnabled] = useState(cachedEnabled);
  const [serverMotion, setServerMotion] = useState<MotionIntensity | null>(cachedServerMotion);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [isVisible, setIsVisible] = useState(true);
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });
  const stageRef = useRef<HTMLDivElement>(null);

  const prefersReducedMotion = useReducedMotionPreference();
  const motionIntensity = useLockieMotionIntensity(serverMotion ?? 'full');

  useEffect(() => {
    if (cachedManifest) return;
    let active = true;
    fetch('/api/guide/avatar/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((cfg) => {
        if (!active || !cfg || typeof cfg !== 'object') return;
        cachedEnabled = cfg.enabled !== false;
        cachedServerMotion =
          cfg.motion_intensity === 'off'
            ? 'off'
            : cfg.motion_intensity === 'low'
              ? 'reduced'
              : 'full';
        setAvatarEnabled(cachedEnabled);
        setServerMotion(cachedServerMotion);
        if (cfg.manifest?.states) {
          cachedManifest = cfg.manifest;
          setManifest(cfg.manifest);
          return;
        }
        return fetch('/lockie/manifest.json')
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (active && data && typeof data === 'object' && data.states) {
              cachedManifest = data;
              setManifest(data);
            }
          });
      })
      .catch(() => {
        fetch('/lockie/manifest.json')
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (active && data && typeof data === 'object' && data.states) {
              cachedManifest = data;
              setManifest(data);
            }
          })
          .catch(() => {});
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        setIsVisible(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const numericSize = typeof size === 'number' ? size : SIZE_MAP[size] ?? 160;
  const asset = useMemo(
    () => resolveLockieAsset(state, manifest, numericSize),
    [state, manifest, numericSize],
  );
  const motion = useMemo(
    () => resolveLockieMotion({ prefersReducedMotion, motionIntensity, isVisible }),
    [prefersReducedMotion, motionIntensity, isVisible],
  );

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!motion.allowTilt || event.pointerType !== 'mouse' || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const dx = ((event.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const dy = ((event.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    setTilt({
      rx: Math.max(-5, Math.min(5, -dy * 5)),
      ry: Math.max(-5, Math.min(5, dx * 5)),
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0 });

  const stateClass = !motion.allowAmbientLoop
    ? styles.staticNoMotion
    : state === 'greeting'
      ? styles.stateGreeting
      : state === 'thinking'
        ? styles.stateThinking
        : state === 'working' && isWorking
          ? styles.stateWorking
          : state === 'talking' && isSpeaking
            ? styles.stateTalking
            : state === 'pointing'
              ? styles.statePointing
              : state === 'celebrating' || state === 'thumbsup'
                ? styles.stateCelebrating
                : state === 'concerned'
                  ? styles.stateConcerned
                  : state === 'sleeping'
                    ? styles.stateSleeping
                    : state === 'focused'
                      ? styles.stateFocused
                      : `${styles.stateIdle} ${styles.mobileSway}`;

  const imageBroken = !asset.src || failedSrc === asset.src;

  return (
    <div
      ref={stageRef}
      data-testid="lockie-avatar"
      data-lockie-state={asset.state}
      data-reduced-motion={!motion.allowAmbientLoop}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      className={`${styles.lockieStage} ${className}`}
    >
      {message && (state === 'greeting' || state === 'talking' || state === 'concerned') && (
        <div role="status" className={styles.bubble}>
          {message}
        </div>
      )}

      {state === 'thinking' && (
        <div aria-label="Lockie is thinking" className={styles.bubble}>
          <span className={styles.thinkingDots}>
            <span className={styles.thinkingDot} />
            <span className={styles.thinkingDot} />
            <span className={styles.thinkingDot} />
          </span>
        </div>
      )}

      <div
        className={`${styles.lockieFigure} ${styles.lockieFadeIn}`}
        style={{
          width: asset.width,
          height: asset.height,
          aspectRatio: `${asset.nativeWidth} / ${asset.nativeHeight}`,
          transform:
            motion.allowTilt && (tilt.rx !== 0 || tilt.ry !== 0)
              ? `perspective(600px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`
              : undefined,
        }}
      >
        <div className={styles.lockieGlow} aria-hidden="true" />

        {motion.allowParticles && (state === 'celebrating' || state === 'thumbsup') && (
          <>
            <span
              aria-hidden="true"
              className={styles.sparkle}
              style={{ top: '8%', left: '12%', background: 'var(--accent)' }}
            />
            <span
              aria-hidden="true"
              className={styles.sparkle}
              style={{ top: '12%', right: '14%', background: 'var(--blue)', animationDelay: '350ms' }}
            />
          </>
        )}

        {motion.allowAmbientLoop && state === 'sleeping' && (
          <span className={styles.sleepZ} aria-hidden="true">
            z z
          </span>
        )}

        <div className={`w-full h-full flex items-center justify-center ${stateClass}`}>
          {!avatarEnabled || imageBroken ? (
            <div
              role="img"
              aria-label={asset.alt}
              className={styles.lockieFallback}
              style={{ width: Math.min(asset.width, 120), height: Math.min(asset.width, 120), fontSize: 32 }}
            >
              L
            </div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={asset.src}
              src={asset.src!}
              alt={asset.alt}
              width={asset.width}
              height={asset.height}
              loading={asset.preload ? 'eager' : 'lazy'}
              decoding="async"
              fetchPriority={asset.preload ? 'high' : 'auto'}
              draggable={false}
              className={styles.lockieImage}
              onError={() => setFailedSrc(asset.src)}
            />
          )}
        </div>
      </div>

      {state === 'working' && isWorking && motion.allowAmbientLoop && (
        <div className={styles.workingBar} aria-hidden="true">
          <div className={styles.workingFill} />
        </div>
      )}
    </div>
  );
}
