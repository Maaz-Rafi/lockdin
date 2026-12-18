'use client';

import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, FileText } from 'lucide-react';

export interface SourceItem {
  id?: string;
  label: string;
  resourceId?: string;
  pageNumber?: number | null;
}

export function SourcesExpander({
  sources,
  onOpenSource,
  className = '',
}: {
  sources: SourceItem[];
  onOpenSource?: (item: SourceItem) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  if (!Array.isArray(sources) || sources.length === 0) return null;

  const unique = sources.filter(
    (item, idx, arr) =>
      arr.findIndex(
        (other) =>
          other.label === item.label &&
          other.resourceId === item.resourceId &&
          other.pageNumber === item.pageNumber,
      ) === idx,
  );

  return (
    <div className={`border-t border-[var(--line)] pt-2.5 ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-1 text-xs font-semibold text-[var(--blue-on-surface)] transition hover:border-[var(--blue)]"
      >
        <BookOpen className="h-3.5 w-3.5 shrink-0" />
        <span>Sources ({unique.length})</span>
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>

      {open && (
        <ul className="mt-2 space-y-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5">
          {unique.map((src, idx) => (
            <li key={`${src.id || src.resourceId || src.label}-${idx}`}>
              {onOpenSource && src.resourceId ? (
                <button
                  type="button"
                  onClick={() => onOpenSource(src)}
                  className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--blue-on-surface)] transition hover:bg-[var(--surface-2)] hover:underline"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{src.label}</span>
                </button>
              ) : (
                <span className="flex min-h-9 items-center gap-2 px-2 py-1 text-xs text-[var(--text-2)]">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--blue-on-surface)]" />
                  <span className="truncate">{src.label}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
