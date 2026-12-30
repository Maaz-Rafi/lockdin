'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { learningRequest } from '@/components/learning/use-learning';

export type PrivateDocument = {
  id: string;
  title: string;
  status: 'queued' | 'processing' | 'ready' | 'failed';
  page_count: number;
  indexed: boolean;
  error: string | null;
};

export const privateDocumentsUrl = '/api/student/study-documents';

export function usePrivateDocuments() {
  const [documents, setDocuments] = useState<PrivateDocument[]>([]);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const requestNumber = useRef(0);
  const refresh = useCallback((signal?: AbortSignal) => {
    const number = ++requestNumber.current;
    return learningRequest(privateDocumentsUrl, { signal }).then(data => {
      if (!signal?.aborted && number === requestNumber.current) {
        setDocuments(data.documents);
        setError('');
      }
    }, error => {
      if (!signal?.aborted && number === requestNumber.current)
        setError(error instanceof Error ? error.message : 'Private documents could not be loaded.');
    });
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const focus = () => void refresh(controller.signal);
    window.addEventListener('focus', focus);
    return () => {
      controller.abort();
      window.removeEventListener('focus', focus);
    };
  }, [refresh]);
  const processing = documents.some(doc => doc.status === 'queued' || doc.status === 'processing');
  useEffect(() => {
    if (!processing) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => void refresh(controller.signal), 6000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [processing, refresh]);

  async function upload(file: File) {
    setUploading(true);
    setError('');
    let ticketId: string | undefined;
    let uploaded = false;
    try {
      const ticket = await learningRequest(privateDocumentsUrl, {
        method: 'POST', body: JSON.stringify({ name: file.name, size: file.size }),
      });
      ticketId = ticket.id;
      const { createClient } = await import('@/lib/supabase/client');
      const { error } = await createClient().storage.from('study-private-originals')
        .uploadToSignedUrl(ticket.path, ticket.token, file.slice(0, file.size, ticket.mime), { contentType: ticket.mime });
      if (error) throw new Error('The file could not be uploaded. Check your connection and try again.');
      uploaded = true;
      await learningRequest(privateDocumentsUrl, {
        method: 'POST', body: JSON.stringify({ id: ticket.id }),
      });
      await refresh();
      return true;
    } catch (error) {
      if (ticketId && !uploaded) {
        await learningRequest(`${privateDocumentsUrl}?id=${encodeURIComponent(ticketId)}`, { method: 'DELETE' }).catch(() => {});
      }
      setError(error instanceof Error ? error.message : 'The upload could not be completed.');
      return false;
    } finally {
      setUploading(false);
    }
  }

  async function remove(id: string) {
    await learningRequest(`${privateDocumentsUrl}?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    requestNumber.current++;
    setDocuments(previous => previous.filter(doc => `document-${doc.id}` !== id));
  }

  async function rename(id:string,title:string){
    await learningRequest(`${privateDocumentsUrl}?id=${encodeURIComponent(id)}`,{method:'PATCH',body:JSON.stringify({title})});
    await refresh();
  }
  return { documents, uploading, error, upload, remove, rename };
}
