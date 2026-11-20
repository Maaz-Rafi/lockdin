
'use client';

import Link from 'next/link';
import { AIUsage } from '@/components/ai/AIUsage';
import Script from 'next/script';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDate, formatPrice, type Membership, type Plan, type Purchase, type Quote } from '@/lib/billing/types';

type Offer = Plan & { id: string; quote: Quote };
type Data = { offers: Offer[]; purchases: Purchase[]; membership: Membership; benefits?: string[]; testCheckout: boolean; asOf: number };
type Checkout = { order: string; key: string };
type CheckoutResponse = { razorpay_payment_id: string; razorpay_signature: string };
type Update = { purchase: Purchase; checkout?: Checkout | null };

const button = 'rounded-lg bg-[#B6F36A] px-4 py-2.5 text-sm font-semibold text-[#111218] disabled:opacity-50';
const secondary = 'min-h-11 rounded-lg border border-[#343640] px-3 py-2 text-sm hover:border-[#B6F36A] disabled:opacity-50';
const panel = 'rounded-2xl border border-[#2A2C35] bg-[#1D1F26] p-5';
const pending = (purchase: Purchase) => ['creating', 'pending'].includes(purchase.state);
const states: Record<Purchase['state'], string> = {
  creating: 'Preparing checkout', pending: 'Payment verification pending', expired: 'Checkout expired',
  captured: 'Payment verified', refund_review: 'Refund review', refunded: 'Refunded',
  disputed: 'Dispute under review', charged_back: 'Payment reversed',
};

