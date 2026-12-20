'use client';

import React, { useEffect, useRef, useState } from 'react';

export function ScrollReveal({
  children,
  className = '',
  delayMs = 0,
  direction = 'up',
}: {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
  direction?: 'up' | 'left' | 'right';
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      const t = globalThis.setTimeout(() => setRevealed(true), 0);
      return () => globalThis.clearTimeout(t);
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const t = window.setTimeout(() => setRevealed(true), 0);
      return () => window.clearTimeout(t);
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92 && rect.bottom > 0) {
      const t = window.setTimeout(() => setRevealed(true), 0);
      return () => window.clearTimeout(t);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setRevealed(true);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -32px 0px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-reveal-dir={direction}
      data-revealed={revealed ? 'true' : 'false'}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`lp-reveal ${className}`}
    >
      {children}
    </div>
  );
}

export function TiltStickerCard({
  children,
  className = '',
  restRotateDeg = 0,
  floatDelayMs = 0,
}: {
  children: React.ReactNode;
  className?: string;
  restRotateDeg?: number;
  floatDelayMs?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [hoverTilt, setHoverTilt] = useState<{ rx: number; ry: number; active: boolean }>({
    rx: 0,
    ry: 0,
    active: false,
  });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
    const py = (e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
    setHoverTilt({
      rx: Number((-py * 6.5).toFixed(2)),
      ry: Number((px * 6.5).toFixed(2)),
      active: true,
    });
  };

  const handleLeave = () => {
    setHoverTilt({ rx: 0, ry: 0, active: false });
  };

  const transformStyle: React.CSSProperties = hoverTilt.active
    ? {
        transform: `perspective(720px) rotateX(${hoverTilt.rx}deg) rotateY(${hoverTilt.ry}deg) translateY(-4px) scale(1.015)`,
        transition: 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)',
      }
    : {
        ['--sticker-rot' as string]: `${restRotateDeg}deg`,
        animationDelay: `${floatDelayMs}ms`,
      };

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={transformStyle}
      className={`lp-sticker ${hoverTilt.active ? 'lp-sticker-active' : ''} ${className}`}
    >
      {children}
    </div>
  );
}
