'use client';
import Image from 'next/image';
import { Shimmer } from '@/components/ui/Shimmer';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Bookmark,
  Brain,
  ChevronLeft,
  ChevronRight,
  Download,
  LayoutGrid,
  Maximize,
  Minimize,
  Minus,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { ExplainSlidePanel } from '@/components/guide/ExplainSlidePanel';
import { ReportIssue } from '@/components/experience/ReportIssue';
import { SlideStack } from './SlideStack';
import { learningRequest } from './use-learning';
import { pageWord } from '@/lib/learning/vault.mjs';

type Manifest = {
  id: string;
  title: string;
  kind: string;
  pageCount: number;
  version: string;
  attribution: string;
  protected: boolean;
  downloadable?: boolean;
  lastPage?: number;
  lastZoom?: number;
};

const MAX_CACHED_SLIDES = 40;
const MIN_ZOOM = 10;
const MAX_ZOOM = 1000;

function clampZoom(z: number) {
  if (!Number.isFinite(z)) return 100;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z)));
}

function stepZoom(current: number, dir: -1 | 1) {
  const step = current < 50 ? 10 : current < 200 ? 25 : current < 500 ? 50 : 100;
  return clampZoom(current + dir * step);
}

type Slide = {
  version: string;
  controller: AbortController;
  promise: Promise<string>;
  url?: string;
  ready?: boolean;
};

function touchSlide(cache: Map<number, Slide>, number: number, entry: Slide) {
  cache.delete(number);
  cache.set(number, entry);
}

function evictSlides(cache: Map<number, Slide>, protect: Set<number>) {
  if (cache.size <= MAX_CACHED_SLIDES) return;
  for (const [number, entry] of cache) {
    if (cache.size <= MAX_CACHED_SLIDES) break;
    if (protect.has(number)) continue;
    entry.controller.abort();
    if (entry.url) URL.revokeObjectURL(entry.url);
    cache.delete(number);
  }
}

