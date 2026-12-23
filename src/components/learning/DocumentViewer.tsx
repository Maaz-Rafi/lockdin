'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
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
import { learningRequest } from './use-learning';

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

export function DocumentViewer({
  resourceId,
  admin = false,
  privateDocument = false,
  initialPage = 1,
  expectedVersion,
  activeVersion,
  onClose,
}: {
  resourceId: string;
  admin?: boolean;
  privateDocument?: boolean;
  initialPage?: number;
  expectedVersion?: string;
  activeVersion?: string;
  onClose: () => void;
}) {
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
  const [explainOpen, setExplainOpen] = useState(false);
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

  const control =
    'grid min-h-10 min-w-10 place-items-center rounded-lg px-2 py-1 hover:bg-[var(--surface-3)] disabled:opacity-30 disabled:cursor-not-allowed';

  return (
    <dialog
      ref={dialog}
      aria-label="Document preview"
      onCancel={onClose}
      onClose={onClose}
      className="m-auto h-[92dvh] w-[calc(100%-12px)] max-w-6xl rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] p-0 text-[var(--text)] backdrop:bg-black/80"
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
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] p-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">
              {manifest?.title || 'Document preview'}
            </h2>
            <p className="text-xs text-[var(--text-2)]">
              {manifest?.downloadable ? 'Download available' : 'Preview'}
              {manifest?.attribution ? ` · ${manifest.attribution}` : ''}
            </p>
          </div>
          <button
            aria-label="Close document preview"
            onClick={onClose}
            className={control}
          >
            <X size={18} />
          </button>
        </header>

        {manifest && expectedVersion && manifest.version !== expectedVersion && (
          <p role="status" className="px-3 py-1.5 text-xs text-[var(--text-2)]">
            This source has a newer version. Showing the current file.
          </p>
        )}

        <div className="flex shrink-0 flex-wrap items-center justify-center gap-1 border-b border-[var(--line)] px-2 py-1.5 text-xs">
          {manifest && manifest.pageCount > 1 && (
            <button
              type="button"
              aria-pressed={thumbsOpen}
              onClick={() => setThumbsOpen((v) => !v)}
              className={`${control} gap-1 flex`}
              title="Toggle slide/page list"
            >
              <LayoutGrid size={15} />
              <span className="hidden sm:inline">Pages</span>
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
            <span>Page</span>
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
            type="button"
            onClick={() => applyZoom(100, 'custom')}
            className="hidden sm:inline-flex min-h-9 items-center rounded-lg px-2 text-xs hover:bg-[var(--surface-3)]"
          >
            100%
          </button>

          <button
            aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen reading'}
            onClick={() => void full()}
            className={control}
          >
            {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>

          {canExplain && (
            <button
              type="button"
              aria-expanded={explainOpen}
              aria-controls="doc-viewer-explain-panel"
              onClick={() => setExplainOpen((v) => !v)}
              className={`ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                explainOpen
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--line-strong)]'
              }`}
            >
              <Sparkles size={14} />
              <span>{manifest?.kind?.toLowerCase().includes('ppt') ? 'Explain this PPT' : 'Explain this document'}</span>
            </button>
          )}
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
                  {manifest.kind?.includes('ppt') ? `Slide ${pNum}` : `Page ${pNum}`}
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
            {loading && (
              <p
                role="status"
                className={`${displayed ? 'p-1' : 'p-10'} text-center text-sm text-[var(--text-2)]`}
              >
                Loading preview…
              </p>
            )}
            {error && (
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
            {displayed && !error && (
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
              open={explainOpen}
              onClose={() => setExplainOpen(false)}
              onJumpToPage={(p) => navigate(p)}
            />
          )}
        </div>
      </div>
    </dialog>
  );
}
