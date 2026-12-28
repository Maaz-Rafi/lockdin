'use client';

import Link from 'next/link';
import { Shimmer } from '@/components/ui/Shimmer';
import { useEffect, useState, type FormEvent } from 'react';
import { feedbackCategories, feedbackFeatures, feedbackStatuses, type FeedbackCategory, type FeedbackChange, type FeedbackReport } from '@/lib/experience/shared';
import { studentDisplayName } from '@/lib/auth/display-name';
import { buttonClass, controlClass, displayDate, ErrorMessage, Field, jsonRequest, panelClass, primaryClass, requestData } from './ui';

const endpoint = '/api/admin/student-feedback';
type AdminReport = FeedbackReport & { student_id: string; profiles: { full_name: string | null; nickname: string | null } | null };
type Counts = { total: number; new: number; review: number; resolved: number; categories: Partial<Record<FeedbackCategory, number>> };
type Summary = Pick<AdminReport, 'id' | 'student_id' | 'title' | 'category' | 'feature' | 'status' | 'created_at' | 'updated_at' | 'profiles'>;
type Listing = { reports: Summary[]; counts: Counts | null; more: boolean };
type Detail = { report: AdminReport; history: FeedbackChange[] };
const nameFor = (report: Summary) => report.profiles ? studentDisplayName(report.profiles) : 'Student';
const reportLink = (report: AdminReport) => report.feature === 'vault' && report.reference ? '/vault?resource=' + report.reference :
  report.feature === 'quiz' || report.feature === 'study' || report.feature === 'rescue' ? null : report.page;

