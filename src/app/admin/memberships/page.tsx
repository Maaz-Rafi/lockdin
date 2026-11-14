
'use client';

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { formatDate, formatPrice, type Plan, type Purchase } from '@/lib/billing/types';

const sections = ['Overview', 'Plans', 'Launch Campaign', 'Promotions', 'Coupon Codes', 'Subscribers', 'Payments', 'Access Management', 'Analytics', 'Audit History'] as const;
type Section = typeof sections[number];
type Window = { starts_at: string | null; expires_at: string | null };
type Student = { id: string; full_name: string | null; nickname: string | null; status: string };
type Promotion = Window & {
  id: string; name: string; headline: string; description: string; code: string | null;
  mode: 'fixed' | 'percent'; value: number; plans: string[]; eligible: string[] | null;
  enabled: boolean; banner: boolean; archived: boolean; max_total: number | null;
  max_student: number | null; minimum: number; priority: number; first_purchase: boolean; stackable: boolean;
};
type Data = {
  asOf: number;
  plans: { id: string; published: Plan; draft: Plan | null; revision: number }[];
  campaign: Window & { title: string; description: string; enabled: boolean };
  promotions: Promotion[];
  purchases: (Purchase & { student_id: string; provider_order: string | null; provider_payment: string | null; fee: number | null; captured_at: string | null })[];
  grants: (Window & { id: string; student_id: string; reason: string; actor: string; revoked_at: string | null })[];
  audit: { id: number; actor: string; action: string; record_id: string | null; created_at: string }[];
  students: Student[];
  report: Record<string, number | null> & { byPlan: Record<string, number>; redemptions: Record<string, number> };
};

const panel = 'min-w-0 rounded-xl border border-[#2A2C35] bg-[#1D1F26] p-4';
const button = 'rounded-lg border border-[#343640] px-3 py-2 text-sm hover:border-[#B6F36A] disabled:opacity-50';
const save = 'rounded-lg bg-[#B6F36A] px-3 py-2 text-sm font-semibold text-[#111218] disabled:opacity-50';
const input = 'min-w-0 w-full rounded-lg border border-[#343640] bg-[#111218] p-2';
const grid = 'grid gap-3 sm:grid-cols-2';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-0 content-start gap-1 text-sm">{label}{children}</label>;
}
function Check({ name, label, checked }: { name: string; label: string; checked?: boolean }) {
  return <label className="flex items-center gap-2 text-sm"><input name={name} type="checkbox" defaultChecked={checked} />{label}</label>;
}
function ist(value: string | null | undefined) {
  return value ? new Date(Date.parse(value) + 19_800_000).toISOString().slice(0, 16) : '';
}
function toIso(value: FormDataEntryValue | null) {
  return value ? new Date(value + ':00+05:30').toISOString() : null;
}
function dates(form: FormData) {
  return { starts_at: toIso(form.get('starts_at')), expires_at: toIso(form.get('expires_at')) };
}
function Dates({ value }: { value?: Window }) {
  return <>
    <Field label="Opens (IST)"><input className={input} name="starts_at" type="datetime-local" defaultValue={ist(value?.starts_at)} /></Field>
    <Field label="Closes (IST)"><input className={input} name="expires_at" type="datetime-local" defaultValue={ist(value?.expires_at)} /></Field>
  </>;
}
function onForm(event: FormEvent<HTMLFormElement>, submit: (form: FormData) => void) {
  event.preventDefault();
  submit(new FormData(event.currentTarget));
}
function studentName(student?: Student) {
  return student?.full_name || student?.nickname || 'Account ' + (student?.id.slice(0, 8) ?? 'unavailable');
}
function promotionState(item: Promotion, now: number) {
  if (item.archived) return 'Archived';
  if (item.expires_at && Date.parse(item.expires_at) <= now) return 'Expired';
  if (!item.enabled) return 'Draft or paused';
  return item.starts_at && Date.parse(item.starts_at) > now ? 'Scheduled' : 'Active';
}

