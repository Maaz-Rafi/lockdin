'use client';

import Link from 'next/link';
import Script from 'next/script';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AIUsage } from '@/components/ai/AIUsage';
import { useStudent } from '@/components/auth/StudentProvider';
import { studentDisplayName } from '@/lib/auth/display-name';
import { MembershipCard } from './MembershipCard';
import { formatDate, formatPrice, type Membership, type Plan, type Purchase, type Quote } from '@/lib/billing/types';

type Offer = Plan & { id: string; quote: Quote };
type BenefitGroup = { title: string; items: string[] };
type Data = { offers: Offer[]; purchases: Purchase[]; membership: Membership; benefits?: string[]; benefitGroups?: BenefitGroup[]; checkoutReady?: boolean; testCheckout: boolean; asOf: number };
type Checkout = { order: string; key: string };
type CheckoutResponse = { razorpay_payment_id: string; razorpay_signature: string };
type Update = { purchase: Purchase; checkout?: Checkout | null };

const button =
  'inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)] hover:opacity-90 disabled:opacity-50';
const secondary =
  'inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--line-strong)] bg-[var(--surface-2)] px-3.5 py-2 text-sm font-medium text-[var(--text)] hover:border-[var(--accent)] hover:bg-[var(--surface-3)] disabled:opacity-50';
const panel = 'rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5';
const pending = (purchase: Purchase) => ['creating', 'pending'].includes(purchase.state);
const states: Record<Purchase['state'], string> = {
  creating: 'Preparing checkout',
  pending: 'Payment verification pending',
  expired: 'Checkout expired',
  captured: 'Payment verified',
  refund_review: 'Refund review',
  refunded: 'Refunded',
  disputed: 'Dispute under review',
  charged_back: 'Payment reversed',
};