function Filter({ label, name, options, selected }: { label: string; name: string; options: Record<string, string>; selected: string }) {
  return <Field label={label}><select className={controlClass} name={name} defaultValue={selected}><option value="">All</option>
    {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
  </select></Field>;
}

function UpdateReport({ detail, onSave }: { detail: Detail; onSave: () => void }) {
  const { report, history } = detail;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const link = reportLink(report);

  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await requestData(endpoint, jsonRequest('PATCH', { id: report.id, revision: report.revision, ...Object.fromEntries(new FormData(event.currentTarget)) }));
      onSave();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  return <div className="space-y-4">
    <article className={panelClass}>
      <h2 className="break-words text-lg font-semibold">{report.title}</h2>
      <p className="text-sm text-[var(--text-2)]">{nameFor(report)} · {feedbackCategories[report.category]} · {displayDate(report.created_at)} IST</p>
      <p className="break-all font-mono text-xs">{report.id}</p>
      <p className="whitespace-pre-wrap break-words">{report.description}</p>
      {report.extra_reference && <p className="break-words text-sm">Submitted reference · {report.extra_reference}</p>}
      {report.reference && <p className="break-all text-sm">Context · {report.reference}{report.question_index !== null && ' · Question ' + (report.question_index + 1)}</p>}
      <div className="flex flex-wrap gap-2">
        {link && <Link href={link} className={buttonClass}>Open related page</Link>}
        {report.has_image && <a href={endpoint + '?id=' + report.id + '&image=1'} target="_blank" rel="noreferrer" className={buttonClass}>Open screenshot</a>}
      </div>
    </article>
    <form className={panelClass} onSubmit={update}>
      <h2 className="font-semibold">Update report</h2>
      <Field label="Status"><select className={controlClass} name="status" defaultValue={report.status}>
        {Object.entries(feedbackStatuses).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select></Field>
      <Field label="Private internal note"><textarea className={controlClass} name="note" rows={3} maxLength={2000} /></Field>
      <Field label="Internal resolution summary"><textarea className={controlClass} name="resolution" rows={3} maxLength={2000} /></Field>
      <Field label="Response to the student (optional)"><textarea className={controlClass} name="response" rows={3} maxLength={2000} /></Field>
      <p className="text-sm text-[var(--text-2)]">A response on a resolved or closed report sends a private notification to the student.</p>
      <ErrorMessage text={error} />
      <button className={primaryClass} disabled={busy}>{busy ? 'Saving…' : 'Save update'}</button>
    </form>
    <section className={panelClass}>
      <h2 className="font-semibold">Update history</h2>
      {history.length === 0 && <p className="text-sm text-[var(--text-2)]">No updates yet.</p>}
      {history.map(change => <article key={change.id} className="space-y-2 border-t border-[var(--line)] pt-3 text-sm">
        <p className="break-words font-medium">{feedbackStatuses[change.status]} · {displayDate(change.created_at)} IST · {change.actor}</p>
        {change.note && <p className="whitespace-pre-wrap break-words">Private note · {change.note}</p>}
        {change.resolution && <p className="whitespace-pre-wrap break-words">Resolution · {change.resolution}</p>}
        {change.response && <p className="whitespace-pre-wrap break-words">Student response · {change.response}</p>}
      </article>)}
    </section>
  </div>;
}

export default function StudentFeedbackAdmin() {
  const [page, setPage] = useState(0);
  const [filters, setFilters] = useState('');
  const [id, setId] = useState<string>();
  const [listing, setListing] = useState<Listing>();
  const [counts, setCounts] = useState<Counts>();
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams(filters);
    query.set('page', String(page));
    const request = { signal: controller.signal };
    if (id) {
      void requestData<Detail>(endpoint + '?id=' + id, request).then(setDetail)
        .catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    } else {
      void requestData<Listing>(endpoint + '?' + query, request).then(result => {
        setListing(result);
        if (result.counts) setCounts(result.counts);
      }).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    }
    return () => controller.abort();
  }, [id, page, filters, refresh]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, key) => { if (typeof value === 'string' && value.trim()) query.set(key, value.trim()); });
    setListing(undefined);
    setError('');
    setPage(0);
    setFilters(query.toString());
    setRefresh(value => value + 1);
  }

  function open(reportId?: string) {
    setError('');
    setSaved(false);
    setDetail(undefined);
    setId(reportId);
  }

  const applied = new URLSearchParams(filters);

  return <section className="mx-auto max-w-6xl space-y-4">
    <h1 className="text-2xl font-bold">Student Feedback</h1>
    <ErrorMessage text={error} />
    {id ? <>
      <button className={buttonClass} onClick={() => open()}>Back to reports</button>
      {saved && <p role="status">Report updated.</p>}
      {detail ? <UpdateReport key={detail.report.id + ':' + detail.report.revision} detail={detail} onSave={() => {
        setSaved(true);
        setRefresh(value => value + 1);
      }} /> : !error && <Shimmer label="Loading report…" kind="text" />}
    </> : <>
      {counts && <section className={panelClass} aria-label="Feedback totals">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([['Total', counts.total], ['Open (New)', counts.new], ['Under Review', counts.review], ['Resolved', counts.resolved]] as const).map(([label, value]) =>
            <div key={label} className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3"><dt className="text-xs text-[var(--text-2)]">{label}</dt><dd className="font-mono text-2xl font-bold tabular-nums">{value}</dd></div>)}
        </dl>
        <p className="break-words text-xs text-[var(--text-2)]">
          {counts.total === 0
            ? 'No activity yet — no student feedback reports have been submitted.'
            : `${counts.new + counts.review} open report(s) awaiting completion, ${counts.resolved} resolved.${Object.keys(counts.categories).length > 0 ? ' Top categories: ' + Object.entries(counts.categories).map(([key, count]) => feedbackCategories[key as FeedbackCategory] + ' (' + count + ')').join(' · ') : ''}`}
        </p>
      </section>}
      <form className={panelClass} onSubmit={applyFilters}>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Search by subject"><input className={controlClass} name="search" maxLength={120} defaultValue={applied.get('search') ?? ''}/></Field>
          <Field label="Student name or ID"><input className={controlClass} name="student" maxLength={120} defaultValue={applied.get('student') ?? ''}/></Field>
          <Filter label="Category" name="category" options={feedbackCategories} selected={applied.get('category') ?? ''} />
          <Filter label="Status" name="status" options={feedbackStatuses} selected={applied.get('status') ?? ''} />
          <Filter label="Related feature" name="feature" options={feedbackFeatures} selected={applied.get('feature') ?? ''} />
          <div className="grid min-w-0 grid-cols-2 gap-2">
            <Field label="From (IST)"><input type="date" className={controlClass} name="from" defaultValue={applied.get('from') ?? ''} /></Field>
            <Field label="To (IST)"><input type="date" className={controlClass} name="to" defaultValue={applied.get('to') ?? ''} /></Field>
          </div>
        </div>
        <button className={buttonClass}>Apply filters</button>
      </form>
      {!listing && !error && <Shimmer label="Loading feedback…" />}
      {listing?.reports.length === 0 && <p>No reports match the selected filters.</p>}
      {!!listing?.reports.length && <div className="max-w-full overflow-x-auto rounded-xl border border-[var(--line)]" tabIndex={0} role="region" aria-label="Feedback reports">
        <table className="w-full min-w-[64rem] text-left text-sm">
          <thead className="bg-[var(--surface)]"><tr>{['Feedback ID','Received (IST)','Student','Category','Subject','Feature','Status','Updated (IST)'].map(label => <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead>
          <tbody>{listing.reports.map(report => <tr key={report.id} className="border-t border-[var(--line)]">
            <td className="p-3"><button className={buttonClass + ' font-mono'} title={report.id} onClick={() => open(report.id)}>{report.id.slice(0, 8)}</button></td>
            <td className="p-3">{displayDate(report.created_at)}</td><td className="p-3">{nameFor(report)}</td>
            <td className="p-3">{feedbackCategories[report.category]}</td><td className="max-w-56 break-words p-3">{report.title}</td>
            <td className="p-3">{feedbackFeatures[report.feature]}</td><td className="p-3">{feedbackStatuses[report.status]}</td>
            <td className="p-3">{displayDate(report.updated_at)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {(page > 0 || listing?.more) && <nav className="flex flex-wrap items-center gap-3" aria-label="Feedback pages">
        <button className={buttonClass} disabled={page === 0} onClick={() => { setListing(undefined); setPage(page - 1); }}>Previous</button>
        <span>Page {page + 1}</span>
        <button className={buttonClass} disabled={!listing?.more} onClick={() => { setListing(undefined); setPage(page + 1); }}>Next</button>
      </nav>}
    </>}
  </section>;
}
