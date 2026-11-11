'use client';
import { useEffect, useRef, useState } from 'react';
import { learningRequest } from './use-learning';
import { noteParagraphs } from '@/lib/learning/grounding.mjs';
export function PersonalNotePreview({
  id,
  paragraph,
  onClose,
}: {
  id: string;
  paragraph?: number;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const citedParagraph = useRef<HTMLParagraphElement>(null);
  const [text, setText] = useState('Loading personal note…');
  useEffect(() => {
    dialog.current?.showModal();
    const controller = new AbortController();
    learningRequest('/api/student/study-notes?id=' + encodeURIComponent(id), {
      signal: controller.signal,
    })
      .then((data) => setText(data.notes[0].content))
      .catch(() => {
        if (!controller.signal.aborted)
          setText('Your personal note could not be loaded.');
      });
    return () => controller.abort();
  }, [id]);
  useEffect(() => {
    citedParagraph.current?.scrollIntoView({ block: 'center' });
  }, [text, paragraph]);
  return (
    <dialog
      ref={dialog}
      aria-label="Personal note preview"
      onCancel={onClose}
      onClose={onClose}
      className="m-auto w-[calc(100%-24px)] max-w-2xl max-h-[85dvh] rounded-xl border border-[#2A2C35] bg-[#1D1F26] p-5 text-[#F1F2F4] backdrop:bg-black/80"
    >
      <header className="mb-4 flex justify-between gap-3">
        <h2 className="font-medium">Your personal note</h2>
        <button onClick={onClose} aria-label="Close personal note">
          Close
        </button>
      </header>
      <div className="space-y-3 whitespace-pre-wrap break-words text-sm leading-relaxed">
        {noteParagraphs(text).map((part, index) => {
          const cited = index + 1 === paragraph;
          return <p key={index} ref={cited ? citedParagraph : undefined}
            className={cited ? 'rounded border border-[#B6F36A]/40 bg-[#B6F36A]/10 p-2' : undefined}>
            {cited && <span className="mb-1 block text-xs text-[#B6F36A]">Cited paragraph {paragraph}</span>}
            {part}
          </p>;
        })}
      </div>
    </dialog>
  );
}
