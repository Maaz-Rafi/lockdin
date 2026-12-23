'use client';

import { useState, type FormEvent } from 'react';
import { createClient } from '@/lib/supabase/client';
import { learningRequest } from './use-learning';

const control = 'rounded-lg border border-[var(--line)] px-3 py-2 text-xs hover:bg-[var(--surface-3)] disabled:opacity-40';
type Attachment = { file_name: string; file_size: number };

export function SyllabusDocumentEditor({ id, draft, documentId, document, disabled, reload }: {
  id: string;
  draft: boolean;
  documentId?: string;
  document?: Attachment;
  disabled: boolean;
  reload: () => Promise<void>;
}) {
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const url = `/api/admin/syllabus/${id}/document`;
  const post = (data: Record<string, unknown>) => learningRequest(url, {
    method: 'POST',
    body: JSON.stringify(data),
  });

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get('document');
    if (!(file instanceof File) || !file.size || file.size > 20 * 1024 * 1024) {
      setError('Choose a document up to 20 MB.');
      return;
    }
    setWorking(true);
    setError('');
    setStatus('Preparing upload…');
    try {
      const ticket = await post({ action: 'upload', fileName: file.name, fileSize: file.size, confirmed: values.has('permission') });
      setStatus('Uploading document…');
      const { error } = await createClient().storage.from('syllabus-documents').uploadToSignedUrl(
        ticket.path, ticket.token, file, { contentType: ticket.mimeType },
      );
      setStatus('Verifying document…');
      try {
        await post({ action: 'complete', documentId: ticket.documentId });
      } catch (completionError) {
        if (error) throw new Error('Upload did not finish. Please try again.');
        throw completionError;
      }
      form.reset();
      await reload();
      setStatus('Document saved to this draft.');
    } catch (error) {
      setStatus('');
      setError(error instanceof Error ? error.message : 'The document could not be uploaded.');
    } finally {
      setWorking(false);
    }
  }

  async function remove() {
    if (!window.confirm('Remove the teacher document from this draft?')) return;
    setWorking(true);
    setError('');
    setStatus('');
    try {
      await post({ action: 'remove', documentId });
      await reload();
      setStatus('Document removed from this draft.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The document could not be removed.');
    } finally {
      setWorking(false);
    }
  }

  return <section className="space-y-3 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3 text-sm">
    <h3 className="font-medium">Teacher syllabus document <span className="text-xs text-[var(--text-2)]">(optional)</span></h3>
    {document ? <div className="flex flex-wrap items-center gap-2">
      <a href={url} download className={control}>Download {document.file_name}</a>
      {draft && <button type="button" disabled={disabled || working} onClick={() => void remove()} className={control}>Remove document</button>}
    </div> : <p className="text-xs text-[var(--text-2)]">No document attached.</p>}
    {draft && <form onSubmit={upload}>
      <fieldset disabled={disabled || working} className="space-y-2">
        <label className="grid gap-1 text-xs">
          PDF, DOCX, ODT, TXT, PPTX or XLSX · 20 MB maximum
          <input className="w-full min-w-0" type="file" name="document" required accept=".pdf,.docx,.odt,.txt,.pptx,.xlsx" />
        </label>
        <label className="flex items-start gap-2 text-xs">
          <input className="mt-0.5 accent-[var(--accent)]" type="checkbox" name="permission" required />
          Students have permission to download this teacher-provided document.
        </label>
        <button className={control}>{document ? 'Replace document' : 'Upload document'}</button>
      </fieldset>
    </form>}
    {status && <p role="status" className="text-xs text-[var(--accent-text)]">{status}</p>}
    {error && <p role="alert" className="text-xs text-[var(--danger)]">{error}</p>}
  </section>;
}
