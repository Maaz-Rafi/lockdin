'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

export default function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} aria-labelledby={heading} onCancel={event => { event.preventDefault(); onClose(); }}
    className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto overscroll-contain rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-4 text-[var(--text)] shadow-2xl backdrop:bg-black/75 sm:p-6">
    <h2 id={heading} className="mb-4 break-words text-xl font-bold">{title}</h2>
    {children}
  </dialog>;
}