async function membershipRequest<T>(input?: object): Promise<T> {
  const response = await fetch('/api/student/membership', {
    cache: 'no-store', signal: AbortSignal.timeout(25_000),
    ...(input ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Membership could not be loaded.');
  return result;
}

function status(membership: Membership) {
  if (!membership.approved) return 'Access suspended';
  if (membership.paidUntil) return 'Paid · Active';
  if (membership.trial) return 'Launch Trial';
  if (membership.grantUntil) return 'Temporary Premium access';
  if (membership.scheduledAt) return 'Paid · Scheduled';
  if (membership.pending) return 'Payment pending';
  return membership.expiredAt ? 'Paid · Expired' : 'Free';
}

export function MembershipPage({ account = false }: { account?: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState('');
  const [coupon, setCoupon] = useState('');
  const [applied, setApplied] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const request = useRef('');

  const refresh = useCallback(() => membershipRequest<Data>().then(setData), []);
  useEffect(() => { void refresh().catch(reason => setError(reason.message)); }, [refresh]);

  function openCheckout(checkout: Checkout, purchase: Purchase) {
    const gateway = (window as Window & { Razorpay?: new (options: object) => { open: () => void } }).Razorpay;
    if (!gateway) throw new Error('Checkout could not load. Reopen it from My Subscription.');
    const instance = new gateway({
      key: checkout.key, order_id: checkout.order, amount: purchase.amount, currency: 'INR',
      name: 'tapmi_lockd.in', description: purchase.snapshot.name + ' (Test Mode)',
      theme: { color: '#B6F36A' }, timeout: Math.max(1, Math.floor((Date.parse(purchase.reserved_until) - Date.now()) / 1000)),
      modal: { ondismiss: () => { setBusy(false); void refresh().catch(reason => setError(reason.message)); } },
      handler: async (result: CheckoutResponse) => {
        try {
          const update = await membershipRequest<Update>({ action: 'verify', id: purchase.id,
            payment: result.razorpay_payment_id, signature: result.razorpay_signature });
          setNotice(states[update.purchase.state]);
          setSelected('');
          await refresh();
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : 'Check your saved purchase shortly.');
        } finally { setBusy(false); }
      },
    });
    instance.open();
  }

  async function run(action: () => Promise<boolean | void>) {
    setError('');
    setNotice('');
    setBusy(true);
    let opened = false;
    try { opened = await action() === true; }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Please try again.'); }
    finally { if (!opened) setBusy(false); }
  }

  const plan = data?.offers.find(item => item.id === selected);
  const now = data?.asOf ?? 0;
  const current = data?.purchases.find(p => p.starts_at && p.expires_at &&
    Date.parse(p.starts_at) <= now && Date.parse(p.expires_at) > now && ['captured', 'disputed'].includes(p.state));
  const monthly = data?.offers.find(item => item.months === 1)?.amount;
  const canPurchase = data?.testCheckout === true && !data.membership.trial;
  return <div className="mx-auto max-w-6xl space-y-5">
    {canPurchase && <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive"
      onReady={() => setReady(true)} onError={() => setError('Razorpay checkout could not load.')} />}
    <header className="space-y-2">
      <h1 className="text-2xl font-bold sm:text-3xl">{account ? 'My Subscription' : 'Level up your semester'}</h1>
      <p className="text-sm text-[#B0B1BE]">{data?.membership.trial
        ? 'Premium access is included during Free Launch. No payment or renewal is required.'
        : 'One prepaid membership. Renew only when you choose.'}</p>
      <Link className="text-sm font-semibold text-[#B6F36A]" href={account ? '/premium' : '/my-subscription'}>
        {account ? 'Explore Premium plans' : 'My Subscription'}
      </Link>
    </header>
    {notice && <p role="status" className="text-sm text-[#B6F36A]">{notice}</p>}
    {error && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-300">
      <span>{error}</span>{!data && <button className={secondary} onClick={() => void run(refresh)}>Try again</button>}
    </div>}
    {!data && !error && <p role="status">Loading memberships…</p>}
    {data?.membership.trial && <div className={panel}>
      <p className="font-semibold text-[#B6F36A]">{data.membership.trial.title}</p>
      <p>{data.membership.trial.description} Ends {formatDate(data.membership.trial.expiresAt)}.</p>
    </div>}
    {data && <section className={panel}>
      <h2 className="font-semibold">{status(data.membership)}</h2>
      {current && <p>{current.snapshot.name} · {formatPrice(current.amount)} · Began {formatDate(current.starts_at!)}</p>}
      {data.membership.paidUntil && <p>Available until {formatDate(data.membership.paidUntil)}.</p>}
      {data.membership.grantUntil && <p>Manual access until {formatDate(data.membership.grantUntil)}.</p>}
      {data.membership.scheduledAt && <p>Next paid period starts {formatDate(data.membership.scheduledAt)}.</p>}
    </section>}
    {!account && data?.membership.trial && <section className={panel}>
      <h2 className="font-semibold">Premium subscriptions are paused during Free Launch</h2>
      <p className="mt-1 text-sm text-[#B0B1BE]">Your approved account has access until {formatDate(data.membership.trial.expiresAt)}. No payment is requested, and access will not renew automatically.</p>
    </section>}
    {!account && data && !data.membership.trial && <>
      {data.offers.length === 0 && <p>No plans are currently available.</p>}
      <div className="grid min-w-0 gap-4 md:grid-cols-3">
        {data.offers.map(item => {
          const saving = monthly && item.months > 1 ? monthly * item.months - item.quote.amount : 0;
          return <section key={item.id} className={panel + (item.featured ? ' border-[#B6F36A]' : '')}>
            <h2 className="text-lg font-semibold">{item.name}</h2>
            <p className="my-2 text-sm text-[#B0B1BE]">{item.description}</p>
            <p className="text-2xl font-semibold">{formatPrice(item.quote.amount)}</p>
            <p>Upfront for {item.months} {item.months === 1 ? 'month' : 'months'} · {formatPrice(Math.round(item.quote.amount / item.months))}/month</p>
            {item.quote.discounts.map(discount => <p key={discount.name} className="text-sm text-[#B6F36A]">{discount.name} · {formatPrice(discount.amount)} off</p>)}
            {!!saving && saving > 0 && <p className="my-2 text-sm">Save {formatPrice(saving)} compared with monthly pricing.</p>}
            <button className={secondary + ' mt-4'} disabled={busy} onClick={() => {
              setSelected(item.id); setCoupon(''); setApplied(''); setQuote(item.quote); setError('');
              request.current = crypto.randomUUID();
            }}>Review {item.name}</button>
          </section>;
        })}
      </div>
      {plan && quote && <section className={panel + ' space-y-3'}>
        <h2 className="font-semibold">Review {plan.name}</h2>
        <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
          event.preventDefault();
          void run(async () => {
            const result = await membershipRequest<{ quote: Quote }>({ action: 'quote', plan: plan.id, coupon });
            setQuote(result.quote); setApplied(coupon); request.current = crypto.randomUUID();
          });
        }}>
          <label className="grid gap-1 text-sm">Coupon code
            <input className="w-52 rounded-lg border border-[#343640] bg-[#111218] p-2" value={coupon} maxLength={32} onChange={e => setCoupon(e.target.value)} />
          </label>
          <button className={secondary} disabled={busy}>Apply</button>
        </form>
        {applied && <p className="text-sm text-[#B6F36A]">Coupon applied: {applied.trim().toUpperCase()}</p>}
        <p>Listed {formatPrice(quote.listed)} · Discount {formatPrice(quote.listed - quote.amount)} · Pay {formatPrice(quote.amount)}</p>
        {quote.campaignEnd && <p>Paid access starts after the trial ends on {formatDate(quote.campaignEnd)}, or after any later prepaid period.</p>}
        <p className="text-sm text-[#B0B1BE]">One-time prepaid access. For payment issues or applicable refund or dispute rights, contact the tapmi_lockd.in administrator.</p>
        {canPurchase ? <button className={button} disabled={!ready || busy || coupon.trim().toUpperCase() !== applied.trim().toUpperCase()} onClick={() => void run(async () => {
          const update = await membershipRequest<Update>({ action: 'reserve', plan: plan.id, coupon: applied, request: request.current, quote });
          if (update.checkout) { openCheckout(update.checkout, update.purchase); return true; }
          setNotice(states[update.purchase.state]);
          await refresh();
        })}>{busy ? 'Preparing checkout…' : 'Continue with Razorpay Test Mode'}</button> : <div className="space-y-1 text-sm text-[#B0B1BE]">
          <p className="font-medium text-[#F1F2F4]">Premium subscriptions are coming soon.</p>
          <p className="text-xs">Free access continues. No payment is taken from this page.</p>
        </div>}
        <Link href="/my-subscription" className="ml-3 text-sm text-[#B6F36A]">Check a payment</Link>
      </section>}
      <section className={panel}>
        <h2 className="font-semibold">Premium access</h2>
        <ul className="my-2 list-inside list-disc text-sm">{(data.benefits ?? ['Premium Notes Vault']).map(benefit => <li key={benefit}>{benefit}</li>)}</ul>
        <details className="py-2"><summary>What happens when my membership ends?</summary>
          <p className="mt-2 text-sm">Free access continues and your saved progress stays in your account.</p></details>
        <details className="py-2"><summary>How do I check a payment?</summary>
          <p className="mt-2 text-sm">Open My Subscription. If a payment is still pending, check its status there before paying again.</p></details>
      </section>
    </>}
    {account && <AIUsage />}
    {data && account && <section className={panel + ' space-y-3'}>
      <h2 className="font-semibold">Purchase history</h2>
      {!data.purchases.length && <p className="text-sm text-[#B0B1BE]">No purchases yet.</p>}
      {data.purchases.map(purchase => <article key={purchase.id} className="flex flex-wrap items-start justify-between gap-3 border-t border-[#343640] py-3">
        <div>
          <p className="font-medium">{purchase.snapshot.name} · {formatPrice(purchase.amount)}</p>
          <p className="text-sm text-[#B0B1BE]">{states[purchase.state]} · {formatDate(purchase.created_at)}</p>
          {purchase.snapshot.discounts.map(discount => <p key={discount.name} className="text-sm">{discount.name}: {formatPrice(discount.amount)} off</p>)}
          {purchase.starts_at && purchase.expires_at && <p className="text-sm">{formatDate(purchase.starts_at)} through {formatDate(purchase.expires_at)}</p>}
          {purchase.refunded_amount > 0 && <p className="text-sm">Refund recorded: {formatPrice(purchase.refunded_amount)}</p>}
        </div>
        {(pending(purchase) || purchase.state === 'expired') && <button className={secondary} disabled={busy} onClick={() => void run(async () => {
          const update = await membershipRequest<Update>({ action: 'reconcile', id: purchase.id });
          setNotice(states[update.purchase.state]); await refresh();
        })}>Check payment</button>}
        {canPurchase && purchase.state === 'pending' && Date.parse(purchase.reserved_until) > now &&
          <button className={secondary} disabled={busy || !ready} onClick={() => void run(async () => {
            const update = await membershipRequest<Update>({ action: 'resume', id: purchase.id });
            if (update.checkout) { openCheckout(update.checkout, update.purchase); return true; }
            setNotice(states[update.purchase.state]); await refresh();
          })}>Resume checkout</button>}
      </article>)}
    </section>}
  </div>;
}