async function membershipRequest<T>(input?: object): Promise<T> {
  const response = await fetch('/api/student/membership', {
    cache: 'no-store',
    signal: AbortSignal.timeout(25_000),
    ...(input ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Membership could not be loaded.');
  return result;
}

function status(membership: Membership) {
  if (!membership.approved) return 'Access suspended';
  if (membership.paidUntil) return 'Paid · Active';
  if (membership.trial) return 'Launch Pass';
  if (membership.grantUntil) return 'Temporary Premium access';
  if (membership.scheduledAt) return 'Paid · Scheduled';
  if (membership.pending) return 'Payment pending';
  return membership.expiredAt ? 'Paid · Expired' : 'Free';
}

export function MembershipPage({ account = false }: { account?: boolean }) {
  const { profile } = useStudent();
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
  const reviewRef = useRef<HTMLElement>(null);

  const refresh = useCallback(() => membershipRequest<Data>().then(setData), []);
  useEffect(() => {
    void refresh().catch((reason) => setError(reason.message));
  }, [refresh]);

  function openCheckout(checkout: Checkout, purchase: Purchase) {
    const gateway = (window as Window & { Razorpay?: new (options: object) => { open: () => void } }).Razorpay;
    if (!gateway) throw new Error('Checkout could not load. Reopen it from My Subscription.');
    const instance = new gateway({
      key: checkout.key,
      order_id: checkout.order,
      amount: purchase.amount,
      currency: 'INR',
      name: 'LOCKD.IN',
      description: purchase.snapshot.name + (data?.testCheckout ? ' (Test Mode)' : ''),
      theme: { color: '#4F7391' },
      timeout: Math.max(1, Math.floor((Date.parse(purchase.reserved_until) - Date.now()) / 1000)),
      modal: {
        ondismiss: () => {
          setBusy(false);
          void refresh().catch((reason) => setError(reason.message));
        },
      },
      handler: async (result: CheckoutResponse) => {
        try {
          const update = await membershipRequest<Update>({
            action: 'verify',
            id: purchase.id,
            payment: result.razorpay_payment_id,
            signature: result.razorpay_signature,
          });
          setNotice(states[update.purchase.state]);
          setSelected('');
          await refresh();
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : 'Check your saved purchase shortly.');
        } finally {
          setBusy(false);
        }
      },
    });
    instance.open();
  }

  async function run(action: () => Promise<boolean | void>) {
    setError('');
    setNotice('');
    setBusy(true);
    let opened = false;
    try {
      opened = (await action()) === true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Please try again.');
    } finally {
      if (!opened) setBusy(false);
    }
  }

  const plan = data?.offers.find((item) => item.id === selected);
  const now = data?.asOf ?? 0;
  const current = data?.purchases.find(
    (p) =>
      p.starts_at &&
      p.expires_at &&
      Date.parse(p.starts_at) <= now &&
      Date.parse(p.expires_at) > now &&
      ['captured', 'disputed'].includes(p.state),
  );
  const monthly = data?.offers.find((item) => item.months === 1)?.amount;
  const canPurchase = Boolean(data && (data.checkoutReady ?? data.testCheckout) === true && !data.membership.trial);
  const activeTier: 'free' | 'launch' | 'premium' =
    data?.membership.paidUntil || data?.membership.grantUntil || (data?.membership.premium && !data?.membership.trial)
      ? 'premium'
      : data?.membership.trial
        ? 'launch'
        : 'free';
  const validTo = data?.membership.paidUntil
    ? formatDate(data.membership.paidUntil)
    : data?.membership.grantUntil
      ? formatDate(data.membership.grantUntil)
      : data?.membership.trial?.expiresAt
        ? formatDate(data.membership.trial.expiresAt)
        : '';
  const launchEnded = Boolean(data && !data.membership.trial && !data.membership.premium && data.membership.expiredAt);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {canPurchase && (
        <Script
          src="https://checkout.razorpay.com/v1/checkout.js"
          strategy="afterInteractive"
          onReady={() => setReady(true)}
          onError={() => setError('Razorpay checkout could not load.')}
        />
      )}

      <header className="space-y-2">
        <h1 className="type-page-title text-[var(--text)]">
          {account ? 'My Subscription' : 'Level up your semester.'}
        </h1>
        <p className="text-base text-[var(--text-2)]">
          {data?.membership.trial
            ? 'Premium access is included during Launch Pass. No payment or renewal is required.'
            : 'One prepaid membership. Renew only when you choose.'}
        </p>
        <Link
          className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--accent-text)] hover:underline"
          href={account ? '/premium' : '/my-subscription'}
        >
          {account ? 'Explore Premium plans' : 'My Subscription'}
        </Link>
      </header>

      {notice && (
        <p role="status" className="text-sm font-medium text-[var(--success)]">
          {notice}
        </p>
      )}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-[var(--danger)]">
          <span>{error}</span>
          {!data && (
            <button className={secondary} onClick={() => void run(refresh)}>
              Try again
            </button>
          )}
        </div>
      )}
      {!data && !error && (
        <p role="status" className="text-sm text-[var(--text-2)]">
          Loading memberships…
        </p>
      )}

      {data && activeTier !== 'free' && validTo && (
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <MembershipCard
            tier={activeTier}
            studentName={studentDisplayName(profile)}
            semester={profile.semester}
            validTo={validTo}
          />
          <section className={`${panel} flex-1 space-y-2`}>
            <h2 className="type-card-title text-[var(--text)]">{status(data.membership)}</h2>
            {data.membership.trial && (
              <p className="text-sm text-[var(--text-2)]">
                {data.membership.trial.title} · {data.membership.trial.description} Ends{' '}
                {formatDate(data.membership.trial.expiresAt)}.
              </p>
            )}
            {current && (
              <p className="text-sm text-[var(--text-2)]">
                {current.snapshot.name} · {formatPrice(current.amount)} · Began {formatDate(current.starts_at!)}
              </p>
            )}
            {data.membership.paidUntil && (
              <p className="text-sm text-[var(--text-2)]">Available until {formatDate(data.membership.paidUntil)}.</p>
            )}
            {data.membership.grantUntil && (
              <p className="text-sm text-[var(--text-2)]">Manual access until {formatDate(data.membership.grantUntil)}.</p>
            )}
            {data.membership.scheduledAt && (
              <p className="text-sm text-[var(--text-2)]">
                Next paid period starts {formatDate(data.membership.scheduledAt)}.
              </p>
            )}
          </section>
        </div>
      )}

      {data && activeTier === 'free' && (
        <section className={`${panel} space-y-2`}>
          <h2 className="type-card-title text-[var(--text)]">
            {launchEnded ? "Your Launch Pass ended. Here's what's still yours." : status(data.membership)}
          </h2>
          <p className="text-sm text-[var(--text-2)]">
            {launchEnded
              ? 'Free course materials, your saved progress, and your account history remain active.'
              : 'Free access is active on your account.'}
          </p>
        </section>
      )}

      {!account && data && !data.membership.trial && (
        <>
          {data.offers.length === 0 && (
            <p className="text-sm text-[var(--text-2)]">No plans are currently available.</p>
          )}
          <div className="grid min-w-0 gap-4 md:grid-cols-3">
            {data.offers.map((item) => {
              const saving = monthly && item.months > 1 ? monthly * item.months - item.quote.amount : 0;
              const isSelected = selected === item.id;
              return (
                <section
                  key={item.id}
                  className={`${panel} flex flex-col justify-between gap-4 ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : item.featured
                        ? 'border-[var(--line-strong)]'
                        : ''
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="type-card-title text-[var(--text)]">{item.name}</h2>
                      {item.featured && (
                        <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-text)]">
                          Popular
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[var(--text-2)]">{item.description}</p>
                    <p className="font-mono text-2xl font-medium tabular-nums text-[var(--text)]">
                      {formatPrice(item.quote.amount)}
                    </p>
                    <p className="text-xs text-[var(--text-2)] tabular-nums">
                      Upfront for {item.months} {item.months === 1 ? 'month' : 'months'} ·{' '}
                      {formatPrice(Math.round(item.quote.amount / item.months))}/month
                    </p>
                    {item.quote.discounts.map((discount) => (
                      <p key={discount.name} className="text-xs font-medium text-[var(--success)]">
                        {discount.name} · {formatPrice(discount.amount)} off
                      </p>
                    ))}
                    {!!saving && saving > 0 && (
                      <p className="text-xs text-[var(--text-2)]">
                        Save {formatPrice(saving)} compared with monthly pricing.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    className={isSelected ? button : secondary}
                    disabled={busy}
                    onClick={() => {
                      setSelected(item.id);
                      setCoupon('');
                      setApplied('');
                      setQuote(item.quote);
                      setError('');
                      request.current = crypto.randomUUID();
                      window.setTimeout(() => reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
                    }}
                  >
                    {isSelected ? 'Selected' : `Review ${item.name}`}
                  </button>
                </section>
              );
            })}
          </div>

          {plan && quote && (
            <section ref={reviewRef} className={`${panel} space-y-4`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="type-card-title text-[var(--text)]">Review {plan.name}</h2>
                <button
                  type="button"
                  className={secondary}
                  onClick={() => {
                    setSelected('');
                    setQuote(null);
                    setCoupon('');
                    setApplied('');
                  }}
                >
                  Cancel
                </button>
              </div>
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(async () => {
                    const result = await membershipRequest<{ quote: Quote }>({
                      action: 'quote',
                      plan: plan.id,
                      coupon,
                    });
                    setQuote(result.quote);
                    setApplied(coupon);
                    request.current = crypto.randomUUID();
                  });
                }}
              >
                <label className="grid gap-1 text-xs font-medium text-[var(--text-2)]">
                  Coupon code
                  <input
                    className="min-h-11 w-52 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)]"
                    value={coupon}
                    maxLength={32}
                    onChange={(e) => setCoupon(e.target.value)}
                  />
                </label>
                <button className={secondary} disabled={busy || !coupon.trim()}>
                  Apply
                </button>
                {applied && (
                  <button
                    type="button"
                    className={secondary}
                    disabled={busy}
                    onClick={() => {
                      setCoupon('');
                      setApplied('');
                      setQuote(plan.quote);
                      request.current = crypto.randomUUID();
                    }}
                  >
                    Remove coupon
                  </button>
                )}
              </form>
              {applied && (
                <p className="text-sm font-medium text-[var(--success)]">
                  Coupon applied: {applied.trim().toUpperCase()}
                </p>
              )}
              <p className="text-sm tabular-nums text-[var(--text)]">
                Listed {formatPrice(quote.listed)} · Discount {formatPrice(quote.listed - quote.amount)} · Pay{' '}
                <span className="font-mono font-semibold">{formatPrice(quote.amount)}</span>
              </p>
              {quote.campaignEnd && (
                <p className="text-sm text-[var(--text-2)]">
                  Paid access starts after the trial ends on {formatDate(quote.campaignEnd)}, or after any later prepaid period.
                </p>
              )}
              <p className="text-xs text-[var(--text-2)]">
                One-time prepaid access. For payment issues or applicable refund or dispute rights, contact the LOCKD.IN administrator.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {canPurchase ? (
                  <button
                    className={button}
                    disabled={!ready || busy || coupon.trim().toUpperCase() !== applied.trim().toUpperCase()}
                    onClick={() =>
                      void run(async () => {
                        const update = await membershipRequest<Update>({
                          action: 'reserve',
                          plan: plan.id,
                          coupon: applied,
                          request: request.current,
                          quote,
                        });
                        if (update.checkout) {
                          openCheckout(update.checkout, update.purchase);
                          return true;
                        }
                        setNotice(states[update.purchase.state]);
                        await refresh();
                      })
                    }
                  >
                    {busy ? 'Preparing checkout…' : 'Continue to checkout'}
                  </button>
                ) : (
                  <div className="space-y-1 text-sm text-[var(--text-2)]">
                    <p className="font-medium text-[var(--text)]">Premium subscriptions are coming soon.</p>
                    <p className="text-xs">Free access continues. No payment is taken from this page.</p>
                  </div>
                )}
                <Link href="/my-subscription" className={secondary}>
                  Check payment status
                </Link>
              </div>
            </section>
          )}

          <section className={`${panel} motion-enter space-y-5`}>
            <div className="space-y-1">
              <h2 className="type-card-title text-[var(--text)]">Everything included in LOCKD+</h2>
              <p className="text-sm text-[var(--text-2)]">
                Built specifically around your TAPMI BBA semester, syllabus, and uploaded course materials.
              </p>
            </div>

            {Array.isArray(data.benefitGroups) && data.benefitGroups.length > 0 ? (
              <div className="motion-stagger grid gap-3.5 sm:grid-cols-2">
                {data.benefitGroups.map((group) => (
                  <div
                    key={group.title}
                    className="motion-lift rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-4 space-y-2"
                  >
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--accent-text)]">
                      {group.title}
                    </h3>
                    <ul className="space-y-1.5 text-sm text-[var(--text-2)]">
                      {group.items.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <ul className="space-y-1.5 text-sm text-[var(--text-2)]">
                {(data.benefits ?? ['Premium Notes Vault']).map((benefit) => (
                  <li key={benefit}>· {benefit}</li>
                ))}
              </ul>
            )}

            <div className="pt-2 space-y-1">
              <h3 className="text-sm font-semibold text-[var(--text)]">Frequently Asked Questions</h3>
              <details className="border-t border-[var(--line)] pt-3">
                <summary className="cursor-pointer text-sm font-medium text-[var(--text)]">
                  What is the difference between Free access and LOCKD+?
                </summary>
                <p className="mt-2 text-sm text-[var(--text-2)]">
                  Free gives you core navigation, limited monthly previews, one AI Tutor lesson, and your saved notes. LOCKD+ unlocks every AI Tutor lesson, the full Premium Notes Vault, unlimited Explain This slide and PDF breakdowns, Lockie Session guided teaching, Memory Lab, Watch It Instead, Solo &amp; Group Quiz Rooms, Rescue Kit windows, and your full monthly AI study allowance.
                </p>
              </details>
              <details className="border-t border-[var(--line)] pt-3">
                <summary className="cursor-pointer text-sm font-medium text-[var(--text)]">
                  How does the AI study allowance work?
                </summary>
                <p className="mt-2 text-sm text-[var(--text-2)]">
                  LOCKD+ routes explanations across our fast 4-model Hybrid Gemini cascade first and automatically falls back to OpenAI when needed for harder problems or JSON grading. Lockie sessions are unlimited until your monthly AI allowance is used up, and you can see how much is left inside My Subscription and Settings.
                </p>
              </details>
              <details className="border-t border-[var(--line)] pt-3">
                <summary className="cursor-pointer text-sm font-medium text-[var(--text)]">
                  Does Explain This work on large 40+ page PDFs and PPTs?
                </summary>
                <p className="mt-2 text-sm text-[var(--text-2)]">
                  Yes. Single slides explain immediately in ELI5, Exam Answer, or TAPMI Case Style, while long decks run in progressive batches so you get a detailed, well-formatted overview, walkthrough, formulas, worked examples, and exam traps without timeouts.
                </p>
              </details>
              <details className="border-t border-[var(--line)] pt-3">
                <summary className="cursor-pointer text-sm font-medium text-[var(--text)]">
                  Are Group Quiz Rooms, Memory Lab, and Watch It Instead included?
                </summary>
                <p className="mt-2 text-sm text-[var(--text-2)]">
                  Yes. Host or join live group quiz rooms with up to 50 classmates using a 6-character code, explore curated Memory Lab mnemonics, and watch vetted topic walkthroughs right inside Watch It Instead.
                </p>
              </details>
              <details className="border-t border-[var(--line)] pt-3">
                <summary className="cursor-pointer text-sm font-medium text-[var(--text)]">
                  What happens when my membership ends?
                </summary>
                <p className="mt-2 text-sm text-[var(--text-2)]">
                  Free access continues automatically and all of your saved progress, XP, tasks, avatars, and study history remain safely in your account.
                </p>
              </details>
              <details className="border-t border-[var(--line)] pt-3">
                <summary className="cursor-pointer text-sm font-medium text-[var(--text)]">
                  Does LOCKD+ auto-renew?
                </summary>
                <p className="mt-2 text-sm text-[var(--text-2)]">
                  No. Every LOCKD+ plan is a one-time prepaid pass with zero automatic recurring charges. You only renew when you choose.
                </p>
              </details>
              <details className="border-t border-[var(--line)] pt-3">
                <summary className="cursor-pointer text-sm font-medium text-[var(--text)]">
                  How do I check a payment or Launch Pass status?
                </summary>
                <p className="mt-2 text-sm text-[var(--text-2)]">
                  Open My Subscription to view active passes, expiry dates, and receipts. If a payment is still pending, use &ldquo;Check payment status&rdquo; there before trying to pay again.
                </p>
              </details>
            </div>
          </section>
        </>
      )}

      {account && <AIUsage />}

      {data && account && (
        <section className={`${panel} space-y-3`}>
          <h2 className="type-card-title text-[var(--text)]">Purchase history</h2>
          {!data.purchases.length && <p className="text-sm text-[var(--text-2)]">No purchases yet.</p>}
          {data.purchases.map((purchase) => (
            <article
              key={purchase.id}
              className="flex flex-wrap items-start justify-between gap-3 border-t border-[var(--line)] py-3"
            >
              <div className="space-y-1">
                <p className="font-medium text-[var(--text)]">
                  {purchase.snapshot.name} · {formatPrice(purchase.amount)}
                </p>
                <p className="text-sm text-[var(--text-2)]">
                  {states[purchase.state]} · {formatDate(purchase.created_at)}
                </p>
                {purchase.snapshot.discounts.map((discount) => (
                  <p key={discount.name} className="text-sm text-[var(--success)]">
                    {discount.name}: {formatPrice(discount.amount)} off
                  </p>
                ))}
                {purchase.starts_at && purchase.expires_at && (
                  <p className="text-sm text-[var(--text-2)]">
                    {formatDate(purchase.starts_at)} through {formatDate(purchase.expires_at)}
                  </p>
                )}
                {purchase.refunded_amount > 0 && (
                  <p className="text-sm text-[var(--text-2)]">
                    Refund recorded: {formatPrice(purchase.refunded_amount)}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {(pending(purchase) || purchase.state === 'expired') && (
                  <button
                    className={secondary}
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        const update = await membershipRequest<Update>({
                          action: 'reconcile',
                          id: purchase.id,
                        });
                        setNotice(states[update.purchase.state]);
                        await refresh();
                      })
                    }
                  >
                    Check payment
                  </button>
                )}
                {canPurchase && purchase.state === 'pending' && Date.parse(purchase.reserved_until) > now && (
                  <button
                    className={secondary}
                    disabled={busy || !ready}
                    onClick={() =>
                      void run(async () => {
                        const update = await membershipRequest<Update>({
                          action: 'resume',
                          id: purchase.id,
                        });
                        if (update.checkout) {
                          openCheckout(update.checkout, update.purchase);
                          return true;
                        }
                        setNotice(states[update.purchase.state]);
                        await refresh();
                      })
                    }
                  >
                    Resume checkout
                  </button>
                )}
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
