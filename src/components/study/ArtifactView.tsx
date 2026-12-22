'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Maximize2, X } from 'lucide-react';
import styles from './StudyWorkspace.module.css';

export function ArtifactView({ active, children }: { active: boolean; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (expanded) dialog.current?.showModal();
  }, [expanded]);
  return <>
    {active && <button className="mb-4 flex items-center gap-2 text-xs text-[var(--accent-text)] hover:text-[var(--text)]" onClick={() => setExpanded(true)}><Maximize2 size={14} />Expand artifact</button>}
    {!expanded && <div className={styles.artifact}>{children}</div>}
    {expanded && <dialog ref={dialog} aria-label="Study artifact" onCancel={() => setExpanded(false)} onClose={() => setExpanded(false)}
      className="m-auto w-[calc(100%-32px)] max-w-4xl max-h-[85dvh] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-0 text-[var(--text)] backdrop:bg-black/75">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--line)] bg-[var(--surface)] px-5 py-3 text-sm">
        <span>Study artifact</span><button aria-label="Close expanded artifact" onClick={() => { dialog.current?.close(); setExpanded(false); }} className="rounded-lg p-2 hover:bg-[var(--surface-3)]"><X size={18} /></button>
      </header>
      <div className={`${styles.artifact} p-5 sm:p-8`}>{children}</div>
    </dialog>}
  </>;
}
