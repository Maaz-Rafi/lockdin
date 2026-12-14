'use client';

import dynamic from 'next/dynamic';

export const DocumentViewer = dynamic(
  () => import('./DocumentViewer').then((module) => module.DocumentViewer),
  { ssr: false, loading: () => <p role="status" className="fixed bottom-4 right-4 z-50 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-4 py-2">Loading preview…</p> },
);
