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
  X,
} from 'lucide-react';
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
export function DocumentViewer({
  resourceId,
  admin = false,
  initialPage = 1,
  expectedVersion,
  onClose,
}: {
  resourceId: string;
  admin?: boolean;
  initialPage?: number;
  expectedVersion?: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    area = useRef<HTMLDivElement>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null),
    [page, setPage] = useState(1),
    [zoom, setZoom] = useState(100),
    [url, setUrl] = useState(''),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true),
    [fullscreen, setFullscreen] = useState(false),
    [reload, setReload] = useState(0);
  const base = admin
    ? `/api/admin/resources/${encodeURIComponent(resourceId)}`
    : `/api/student/resources/${encodeURIComponent(resourceId)}`;
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let live = true;
    learningRequest(base + '/manifest')
      .then((value) => {
        if (live) {
          setManifest(value);
          setPage(expectedVersion && expectedVersion !== value.version
            ? 1 : Math.min(value.pageCount, Math.max(1, initialPage)));
        }
      })
      .catch((error) => {
        if (live) {
          setError(error.message);
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [base, reload, expectedVersion, initialPage]);
  useEffect(() => {
    if (!manifest) return;
    const controller = new AbortController();
    let objectUrl = '';
    async function load() {
      setLoading(true);
      setError('');
      setUrl('');
      try {
        const response = await fetch(
          `${base}/pages/${page}?version=${manifest!.version}`,
          { cache: 'no-store', signal: controller.signal },
        );
        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || 'Preview unavailable.');
        }
        objectUrl = URL.createObjectURL(await response.blob());
        if (!controller.signal.aborted) setUrl(objectUrl);
      } catch (error) {
        if (!controller.signal.aborted)
          setError(
            error instanceof Error ? error.message : 'Preview unavailable.',
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [base, manifest, page, reload]);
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
    'p-2 rounded-lg hover:bg-[#2A2C35] disabled:opacity-30 disabled:cursor-not-allowed';
  return (
    <dialog
      ref={dialog}
      aria-label="Document preview"
      onCancel={onClose}
      onClose={onClose}
      className="m-auto h-[90dvh] w-[calc(100%-16px)] max-w-6xl rounded-xl border border-[#3A3D4A] bg-[#111218] p-0 text-[#F1F2F4] backdrop:bg-black/80"
    >
      <div
        ref={area}
        className="flex h-full min-h-0 flex-col bg-[#111218]"
        onKeyDown={(event) => {
          if (event.target instanceof HTMLInputElement) return;
          if (event.key === 'ArrowRight' && manifest) {
            event.preventDefault();
            setPage((p) => Math.min(manifest.pageCount, p + 1));
          }
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            setPage((p) => Math.max(1, p - 1));
          }
        }}
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#2A2C35] p-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-medium">
              {manifest?.title || 'Document preview'}
            </h2>
            <p className="text-[10px] text-[#9B9CAA]">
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
          <p role="status" className="px-3 py-2 text-xs text-[#B2B5C2]">
            This source has a newer version. The viewer is showing the current file.
          </p>
        )}
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-1 border-b border-[#2A2C35] p-2 text-xs">
          <button
            aria-label="Previous page"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => p - 1)}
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
                setPage(
                  Math.min(
                    manifest?.pageCount || 1,
                    Math.max(1, Number(e.target.value) || 1),
                  ),
                )
              }
              className="w-12 rounded border border-[#2A2C35] bg-[#1D1F26] px-1 py-1 text-center"
            />{' '}
            of {manifest?.pageCount || '—'}
          </label>
          <button
            aria-label="Next page"
            disabled={!manifest || page >= manifest.pageCount || loading}
            onClick={() => setPage((p) => p + 1)}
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
        </div>
        <div
          className="min-h-0 flex-1 overflow-auto overscroll-contain p-2 sm:p-5"
          aria-busy={loading}
        >
          {loading && (
            <p
              role="status"
              className="p-10 text-center text-sm text-[#9B9CAA]"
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
                className="inline-flex items-center gap-2 rounded border border-[#2A2C35] p-2"
                onClick={() => {
                  setError('');
                  setLoading(true);
                  setReload((v) => v + 1);
                }}
              >
                <RefreshCw size={14} />
                Reload preview
              </button>
            </div>
          )}
          {url && !loading && !error && (
            <div
              style={{
                width: `${zoom}%`,
                minWidth: zoom > 100 ? `${zoom}%` : undefined,
                maxWidth: 'none',
                margin: '0 auto',
              }}
            >
              {/* Authenticated blob; never an original document URL. */}
              <Image
                onError={() =>
                  setError(
                    'The page image could not be read. Reload the preview or ask the administrator to reprocess it.',
                  )
                }
                unoptimized
                width={2000}
                height={2000}
                src={url}
                alt={`${manifest?.kind === 'pptx' || manifest?.kind === 'ppt' ? 'Slide' : 'Page'} ${page} of ${manifest?.title}`}
                className="block h-auto w-full rounded bg-white"
              />
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