function preload(
  cache: Map<number, Slide>,
  base: string,
  version: string,
  number: number,
  prefetch = false,
  bypassHttpCache = false,
) {
  const cached = cache.get(number);
  if (cached && cached.version === version && !bypassHttpCache) {
    touchSlide(cache, number, cached);
    return cached.promise;
  }
  if (cached) {
    cached.controller.abort();
    if (cached.url) URL.revokeObjectURL(cached.url);
    cache.delete(number);
  }
  const controller = new AbortController();
  const entry: Slide = { version, controller, url: '', promise: Promise.resolve('') };
  entry.promise = (async () => {
    const response = await fetch(`${base}/pages/${number}?version=${encodeURIComponent(version)}`, {
      cache: bypassHttpCache ? 'no-store' : 'force-cache',
      signal: controller.signal,
      priority: prefetch ? 'low' : 'high',
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Preview unavailable.');
    }
    const blob = await response.blob();
    controller.signal.throwIfAborted();
    entry.url = URL.createObjectURL(blob);
    const image = new window.Image();
    image.src = entry.url;
    await image.decode();
    controller.signal.throwIfAborted();
    entry.ready = true;
    return entry.url;
  })().catch((error) => {
    if (entry.url) URL.revokeObjectURL(entry.url);
    if (cache.get(number) === entry) cache.delete(number);
    throw error;
  });
  cache.set(number, entry);
  return entry.promise;
}

const phone = '(max-width: 767px)';
const watchPhone = (change: () => void) => {
  const media = window.matchMedia(phone);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
};

export function DocumentViewer({
  resourceId,
  admin = false,
  privateDocument = false,
  initialPage = 1,
  expectedVersion,
  activeVersion,
  quizHref,
  saved,
  onSave,
  onClose,
}: {
  resourceId: string;
  admin?: boolean;
  privateDocument?: boolean;
  initialPage?: number;
  expectedVersion?: string;
  activeVersion?: string;
  /** Where "Quiz me" goes. Without it there is no quiz button. */
  quizHref?: string;
  saved?: boolean;
  /** Without it there is no bookmark button. */
  onSave?: () => void;
  onClose: () => void;
}) {
  const stack = useSyncExternalStore(watchPhone, () => window.matchMedia(phone).matches, () => false);
  const [versionHint] = useState(activeVersion);
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ active: boolean; x: number; y: number; left: number; top: number }>({
    active: false,
    x: 0,
    y: 0,
    left: 0,
    top: 0,
  });
  const touchState = useRef<{ dist: number; zoomStart: number; swipeX: number } | null>(null);

  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [page, setPage] = useState(initialPage > 0 ? initialPage : 1);
  const [zoom, setZoom] = useState(100);
  const [fitMode, setFitMode] = useState<'page' | 'width' | 'custom'>('page');
  const [display, setDisplay] = useState<{ url: string; page: number; scope: string } | null>(null);
  const [error, setError] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [reload, setReload] = useState(0);
  const [explain, setExplain] = useState<{ page: number; id: string } | null>(null);
  const [thumbsOpen, setThumbsOpen] = useState(false);

  const canExplain = !admin && !privateDocument;
  const base = admin
    ? `/api/admin/resources/${encodeURIComponent(resourceId)}`
    : `/api/student/${privateDocument ? 'study-documents' : 'resources'}/${encodeURIComponent(resourceId)}`;
  const scope = `${base}?reload=${reload}&version=${manifest?.version || versionHint || ''}`;
  const displayed = display?.scope === scope ? display : null;
  const loading = !error && (!displayed || displayed.page !== page);

  const navigate = (next: number) => {
    setError('');
    setPage(next);
  };

  const applyZoom = (nextZoom: number, nextFit: 'page' | 'width' | 'custom' = 'custom') => {
    setFitMode(nextFit);
    setZoom(clampZoom(nextZoom));
  };

  const images = useRef(new Map<number, Slide>());
  const version = manifest?.version;
  const loadSlide = useCallback((number: number, again: boolean) =>
    preload(images.current, base, version ?? '', number, false, again), [base, version]);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    if (!reload && versionHint) {
      const number = expectedVersion && expectedVersion !== versionHint ? 1 : Math.max(1, initialPage);
      void preload(images.current, base, versionHint, number).catch(() => {});
    }
    learningRequest(base + '/manifest', { signal: controller.signal })
      .then((value: Manifest) => {
        if (!controller.signal.aborted) {
          setManifest(value);
          const versionMismatch = Boolean(expectedVersion && expectedVersion !== value.version);
          const restored =
            !versionMismatch && initialPage <= 1 && value.lastPage && value.lastPage > 1
              ? value.lastPage
              : initialPage;
          setPage(versionMismatch ? 1 : Math.min(value.pageCount, Math.max(1, restored)));
          if (!versionMismatch && initialPage <= 1 && value.lastZoom && value.lastZoom !== 100) {
            setZoom(clampZoom(value.lastZoom));
            setFitMode('custom');
          }
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.message);
        }
      });
    return () => {
      controller.abort();
    };
  }, [base, reload, expectedVersion, initialPage, versionHint]);

  // Persist reading progress (last page + zoom) debounced
  useEffect(() => {
    if (admin || privateDocument || !manifest || manifest.id !== resourceId) return;
    const timer = window.setTimeout(() => {
      void fetch(`/api/student/resources/${encodeURIComponent(resourceId)}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lastPage: page, lastZoom: zoom }),
      }).catch(() => undefined);
    }, 550);
    return () => window.clearTimeout(timer);
  }, [admin, privateDocument, manifest, resourceId, page, zoom]);

  useEffect(() => {
    const cache = images.current;
    return () => {
      for (const entry of cache.values()) {
        entry.controller.abort();
        if (entry.url) URL.revokeObjectURL(entry.url);
      }
      cache.clear();
    };
  }, [scope]);

  useEffect(() => {
    if (!manifest || manifest.id !== resourceId) return;
    let active = true;
    const cache = images.current;
    const targets = [page + 1, page + 2, page + 3, page - 1].filter(
      (n) => n >= 1 && n <= manifest.pageCount,
    );
    const protect = new Set([page, ...targets]);
    void preload(cache, base, manifest.version, page, false, reload > 0)
      .then((url) => {
        if (!active) return;
        setDisplay({ url, page, scope });
        evictSlides(cache, protect);
        for (const target of targets) {
          void preload(cache, base, manifest.version, target, true, reload > 0).catch(() => {});
        }
      })
      .catch((err) => {
        if (!active) return;
        setDisplay(null);
        setError(err instanceof Error ? err.message : 'Preview unavailable.');
      });
    return () => {
      active = false;
    };
  }, [base, manifest, page, resourceId, scope, reload]);

  useEffect(() => {
    const change = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  const full = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await area.current?.requestFullscreen();
    } catch {
      setError(
        'Fullscreen is unavailable in this browser. You can still zoom and read here.',
      );
    }
  };

  const word = pageWord(manifest?.kind);
  const Word = word === 'slide' ? 'Slide' : 'Page';
  const icon = 'grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg hover:bg-[var(--surface-3)]';
  const action = 'inline-flex min-h-[50px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 text-[15px] font-bold md:min-h-10 md:flex-none md:px-4 md:text-sm';
  const actions = canExplain && (
    <>
      <button
        type="button"
        aria-controls="doc-viewer-explain-panel"
        onClick={() => setExplain({ page, id: crypto.randomUUID() })}
        className={`${action} bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]`}
      >
        <Sparkles size={17} aria-hidden /> Explain this {word}
      </button>
      {quizHref && (
        <Link href={quizHref} className={`${action} border-[1.5px] border-[var(--line)] font-semibold hover:border-[var(--accent)]`}>
          <Brain size={17} aria-hidden /> Quiz me
        </Link>
      )}
    </>
  );
  const control =
    'grid min-h-10 min-w-10 place-items-center rounded-lg px-2 py-1 hover:bg-[var(--surface-3)] disabled:opacity-30 disabled:cursor-not-allowed';

  return (
    <dialog
      ref={dialog}
      aria-label="Document preview"
      onCancel={onClose}
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-full max-w-none border-[var(--line-strong)] bg-[var(--bg)] p-0 text-[var(--text)] backdrop:bg-black/80 md:m-auto md:h-[94dvh] md:w-[calc(100%-24px)] md:max-w-7xl md:rounded-xl md:border"
    >
      <div
        ref={area}
        className="flex h-full min-h-0 flex-col bg-[var(--bg)]"
        onKeyDown={(event) => {
          const target = event.target as HTMLElement | null;
          if (
            target instanceof HTMLInputElement ||
            target instanceof HTMLTextAreaElement ||
            target?.isContentEditable
          ) {
            return;
          }
          if (event.key === 'ArrowRight' && manifest) {
            event.preventDefault();
            navigate(Math.min(manifest.pageCount, page + 1));
          }
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            navigate(Math.max(1, page - 1));
          }
          if ((event.ctrlKey || event.metaKey) && (event.key === '=' || event.key === '+')) {
            event.preventDefault();
            applyZoom(stepZoom(zoom, 1));
          }
          if ((event.ctrlKey || event.metaKey) && event.key === '-') {
            event.preventDefault();
            applyZoom(stepZoom(zoom, -1));
          }
        }}
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-2 py-2 sm:px-3">
          <button aria-label="Close document preview" onClick={onClose} className={icon}>
            <X size={21} />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-bold leading-tight">{manifest?.title || 'Document preview'}</h2>
            <button type="button" aria-expanded={thumbsOpen} disabled={!manifest || manifest.pageCount < 2}
              onClick={() => setThumbsOpen((open) => !open)} className="text-[13px] text-[var(--text-2)] md:pointer-events-none">
              {manifest ? `${Word} ${page} of ${manifest.pageCount}` : 'Opening…'}
            </button>
          </div>
          {canExplain && <ReportIssue icon context={{ page: '/vault', category: 'material', reference: resourceId }} />}
          {onSave && (
            <button type="button" aria-label="Save in this browser" title="Save in this browser" aria-pressed={saved} onClick={onSave} className={icon}>
              <Bookmark size={20} className={saved ? 'fill-[var(--accent)] text-[var(--accent)]' : ''} />
            </button>
          )}
          {manifest?.downloadable && canExplain && (
            <a href={`${base}/download`} aria-label="Download" title="Download" className={icon}><Download size={20} /></a>
          )}
        </header>

        {manifest && expectedVersion && manifest.version !== expectedVersion && (
          <p role="status" className="px-3 py-1.5 text-xs text-[var(--text-2)]">
            This source has a newer version. Showing the current file.
          </p>
        )}

        <div className="hidden shrink-0 flex-wrap items-center justify-center gap-1 border-b border-[var(--line)] px-2 py-1.5 text-xs md:flex">
          {manifest && manifest.pageCount > 1 && (
            <button
              type="button"
              aria-pressed={thumbsOpen}
              onClick={() => setThumbsOpen((v) => !v)}
              className={`${control} !flex items-center gap-1.5`}
              title={`All ${word}s`}
            >
              <LayoutGrid size={15} />
              <span>{Word}s</span>
            </button>
          )}
          <button
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => navigate(page - 1)}
            className={control}
          >
            <ChevronLeft size={17} />
          </button>
          <label className="inline-flex items-center gap-1">
            <span>{Word}</span>
            <input
              aria-label="Page number"
              type="number"
              min={1}
              max={manifest?.pageCount || 1}
              value={page}
              onChange={(e) =>
                navigate(
                  Math.min(
                    manifest?.pageCount || 1,
                    Math.max(1, Number(e.target.value) || 1),
                  ),
                )
              }
              className="w-12 rounded border border-[var(--line)] bg-[var(--surface)] px-1 py-1 text-center font-mono"
            />
            <span>of {manifest?.pageCount || '—'}</span>
          </label>
          <button
            aria-label="Next page"
            disabled={!manifest || page >= manifest.pageCount}
            onClick={() => navigate(page + 1)}
            className={control}
          >
            <ChevronRight size={17} />
          </button>

          <span className="mx-1 hidden h-4 w-px bg-[var(--line)] sm:inline-block" aria-hidden="true" />

          <button
            aria-label="Zoom out"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => applyZoom(stepZoom(zoom, -1))}
            className={control}
          >
            <Minus size={15} />
          </button>
          <label className="inline-flex items-center gap-0.5">
            <input
              aria-label="Zoom percentage"
              type="number"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              value={zoom}
              onChange={(e) => applyZoom(Number(e.target.value) || 100)}
              className="w-14 rounded border border-[var(--line)] bg-[var(--surface)] px-1 py-1 text-center font-mono text-xs"
            />
            <span>%</span>
          </label>
          <button
            aria-label="Zoom in"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => applyZoom(stepZoom(zoom, 1))}
            className={control}
          >
            <Plus size={15} />
          </button>

          <button
            type="button"
            onClick={() => applyZoom(100, 'page')}
            className={`hidden sm:inline-flex min-h-9 items-center rounded-lg px-2 text-xs ${
              fitMode === 'page' && zoom === 100 ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]' : 'hover:bg-[var(--surface-3)]'
            }`}
          >
            Fit Page
          </button>
          <button
            type="button"
            onClick={() => applyZoom(125, 'width')}
            className={`hidden sm:inline-flex min-h-9 items-center rounded-lg px-2 text-xs ${
              fitMode === 'width' ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]' : 'hover:bg-[var(--surface-3)]'
            }`}
          >
            Fit Width
          </button>
          <button
            aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen reading'}
            onClick={() => void full()}
            className={control}
          >
            {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>

          <span className="ml-auto flex items-center gap-2">{actions}</span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {thumbsOpen && manifest && (
            <nav
              aria-label="Pages index"
              className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-[var(--line)] bg-[var(--surface)] p-2 md:w-32 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r"
            >
              {Array.from({ length: manifest.pageCount }, (_, i) => i + 1).map((pNum) => (
                <button
                  key={pNum}
                  type="button"
                  onClick={() => navigate(pNum)}
                  className={`min-h-9 shrink-0 rounded-lg border px-2.5 py-1 text-left font-mono text-xs transition ${
                    pNum === page
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-bold text-[var(--text)]'
                      : 'border-[var(--line)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]'
                  }`}
                >
                  {Word} {pNum}
                </button>
              ))}
            </nav>
          )}

          <div
            ref={viewportRef}
            className={`min-h-0 flex-1 overflow-auto overscroll-contain p-2 sm:p-5 ${
              zoom > 100 ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            aria-busy={loading}
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 15 : -15;
                applyZoom(zoom + delta);
              }
            }}
            onMouseDown={(e) => {
              if (zoom <= 100 || !viewportRef.current) return;
              dragState.current = {
                active: true,
                x: e.clientX,
                y: e.clientY,
                left: viewportRef.current.scrollLeft,
                top: viewportRef.current.scrollTop,
              };
            }}
            onMouseMove={(e) => {
              if (!dragState.current.active || !viewportRef.current) return;
              viewportRef.current.scrollLeft = dragState.current.left - (e.clientX - dragState.current.x);
              viewportRef.current.scrollTop = dragState.current.top - (e.clientY - dragState.current.y);
            }}
            onMouseUp={() => {
              dragState.current.active = false;
            }}
            onMouseLeave={() => {
              dragState.current.active = false;
            }}
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                touchState.current = { dist: Math.hypot(dx, dy), zoomStart: zoom, swipeX: 0 };
              } else if (e.touches.length === 1 && zoom <= 105) {
                touchState.current = { dist: 0, zoomStart: zoom, swipeX: e.touches[0].clientX };
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && touchState.current && touchState.current.dist > 0) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const cur = Math.hypot(dx, dy);
                const scale = cur / touchState.current.dist;
                applyZoom(touchState.current.zoomStart * scale);
              }
            }}
            onTouchEnd={(e) => {
              if (
                touchState.current &&
                touchState.current.dist === 0 &&
                e.changedTouches.length === 1 &&
                manifest &&
                !stack &&
                zoom <= 105
              ) {
                const dx = e.changedTouches[0].clientX - touchState.current.swipeX;
                if (dx < -60 && page < manifest.pageCount) navigate(page + 1);
                if (dx > 60 && page > 1) navigate(page - 1);
              }
              touchState.current = null;
            }}
            onDoubleClick={() => applyZoom(zoom >= 150 ? 100 : 200, zoom >= 150 ? 'page' : 'custom')}
          >
            {stack && manifest && (
              <SlideStack viewport={viewportRef} count={manifest.pageCount} page={page} zoom={zoom}
                wide={word === 'slide'} label={`${Word} %n of ${manifest.title}`} load={loadSlide} onPage={setPage} />
            )}
            {loading && !(stack && manifest) && (
              displayed
                ? <p role="status" className="p-1 text-center text-sm text-[var(--text-2)]">Loading preview…</p>
                : <Shimmer label="Loading preview…" kind="chat" className="p-6" />
            )}
            {error && !(stack && manifest) && (
              <div
                role="alert"
                className="mx-auto max-w-md space-y-3 p-6 text-center text-sm"
              >
                <p>{error}</p>
                <button
                  className="inline-flex items-center gap-2 rounded border border-[var(--line)] p-2"
                  onClick={() => {
                    setError('');
                    setReload((v) => v + 1);
                  }}
                >
                  <RefreshCw size={14} />
                  Reload preview
                </button>
              </div>
            )}
            {displayed && !error && !stack && (
              <div
                className={zoom <= 100 && fitMode === 'page' ? 'flex h-full items-start justify-center' : undefined}
                style={{
                  width: `${zoom}%`,
                  minWidth: zoom > 100 ? `${zoom}%` : undefined,
                  maxWidth: 'none',
                  margin: '0 auto',
                }}
              >
                {/* Authenticated blob; never an original unwatermarked download URL. */}
                <Image
                  onContextMenu={(event) => event.preventDefault()}
                  draggable={false}
                  onError={() =>
                    setError(
                      'The page image could not be read. Reload the preview or ask the administrator to reprocess it.',
                    )
                  }
                  unoptimized
                  width={2000}
                  height={2000}
                  src={displayed.url}
                  loading="eager"
                  alt={`${manifest?.kind === 'pptx' || manifest?.kind === 'ppt' ? 'Slide' : 'Page'} ${displayed.page} of ${manifest?.title}`}
                  className={
                    zoom <= 100 && fitMode === 'page'
                      ? 'block h-full w-full select-none object-contain object-top'
                      : 'block h-auto w-full select-none rounded bg-white'
                  }
                />
              </div>
            )}
          </div>

          {canExplain && (
            <ExplainSlidePanel
              resourceId={resourceId}
              pageNumber={page}
              kindLabel={manifest?.kind}
              open={Boolean(explain)}
              asked={explain}
              onClose={() => setExplain(null)}
              onJumpToPage={(p) => navigate(p)}
            />
          )}
        </div>
        {canExplain && !explain && (
          <div className="flex shrink-0 gap-2 border-t border-[var(--line)] bg-[var(--surface)] px-3.5 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 md:hidden">{actions}</div>
        )}
      </div>
    </dialog>
  );
}
