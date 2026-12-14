'use client';

import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { feedbackCategories, type FeedbackCategory } from '@/lib/experience/shared';
import { buttonClass, controlClass, ErrorMessage, Field, jsonRequest, primaryClass, requestData } from './ui';

export type ReportContext = { page: string; category?: FeedbackCategory; reference?: string; questionIndex?: number };

export default function FeedbackForm({ context, onClose }: { context?: ReportContext; onClose?: () => void }) {
  const [file, setFile] = useState<File>();
  const [saved, setSaved] = useState<{ id: string; contextAttached?: boolean }>();
  const [uploaded, setUploaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submission = useRef<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      const report = saved ?? await requestData<{ id: string; has_image: boolean; contextAttached?: boolean }>('/api/student/feedback',
        jsonRequest('POST', { ...context, ...fields, id: submission.current ??= crypto.randomUUID() }));
      setSaved(report);
      if (file) {
        await requestData('/api/student/feedback?id=' + report.id, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
        setUploaded(true);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Your report could not be saved. Try again.');
    } finally { setBusy(false); }
  }

  return <form onSubmit={submit} className="space-y-4">
    {saved ? <>
      <p role="status">Report submitted. Report ID <span className="break-all font-mono text-xs">{saved.id}</span></p>
      {saved.contextAttached === false && <p className="text-sm text-[var(--text-2)]">The original context was unavailable. Your report was saved without it.</p>}
      {uploaded && <p role="status" className="text-sm">Screenshot attached.</p>}
      <Link className={buttonClass} href={'/feedback?id=' + saved.id}>Open report</Link>
    </> : <>
      <Field label="Category"><select required name="category" className={controlClass} defaultValue={context?.category ?? ''}>
        <option value="">Choose a category</option>
        {Object.entries(feedbackCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></Field>
      <Field label="Subject"><input required name="title" maxLength={120} className={controlClass} /></Field>
      <Field label="Description"><textarea required name="description" rows={4} maxLength={4000} className={controlClass} /></Field>
      <Field label="Page or resource reference (optional)"><input name="extraReference" maxLength={500} className={controlClass} /></Field>
    </>}
    {!uploaded && (!saved || file) && <Field label="Screenshot (optional, up to 2 MB)">
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} className={controlClass}
        onChange={event => {
          const nextFile = event.target.files?.[0];
          if (nextFile && nextFile.size > 2 * 1024 * 1024) {
            setError('Screenshots must be 2 MB or smaller.');
            event.target.value = '';
            setFile(undefined);
          } else { setError(''); setFile(nextFile); }
        }} />
    </Field>}
    <ErrorMessage text={error} />
    <div className="flex flex-wrap gap-2">
      {(!saved || (file && !uploaded)) && <button disabled={busy} className={primaryClass}>
        {busy ? 'Saving…' : saved ? 'Retry screenshot' : 'Submit report'}
      </button>}
      {onClose && <button type="button" onClick={onClose} className={buttonClass}>{saved ? 'Done' : 'Cancel'}</button>}
    </div>
  </form>;
}
