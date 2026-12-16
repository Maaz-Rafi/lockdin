'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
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
};
const MAX_CACHED_SLIDES = 30;
type Slide = { version: string; controller: AbortController; promise: Promise<string>; url?: string; ready?: boolean };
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
function preload(cache: Map<number, Slide>, base: string, version: string, number: number, prefetch = false) {
  const cached = cache.get(number);
  if (cached && cached.version === version) {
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
      cache: 'no-store', signal: controller.signal, priority: prefetch ? 'low' : 'high',
    });
    if (!response.ok) {
      const data = await response.json();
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
  const dialog = useRef<HTMLDialogElement>(null),
    area = useRef<HTMLDivElement>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null),
    [page, setPage] = useState(1),
    [zoom, setZoom] = useState(100),
    [display, setDisplay] = useState<{ url: string; page: number; scope: string } | null>(null),
    [error, setError] = useState(''),
    [fullscreen, setFullscreen] = useState(false),
    [reload, setReload] = useState(0),
    [explainOpen, setExplainOpen] = useState(false);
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
      .then((value) => {
        if (!controller.signal.aborted) {
          setManifest(value);
          setPage(expectedVersion && expectedVersion !== value.version
            ? 1 : Math.min(value.pageCount, Math.max(1, initialPage)));
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setError(error.message);
        }
      });
    return () => {
      controller.abort();
    };
  }, [base, reload, expectedVersion, initialPage, versionHint]);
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
    void preload(cache, base, manifest.version, page).then((url) => {
      if (!active) return;
      setDisplay({ url, page, scope });
      evictSlides(cache, protect);
      for (const target of targets) {
        void preload(cache, base, manifest.version, target, true).catch(() => {});
      }
    }).catch((error) => {
      if (!active) return;
      setDisplay(null);
      setError(error instanceof Error ? error.message : 'Preview unavailable.');
    });
    return () => { active = false; };
  }, [base, manifest, page, resourceId, scope]);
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
    'grid min-h-11 min-w-11 place-items-center rounded-lg p-2 hover:bg-[var(--surface-3)] disabled:opacity-30 disabled:cursor-not-allowed';
  return (
    <dialog
      ref={dialog}
      aria-label="Document preview"
      onCancel={onClose}
      onClose={onClose}
      className="m-auto h-[90dvh] w-[calc(100%-16px)] max-w-6xl rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] p-0 text-[var(--text)] backdrop:bg-black/80"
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
        }}
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] p-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-medium">
              {manifest?.title || 'Document preview'}
            </h2>
            <p className="text-xs text-[var(--text-2)]">
              View only
              {manifest?.attribution ? ` · ${manifest.attribution}` : ''}
              {manifest?.protected ? ' · Personalised watermark' : ''}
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
          <p role="status" className="px-3 py-2 text-xs text-[var(--text-2)]">
            This source has a newer version. The viewer is showing the current file.
          </p>
        )}
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-1 border-b border-[var(--line)] p-2 text-xs">
          <button
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => navigate(page - 1)}
            className={control}
          >
            <ChevronLeft size={17} />
          </button>
          <label>
            Page{' '}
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
              className="w-12 rounded border border-[var(--line)] bg-[var(--surface)] px-1 py-1 text-center"
            />{' '}
            of {manifest?.pageCount || '—'}
          </label>
          <button
            aria-label="Next page"
            disabled={!manifest || page >= manifest.pageCount}
            onClick={() => navigate(page + 1)}
            className={control}
          >
            <ChevronRight size={17} />
          </button>
          <button
            aria-label="Zoom out"
            disabled={zoom <= 50}
            onClick={() => setZoom((z) => z - 25)}
            className={control}
          >
            <Minus size={16} />
          </button>
          <span className="w-10 text-center">{zoom}%</span>
          <button
            aria-label="Zoom in"
            disabled={zoom >= 250}
            onClick={() => setZoom((z) => z + 25)}
            className={control}
          >
            <Plus size={16} />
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
              className={`ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                explainOpen
                  ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--text)]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--line-strong)]'
              }`}
            >
              <Sparkles size={14} />
              <span>{manifest?.kind?.toLowerCase().includes('ppt') ? 'Explain this PPT' : 'Explain this document'}</span>
            </button>
          )}
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div
          className="min-h-0 flex-1 overflow-auto overscroll-contain p-2 sm:p-5"
          aria-busy={loading}
        >
          {loading && (
            <p
              role="status"
              className={`${displayed ? "p-1" : "p-10"} text-center text-sm text-[var(--text-2)]`}
            >
              Loading preview…
            </p>
          )}
          {error && (
            <div
              role="alert"
              className="mx-auto max-w-md p-6 text-center text-sm space-y-3"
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
              className={zoom <= 100 ? 'flex h-full items-start justify-center' : undefined}
              style={{
                width: `${zoom}%`,
                minWidth: zoom > 100 ? `${zoom}%` : undefined,
                maxWidth: 'none',
                margin: '0 auto',
              }}
            >
              {/* Authenticated blob with server-baked watermark; never an original document URL. */}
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
                className={zoom <= 100 ? "block h-full w-full select-none object-contain object-top" : "block h-auto w-full select-none rounded bg-white"}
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