export default function MembershipAdmin() {
  const [section, setSection] = useState<Section>('Overview');
  const [data, setData] = useState<Data>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(0);
  const [period, setPeriod] = useState('');
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [revision, setRevision] = useState(0);

  const load = useCallback(async (index: number, filter: string, signal?: AbortSignal) => {
    const response = await fetch('/api/admin/membership?page=' + index + filter, { cache: 'no-store', signal });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Membership management could not load.');
    return result as Data;
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void load(page, period, controller.signal).then(setData)
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [load, page, period]);

  async function change(action: string, fields: object = {}) {
    setError(''); setNotice(''); setBusy(true);
    try {
      const response = await fetch('/api/admin/membership', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...fields }), signal: AbortSignal.timeout(30_000),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The change could not be saved.');
      setData(await load(page, period)); setNotice('Saved'); setRevision(value => value + 1);
      if (action === 'promotion-save') { setEditing(null); setEditorKey(value => value + 1); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The change could not be saved.'); }
    finally { setBusy(false); }
  }

  const getStudent = (id: string) => data?.students.find(student => student.id === id);
  const paging = <div className="flex items-center gap-3">
    <button className={button} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
    <span className="text-sm">Page {page + 1}</span>
    <button className={button} onClick={() => setPage(page + 1)}>Next</button>
  </div>;

  return <main className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
    <h1 className="text-2xl font-bold">Memberships &amp; Billing</h1>
    <nav aria-label="Membership management" className="flex flex-wrap gap-2">
      {sections.map(item => <button key={item} aria-pressed={section === item} className={button + (section === item ? ' border-[#B6F36A] text-[#B6F36A]' : '')} onClick={() => {
        setSection(item); setPage(0); setEditing(null); setEditorKey(value => value + 1);
      }}>{item}</button>)}
    </nav>
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {notice && <p role="status" className="text-[#B6F36A]">{notice}</p>}
    {!data && !error && <p role="status">Loading membership records…</p>}
    {!data && error && <button className={button} onClick={() => {
      setError(''); void load(page, period).then(setData).catch(reason => setError(reason.message));
    }}>Try again</button>}
    {data && (section === 'Overview' || section === 'Analytics') && <>
      <p className="text-sm text-[#B0B1BE]">Staging payment figures are Razorpay test amounts.</p>
      {section === 'Analytics' && <form className={panel + ' ' + grid} onSubmit={event => onForm(event, form => {
        const selected = dates(form);
        setPeriod((selected.starts_at ? '&from=' + encodeURIComponent(selected.starts_at) : '') +
          (selected.expires_at ? '&to=' + encodeURIComponent(selected.expires_at) : ''));
      })}><Dates /><button className={button}>Filter payment activity</button></form>}
      <div className="grid gap-2 sm:grid-cols-3">
        {Object.entries({
          'Registered students': data.report.registered, 'Approved students': data.report.approved,
          Free: data.report.free, 'Active trial': data.report.trialActive, 'Active paid': data.report.paid,
          Expired: data.report.expired, 'Expiring within 7 days': data.report.expiring, 'Payment pending': data.report.pending,
          'Needs payment review': data.report.review, 'Trial reach': data.report.trialReached,
          'Trial conversion': data.report.trialReached ? Math.round(100 * (data.report.trialConverted ?? 0) / data.report.trialReached) + '%' : '—',
          'Gross captured': formatPrice(data.report.gross ?? 0), 'Refunded': formatPrice(data.report.refunds ?? 0),
          'Recorded fees': data.report.fees == null ? '—' : formatPrice(data.report.fees),
          'Net recorded receipts': data.report.net == null ? '—' : formatPrice(data.report.net),
          ...Object.fromEntries(Object.entries(data.report.byPlan).map(([name, count]) => [name + ' purchases', count])),
        }).map(([label, value]) => <div key={label} className={panel}><p className="text-sm text-[#B0B1BE]">{label}</p><p className="font-semibold">{value ?? '—'}</p></div>)}
      </div>
    </>}
    {data && section === 'Plans' && data.plans.map(plan => {
      const value = plan.draft ?? plan.published;
      return <section key={plan.id + ':' + revision} className={panel + ' space-y-3'}>
        <h2 className="font-semibold">{plan.published.name} · Published revision {plan.revision}</h2>
        <p className="text-sm">{plan.draft ? 'Saved draft' : 'Published'} · {value.name} · {formatPrice(value.amount)} upfront for {value.months} months</p>
        <form className={grid} onSubmit={event => onForm(event, form => void change('plan-draft', {
          id: plan.id, name: form.get('name'), description: form.get('description'), amount: Number(form.get('amount')),
          months: Number(form.get('months')), position: Number(form.get('position')),
          enabled: form.has('enabled'), featured: form.has('featured'),
        }))}>
          <Field label="Plan name"><input className={input} name="name" defaultValue={value.name} required /></Field>
          <Field label="Description"><input className={input} name="description" defaultValue={value.description} /></Field>
          <Field label="Price in paise"><input className={input} name="amount" type="number" min="100" defaultValue={value.amount} required /></Field>
          <Field label="Calendar months"><input className={input} name="months" type="number" min="1" max="36" defaultValue={value.months} required /></Field>
          <Field label="Display order"><input className={input} name="position" type="number" min="1" defaultValue={value.position} required /></Field>
          <Check label="Available to buy" name="enabled" checked={value.enabled} />
          <Check label="Featured" name="featured" checked={value.featured} />
          <div className="flex flex-wrap gap-2"><button className={save} disabled={busy}>Save draft</button>
            <button type="button" className={button} disabled={busy || !plan.draft} onClick={() => {
              if (confirm('Publish these terms for future purchases?')) void change('plan-publish', { id: plan.id });
            }}>Publish draft</button></div>
        </form>
      </section>;
    })}
    {data && section === 'Launch Campaign' && <section className={panel + ' space-y-3'} key={revision}>
      <h2 className="font-semibold">{!data.campaign.enabled ? 'Disabled' : (Date.parse(data.campaign.starts_at ?? '') > data.asOf ? 'Scheduled'
        : Date.parse(data.campaign.expires_at ?? '') <= data.asOf ? 'Ended' : 'Active')}</h2>
      <p className="text-sm">Set one 15-calendar-day window. The closing time is exclusive.</p>
      <form className={grid} onSubmit={event => onForm(event, form => void change('campaign-save', {
        ...dates(form), title: form.get('title'), description: form.get('description'), enabled: form.has('enabled'),
      }))}>
        <Field label="Banner title"><input className={input} name="title" defaultValue={data.campaign.title} required /></Field>
        <Field label="Banner description"><input className={input} name="description" defaultValue={data.campaign.description} /></Field>
        <Dates value={data.campaign} />
        <Check name="enabled" label="Enable campaign" checked={data.campaign.enabled} />
        <div className="flex flex-wrap gap-2"><button className={save} disabled={busy}>Save campaign</button>
          <button type="button" className={button} disabled={busy || !data.campaign.enabled} onClick={() => {
            if (confirm('End launch access now? Confirmed paid dates stay as agreed.')) void change('campaign-end');
          }}>End campaign</button></div>
      </form>
      <div className="border-t border-[#343640] pt-3 text-sm">
        <p className="font-semibold text-[#B6F36A]">{data.campaign.title}</p><p>{data.campaign.description}</p>
        {data.campaign.expires_at && <p>Ends {formatDate(data.campaign.expires_at)}.</p>}
        <p>Students reached: {data.report.trialReached}</p>
      </div>
    </section>}
    {data && (section === 'Promotions' || section === 'Coupon Codes') && <>
      <div className="flex flex-wrap gap-2">
        <button className={button} onClick={() => { setEditing(null); setEditorKey(value => value + 1); }}>New {section === 'Coupon Codes' ? 'coupon' : 'promotion'}</button>
        <a className={button} download="lockdin-redemptions.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent('promotion_id,redemptions\n' +
          Object.entries(data.report.redemptions).map(([id, count]) => id + ',' + count).join('\n'))}>Export redemption totals</a>
      </div>
      <form className={panel + ' ' + grid} key={editorKey} onSubmit={event => onForm(event, form => void change('promotion-save', {
        id: editing?.id || undefined, ...dates(form), name: form.get('name'), headline: form.get('headline'), description: form.get('description'),
        code: form.get('code') || '', mode: form.get('mode'), value: Number(form.get('value')),
        plans: form.getAll('plans'), eligible: form.getAll('eligible').length ? form.getAll('eligible') : null,
        cohort: form.get('cohort') ? Number(form.get('cohort')) : null,
        max_total: form.get('max_total') ? Number(form.get('max_total')) : null,
        max_student: form.get('max_student') ? Number(form.get('max_student')) : null,
        minimum: Number(form.get('minimum')), priority: Number(form.get('priority')),
        enabled: form.has('enabled'), stackable: form.has('stackable'), first_purchase: form.has('first_purchase'), banner: form.has('banner'),
      }))}>
        <Field label="Internal name"><input className={input} name="name" required defaultValue={editing?.name} /></Field>
        <Field label="Public headline"><input className={input} name="headline" defaultValue={editing?.headline} /></Field>
        <Field label="Internal notes"><input className={input} name="description" defaultValue={editing?.description} /></Field>
        {section === 'Coupon Codes' && <Field label="Coupon code"><input className={input} name="code" required defaultValue={editing?.code ?? ''} /></Field>}
        <Field label="Discount type"><select className={input} name="mode" defaultValue={editing?.mode ?? 'percent'}><option value="percent">Percentage</option><option value="fixed">Fixed paise</option></select></Field>
        <Field label="Discount value"><input className={input} name="value" type="number" min="1" required defaultValue={editing?.value} /></Field>
        <Dates value={editing ?? undefined} />
        <Field label="Total redemption cap"><input className={input} name="max_total" type="number" min="1" defaultValue={editing?.max_total ?? ''} /></Field>
        <Field label="Cap per student"><input className={input} name="max_student" type="number" min="1" defaultValue={editing?.max_student ?? ''} /></Field>
        <Field label="Minimum order in paise"><input className={input} name="minimum" type="number" min="0" defaultValue={editing?.minimum ?? 0} /></Field>
        <Field label="Priority"><input className={input} name="priority" type="number" min="0" defaultValue={editing?.priority ?? 0} /></Field>
        <Field label="Plans (empty means all)"><select className={input} name="plans" multiple defaultValue={editing?.plans}>
          {data.plans.map(plan => <option key={plan.id} value={plan.id}>{plan.published.name}</option>)}</select></Field>
        <Field label="Selected accounts (optional)"><select className={input} name="eligible" multiple defaultValue={editing?.eligible ?? []}>
          {data.students.filter(student => student.status === 'approved').map(student => <option key={student.id} value={student.id}>{studentName(student)}</option>)}</select></Field>
        <Field label="Or freeze the earliest registered approved accounts"><input className={input} name="cohort" type="number" min="1" max="400" /></Field>
        <Check name="first_purchase" label="First purchase only" checked={editing?.first_purchase} />
        <Check name="stackable" label="Allow stacking" checked={editing?.stackable} />
        <Check name="banner" label="Show offer on the plan card" checked={editing?.banner} />
        <Check name="enabled" label="Enabled" checked={editing?.enabled} />
        <button className={save} disabled={busy}>Save {section === 'Coupon Codes' ? 'coupon' : 'promotion'}</button>
      </form>
      {data.promotions.filter(item => !!item.code === (section === 'Coupon Codes')).map(item => <article className={panel} key={item.id}>
        <p className="font-semibold">{item.name} · {promotionState(item, data.asOf)}</p>
        <p className="text-sm">Redemptions: {data.report.redemptions[item.id] ?? 0}{item.code ? ' · ' + item.code : ''}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button className={button} onClick={() => { setEditing(item); setEditorKey(value => value + 1); }}>Edit</button>
          <button className={button} onClick={() => { setEditing({ ...item, id: '', code: null, enabled: false }); setEditorKey(value => value + 1); }}>Duplicate</button>
          {!item.archived && <button className={button} disabled={busy} onClick={() => {
            if (confirm('Archive this promotion? Existing purchases retain their terms.')) void change('promotion-archive', { id: item.id });
          }}>Archive</button>}
        </div>
      </article>)}
    </>}
    {data && (section === 'Subscribers' || section === 'Payments') && <>
      {data.purchases.filter(item => section === 'Payments' || !!item.captured_at || item.starts_at).map(item => <article key={item.id} className={panel}>
        <p className="font-semibold">{studentName(getStudent(item.student_id))} · {item.snapshot.name}</p>
        <p className="text-sm">{formatPrice(item.amount)} · {item.state.replaceAll('_', ' ')} · {formatDate(item.created_at)}</p>
        {item.starts_at && item.expires_at && <p className="text-sm">{formatDate(item.starts_at)} through {formatDate(item.expires_at)}</p>}
        {item.provider_payment && <p className="break-all text-sm">{item.provider_payment}</p>}
        {item.refunded_amount > 0 && <p className="text-sm">Refunded {formatPrice(item.refunded_amount)}</p>}
        {item.state === 'refund_review' && <p className="text-sm text-amber-300">Review and issue any required refund in Razorpay, then reconcile.</p>}
        {section === 'Payments' && <button className={button + ' mt-2'} disabled={busy} onClick={() => void change('reconcile', { id: item.id })}>Reconcile</button>}
      </article>)}
      {!data.purchases.length && <p>No purchase records on this page.</p>}
      {paging}
    </>}
    {data && section === 'Access Management' && <>
      <form className={panel + ' ' + grid} key={revision} onSubmit={event => onForm(event, form => void change('grant-add', {
        ...dates(form), student_id: form.get('student_id'), reason: form.get('reason'),
      }))}>
        <Field label="Approved account"><select className={input} name="student_id" required defaultValue="">
          <option value="" disabled>Choose a student</option>
          {data.students.filter(student => student.status === 'approved').map(student => <option key={student.id} value={student.id}>{studentName(student)}</option>)}
        </select></Field>
        <Field label="Reason"><input className={input} name="reason" required maxLength={300} /></Field>
        <Dates /><button className={save} disabled={busy}>Grant temporary access</button>
      </form>
      {data.grants.map(grant => <article key={grant.id} className={panel}>
        <p>{studentName(getStudent(grant.student_id))} · {grant.reason}</p>
        {grant.starts_at && grant.expires_at && <p className="text-sm">{formatDate(grant.starts_at)} through {formatDate(grant.expires_at)}</p>}
        {grant.revoked_at ? <p>Revoked</p> : <button className={button + ' mt-2'} disabled={busy} onClick={() => {
          const reason = prompt('Enter the reason to confirm revocation.');
          if (reason?.trim()) void change('grant-revoke', { id: grant.id, reason });
        }}>Revoke grant</button>}
      </article>)}
      {paging}
    </>}
    {data && section === 'Audit History' && <>
      {data.audit.map(item => <article key={item.id} className={panel}><p>{item.action.replaceAll('-', ' ')} · {formatDate(item.created_at)}</p>
        <p className="break-all text-sm text-[#B0B1BE]">{item.actor}{item.record_id ? ' · ' + item.record_id : ''}</p></article>)}
      {!data.audit.length && <p>No changes recorded on this page.</p>}
      {paging}
    </>}
  </main>;
}
