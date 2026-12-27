'use client';

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

type Load = (page: number, again: boolean) => Promise<string>;

/** All slides under each other, so a phone reads a file by scrolling. Only the slides close by are loaded. */
export function SlideStack({ viewport, count, page, zoom, wide, label, load, onPage }: {
  viewport: RefObject<HTMLDivElement | null>;
  count: number;
  page: number;
  zoom: number;
  wide: boolean;
  /** Picture text, with %n for the number. */
  label: string;
  load: Load;
  onPage: (page: number) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const seen = useRef(0);
  const landed = useRef(-1);
  const zoomed = useRef(zoom);
  const shaped = useRef(false);
  const [ratio, setRatio] = useState(wide ? 16 / 9 : 1 / 1.414);

  // Go to the slide when someone jumps to it, and stay on it when the real slide shape is known.
  useLayoutEffect(() => {
    seen.current = 0;
  }, [ratio]);
  useLayoutEffect(() => {
    if (seen.current === page) return;
    seen.current = page;
    const slide = list.current?.children[page - 1] as HTMLElement | undefined;
    if (slide) viewport.current?.scrollTo(0, slide.offsetTop);
    landed.current = viewport.current?.scrollTop ?? -1;
  }, [page, ratio, viewport]);
  useLayoutEffect(() => {
    const area = viewport.current;
    if (!area || zoomed.current === zoom) return;
    const change = zoom / zoomed.current;
    const [left, top] = [area.scrollLeft + area.clientWidth / 2, area.scrollTop + area.clientHeight / 2];
    zoomed.current = zoom;
    area.scrollTo(left * change - area.clientWidth / 2, top * change - area.clientHeight / 2);
  }, [zoom, viewport]);

  useEffect(() => {
    const area = viewport.current;
    if (!area) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      // Still where the last jump landed: the student has not scrolled yet.
      if (Math.abs(area.scrollTop - landed.current) < 2) return;
      landed.current = -1;
      const line = area.scrollTop + area.clientHeight * 0.2;
      const slides = [...(list.current?.children ?? [])] as HTMLElement[];
      const atEnd = area.scrollTop > 0 && area.scrollTop + area.clientHeight >= area.scrollHeight - 4;
      let now = 1;
      for (const [i, slide] of slides.entries()) if (slide.offsetTop <= line) now = i + 1;
      if (atEnd) now = slides.length;
      if (now === seen.current) return;
      seen.current = now;
      onPage(now);
    };
    const scrolled = () => { frame ||= requestAnimationFrame(read); };
    area.addEventListener('scroll', scrolled, { passive: true });
    return () => { area.removeEventListener('scroll', scrolled); cancelAnimationFrame(frame); };
  }, [viewport, onPage]);

  const shape = (value: number) => {
    if (shaped.current) return;
    shaped.current = true;
    setRatio(value);
  };

  return (
    <div ref={list} className="relative grid gap-3" style={{ width: `${zoom}%` }}>
      {Array.from({ length: count }, (_, i) => i + 1).map((number) => (
        <div key={number} className="overflow-hidden rounded-[10px] bg-white" style={{ minHeight: 40 }}>
          {Math.abs(number - page) <= 3
            ? <StackSlide number={number} load={load} ratio={ratio} label={label.replace('%n', String(number))} onShape={shape} />
            : <div style={{ aspectRatio: ratio }} />}
        </div>
      ))}
    </div>
  );
}

function StackSlide({ number, load, ratio, label, onShape }: {
  number: number; load: Load; ratio: number; label: string; onShape: (ratio: number) => void;
}) {
  const [picture, setPicture] = useState<{ url: string; failed: boolean }>({ url: '', failed: false });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let active = true;
    load(number, tries > 0)
      .then((url) => { if (active) setPicture({ url, failed: false }); })
      .catch(() => { if (active) setPicture({ url: '', failed: true }); });
    return () => { active = false; };
  }, [number, load, tries]);
  if (picture.url) return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={picture.url} alt={label} draggable={false} className="block h-auto w-full select-none"
      onContextMenu={(event) => event.preventDefault()}
      onLoad={(event) => { const { naturalWidth: w, naturalHeight: h } = event.currentTarget; if (w && h) onShape(Math.round((w / h) * 100) / 100); }} />
  );
  return (
    <div className="grid place-items-center text-[#5B6B7A]" style={{ aspectRatio: ratio }}>
      {picture.failed
        ? <button type="button" className="min-h-11 rounded-xl border border-[#B7C8D3] px-4 text-sm font-semibold text-[#202B36]" onClick={() => setTries((n) => n + 1)}>Could not load. Tap to retry</button>
        : <span className="text-sm">{number}</span>}
    </div>
  );
}
