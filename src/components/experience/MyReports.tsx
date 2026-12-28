'use client';

import Link from 'next/link';
import { Shimmer } from '@/components/ui/Shimmer';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { feedbackCategories, feedbackStatuses, type FeedbackReport } from '@/lib/experience/shared';
import FeedbackForm from './FeedbackForm';
import { buttonClass, displayDate, ErrorMessage, panelClass, requestData } from './ui';

function Reports() {
  const params = useSearchParams();
  const id = params.get('id');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ reports: FeedbackReport[]; more: boolean }>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    requestData<{ reports: FeedbackReport[]; more: boolean }>('/api/student/feedback?' + (id ? 'id=' + encodeURIComponent(id) : 'page=' + page), { signal: controller.signal })
      .then(setData).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [id, page]);

  return <>
    {id && <Link className={buttonClass} href="/feedback">Back to My Reports</Link>}
    <ErrorMessage text={error} />
    {!data && !error && <Shimmer label="Loading reports…" />}
    {data?.reports.length === 0 && <p>You haven’t submitted any reports.</p>}
    {data?.reports.map(report => <article className={panelClass} key={report.id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="min-w-0 break-words font-semibold">{id ? report.title : <Link className="underline" href={'/feedback?id=' + report.id}>{report.title}</Link>}</h2>
        <span className="rounded-full border border-[var(--line-strong)] px-3 py-1 text-sm">{feedbackStatuses[report.status]}</span>
      </div>
      <p className="text-sm text-[var(--text-2)]">{feedbackCategories[report.category]} · {displayDate(report.created_at)} IST</p>
      {id && <>
        <p className="whitespace-pre-wrap break-words">{report.description}</p>
        {report.extra_reference && <p className="break-words text-sm">Reference · {report.extra_reference}</p>}
        {report.has_image && <a className={buttonClass} href={'/api/student/feedback?id=' + report.id + '&image=1'} target="_blank" rel="noreferrer">Open screenshot</a>}
        {report.response && <div className="rounded-xl bg-[var(--bg)] p-3"><h3 className="mb-2 font-semibold">Administrator response</h3><p className="whitespace-pre-wrap break-words">{report.response}</p></div>}
        <p className="break-all font-mono text-xs text-[var(--text-2)]">{report.id}</p>
      </>}
    </article>)}
    {!id && (page > 0 || data?.more) && <nav className="flex flex-wrap items-center gap-3" aria-label="Report pages">
      <button className={buttonClass} disabled={page === 0} onClick={() => { setError(''); setData(undefined); setPage(page - 1); }}>Previous</button>
      <span>Page {page + 1}</span>
      <button className={buttonClass} disabled={!data?.more} onClick={() => { setError(''); setData(undefined); setPage(page + 1); }}>Next</button>
    </nav>}
  </>;
}

export default function MyReports() {
  const params = useSearchParams();
  const create = params.has('new');
  const from = params.get('from') ?? undefined;
  return <div className="mx-auto max-w-2xl space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-bold">{create ? 'Report a Problem' : 'My Reports'}</h1>
      <Link className={buttonClass} href={create ? '/feedback' : '/feedback?new=1'}>{create ? 'My Reports' : 'Report a Problem'}</Link>
    </div>
    {create ? <section className={panelClass}><FeedbackForm context={from ? { page: from } : undefined} /></section> : <Reports key={params.get('id') ?? 'list'} />}
  </div>;
}
