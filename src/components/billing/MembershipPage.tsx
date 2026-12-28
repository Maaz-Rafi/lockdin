'use client';

import Image from 'next/image';
import { Shimmer } from '@/components/ui/Shimmer';
import Link from 'next/link';
import Script from 'next/script';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Archive, CircleQuestionMark, Compass, FileText, MessageCircle, Presentation, Receipt, Sparkles, Swords, WandSparkles, X } from 'lucide-react';
import { AIUsage } from '@/components/ai/AIUsage';
import { poster } from '@/components/arena/poster';
import { useStudent } from '@/components/auth/StudentProvider';
import { studentDisplayName } from '@/lib/auth/display-name';
import { bestPlan, monthsLater, planChoices, untilTomorrow } from '@/lib/billing/plans.mjs';
import { formatDate, formatDay, formatPrice, type Membership, type Plan, type Purchase, type Quote } from '@/lib/billing/types';
import { openLockie } from '@/components/guide/FloatingLockieAssistant';
import { PartyPopper } from './PartyPopper';
import { PassTicket, PriceTicket } from './PlanTicket';
import styles from './plans.module.css';

type Offer = Plan & { id: string; quote: Quote };
type Choice = Offer & { label: string; perMonth: number; saving: number };
type Compared = { free: string; plus: string };
type Data = {
  offers: Offer[]; purchases: Purchase[]; membership: Membership;
  compare: { guide: Compared; lockie: Compared; explain: Compared; papers: Compared };
  checkoutReady?: boolean; testCheckout: boolean; asOf: number;
};
type Checkout = { order: string; key: string };
type CheckoutResponse = { razorpay_payment_id: string; razorpay_signature: string };
type Update = { purchase: Purchase; checkout?: Checkout | null };

const secondsLeft = (purchase: Purchase) => Math.max(1, Math.floor((Date.parse(purchase.reserved_until) - Date.now()) / 1000));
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

/** True once for every payment that went through in the last day, however it was confirmed. */
function newlyPaid({ purchases, asOf }: Data) {
  const fresh = purchases.filter((p) => p.state === 'captured' && asOf - Date.parse(p.created_at) < 86_400_000);
  try {
    const unseen = fresh.filter((p) => !localStorage.getItem(`lockdin-party:${p.id}`));
    unseen.forEach((p) => localStorage.setItem(`lockdin-party:${p.id}`, '1'));
    return unseen.length > 0;
  } catch { return false; }
}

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

export function MembershipPage({ account = false }: { account?: boolean }) {
  const { profile } = useStudent();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [picked, setPicked] = useState('');
  const [sheet, setSheet] = useState<{ plan: string; coupon: boolean } | null>(null);
  const [coupon, setCoupon] = useState('');
  const [applied, setApplied] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const request = useRef('');
  const [party, setParty] = useState(false);
  const endParty = useCallback(() => setParty(false), []);

  const refresh = useCallback(() => membershipRequest<Data>().then((next) => {
    setData(next);
    if (newlyPaid(next)) setParty(true);
  }), []);
  useEffect(() => {
    void refresh().catch((reason) => setError(reason.message));
  }, [refresh]);

  // A page that stays open over midnight, or comes back from the background, shows the new number of days.
  const asOf = data?.asOf;
  useEffect(() => {
    if (!asOf) return;
    const loaded = Date.now();
    const update = () => void refresh().catch(() => {});
    const timer = window.setTimeout(update, untilTomorrow(asOf) + 2000);
    const onShow = () => { if (document.visibilityState === 'visible' && Date.now() - loaded > 60_000) update(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', onShow); };
  }, [asOf, refresh]);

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
      timeout: secondsLeft(purchase),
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

  const now = data?.asOf ?? 0;
  const membership = data?.membership;
  const choices: Choice[] = data ? planChoices(data.offers) : [];
  const plan = choices.find((item) => item.id === picked) ?? choices.find((item) => item.id === bestPlan(choices)?.id);
  const checkoutPlan = choices.find((item) => item.id === sheet?.plan);
  const canPurchase = Boolean(data && (data.checkoutReady ?? data.testCheckout) === true && !data.membership.trial);
  const waiting = Boolean(membership?.pending || data?.purchases.some(pending));

  // The pass on screen: paid time first, then access from the admin, then the free launch.
  const paid = data?.purchases.filter((p) => p.starts_at && p.expires_at && ['captured', 'disputed'].includes(p.state)) ?? [];
  const running = paid.find((p) => Date.parse(p.starts_at!) <= now && Date.parse(p.expires_at!) > now);
  const lastPaid = paid.map((p) => p.expires_at!).filter((end) => Date.parse(end) > now).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  const pass = !membership?.premium ? null
    : membership.paidUntil ? { title: 'LOCKD+', from: running?.starts_at ?? null, until: membership.paidUntil }
    : membership.grantUntil ? { title: 'LOCKD+', from: null, until: membership.grantUntil }
    : membership.trial ? { title: 'Launch Pass', from: membership.trial.startsAt, until: membership.trial.expiresAt } : null;

  function start(id: string, withCoupon = false) {
    const offer = data?.offers.find((item) => item.id === id);
    if (!offer) return;
    setCoupon('');
    setApplied('');
    setQuote(offer.quote);
    setError('');
    setNotice('');
    request.current = crypto.randomUUID();
    setSheet({ plan: id, coupon: withCoupon });
  }

  function applyCoupon(event: FormEvent) {
    event.preventDefault();
    if (!checkoutPlan) return;
    if (applied) {
      setCoupon('');
      setApplied('');
      setQuote(checkoutPlan.quote);
      request.current = crypto.randomUUID();
      return;
    }
    void run(async () => {
      const result = await membershipRequest<{ quote: Quote }>({ action: 'quote', plan: checkoutPlan.id, coupon });
      setQuote(result.quote);
      setApplied(coupon.trim().toUpperCase());
      request.current = crypto.randomUUID();
    });
  }

  const pay = () => void run(async () => {
    if (!checkoutPlan || !quote) return;
    const update = await membershipRequest<Update>({ action: 'reserve', plan: checkoutPlan.id, coupon: applied, request: request.current, quote });
    // Our sheet closes first: the payment window cannot be used underneath it.
    setSheet(null);
    if (update.checkout) {
      openCheckout(update.checkout, update.purchase);
      return true;
    }
    setNotice(states[update.purchase.state]);
    await refresh();
  });

  const messages = (
    <>
      {notice && <p role="status" className={`${styles.say} ${styles.good}`}>{notice}</p>}
      {error && !sheet && (
        <div role="alert" className={`${styles.say} ${styles.bad}`}>
          <span>{error}</span>
          {!data && <button type="button" onClick={() => void run(refresh)}>Try again</button>}
        </div>
      )}
      {waiting && !account && (
        <p className={styles.say}>Your last payment is still being checked. Do not pay twice. <Link href="/my-subscription#payments">Check my payment</Link></p>
      )}
      {membership && !membership.approved && <p className={styles.say}>Your account is paused, so LOCKD+ is off for now. <Link href="/feedback">Ask for help</Link></p>}
    </>
  );
  const firstName = studentDisplayName(profile).split(' ')[0];
  const ticket = pass && (
    <PassTicket profile={profile} name={firstName} title={pass.title} from={pass.from} until={pass.until} now={now} />
  );

  return (
    <div className={`${styles.page} ${poster.variable}`}>
      {canPurchase && (
        <Script
          src="https://checkout.razorpay.com/v1/checkout.js"
          strategy="afterInteractive"
          onReady={() => setReady(true)}
          onError={() => setError('The payment window could not load. Check your internet and reload.')}
        />
      )}

      {party && <PartyPopper onDone={endParty} />}
      {account && <h1 className="mb-5">My Subscription</h1>}
      {!data && messages}
      {!data && !error && <Shimmer label="One second…" kind="page" />}

      {data && account && (
        <>
          {messages}
          <div className={styles.columns}>
            <div>
              {ticket ?? (
                <section className={styles.panel}>
                  <h2>You are on Free</h2>
                  <p>{membership?.expiredAt ? `LOCKD+ ended on ${formatDay(membership.expiredAt)}. Your notes, XP and progress are all still here.` : 'Your notes, XP and progress are saved.'}</p>
                </section>
              )}
              {!membership?.trial && <Link href="/premium" className={`${styles.small} ${styles.hot} mt-4`}>{pass ? 'Add more time' : 'See LOCKD+'}</Link>}
            </div>
            <div className="grid gap-5">
              <div id="ai"><AIUsage open /></div>
              <section id="payments" className={styles.panel}>
                <h2>My payments</h2>
                {!data.purchases.length && <p>Nothing yet.</p>}
                {data.purchases.map((purchase) => (
                  <Payment key={purchase.id} purchase={purchase} busy={busy}
                    onCheck={() => void run(async () => {
                      const update = await membershipRequest<Update>({ action: 'reconcile', id: purchase.id });
                      setNotice(states[update.purchase.state]);
                      await refresh();
                    })}
                    onResume={canPurchase && ready && purchase.state === 'pending' && Date.parse(purchase.reserved_until) > now
                      ? () => void run(async () => {
                        const update = await membershipRequest<Update>({ action: 'resume', id: purchase.id });
                        if (update.checkout) {
                          openCheckout(update.checkout, update.purchase);
                          return true;
                        }
                        setNotice(states[update.purchase.state]);
                        await refresh();
                      }) : undefined} />
                ))}
              </section>
            </div>
          </div>
        </>
      )}

      {data && !account && !pass && (
        <>
          {messages}
          <div className={styles.columns}>
            <div>
              <h1>Unlock the whole semester</h1>
              <p className={styles.lead}>Pay once. It never renews by itself.</p>
              {plan ? (
                <>
                  <PriceTicket amount={plan.quote.amount} months={plan.months} saving={plan.saving} />
                  <div className={styles.pick} role="group" aria-label="How long">
                    {choices.map((item) => (
                      <button key={item.id} type="button" aria-pressed={item.id === plan.id} onClick={() => setPicked(item.id)}>
                        {item.label}<small>{formatPrice(item.perMonth)} a month</small>
                      </button>
                    ))}
                  </div>
                  <button type="button" className={styles.main} disabled={!canPurchase || busy} onClick={() => start(plan.id)}>
                    {canPurchase ? `Get ${plan.label} for ${formatPrice(plan.quote.amount)}` : 'Coming soon'}
                  </button>
                  {canPurchase
                    ? <button type="button" className={styles.coupon} onClick={() => start(plan.id, true)}>I have a coupon</button>
                    : <p className={styles.soon}>Payments open soon. Everything free stays free.</p>}
                </>
              ) : <p className={styles.say}>No plans are open right now. Everything free stays free.</p>}
            </div>
            <Compare compare={data.compare} />
          </div>
          <Answers />
        </>
      )}

      {data && !account && pass && (
        <>
          <h1>You’re in. Everything is unlocked.</h1>
          <div className="mt-5 empty:hidden">{messages}</div>
          <div className={styles.member}>
            <div>
              {ticket}
              <div className={styles.calm}>
                <Image src="/lockie/lockie-happy.webp" alt="" width={184} height={184} />
                <p>
                  <b>{formatDay(pass.until, false)} is not a trap.</b>
                  <span>{membership?.trial && pass.title === 'Launch Pass' ? 'The Launch Pass is free. No card, no bill, nothing to cancel.' : 'Nothing renews by itself. You decide if and when to add more.'}</span>
                </p>
              </div>
            </div>
            {membership?.trial ? <Compare compare={data.compare} /> : choices.length > 0 && (
              <section className={`${styles.panel} ${styles.add}`}>
                <h2>Add more time</h2>
                <p>{!canPurchase ? 'Payments open soon.' : lastPaid ? `It starts after ${formatDay(lastPaid, false)}. You lose no days.` : 'It starts the day you pay.'}</p>
                <ul>
                  {choices.map((item) => (
                    <li key={item.id}>
                      <div><b>{item.label}</b><small>{formatPrice(item.perMonth)} a month</small></div>
                      <button type="button" className={`${styles.small} ${canPurchase && item.id === bestPlan(choices)?.id ? styles.hot : ''}`}
                        aria-label={`Add ${item.label} for ${formatPrice(item.quote.amount)}`} disabled={!canPurchase || busy} onClick={() => start(item.id)}>
                        {formatPrice(item.quote.amount)}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <nav className={styles.links} aria-label="Membership">
            <Link href="/my-subscription#ai"><Sparkles size={18} aria-hidden /> AI left this month</Link>
            <Link href="/my-subscription#payments"><Receipt size={18} aria-hidden /> My payments</Link>
            <button type="button" onClick={openLockie}><CircleQuestionMark size={18} aria-hidden /> Need help?</button>
          </nav>
        </>
      )}

      {sheet && checkoutPlan && quote && (
        <Sheet title={`${checkoutPlan.label} of LOCKD+`} onClose={() => setSheet(null)}>
          <form onSubmit={applyCoupon}>
            <input aria-label="Coupon code" placeholder="Coupon code" value={coupon} maxLength={32} readOnly={Boolean(applied)} data-first={sheet.coupon || undefined}
              autoCapitalize="characters" autoComplete="off" onChange={(event) => setCoupon(event.target.value)} />
            <button className={styles.small} disabled={busy || !coupon.trim()}>{applied ? 'Remove' : 'Apply'}</button>
          </form>
          {error && <p role="alert" className={styles.bad}>{error}</p>}
          <p className={styles.line}><span>{checkoutPlan.label}</span><span>{formatPrice(quote.listed)}</span></p>
          {quote.discounts.map((discount) => (
            <p key={discount.name} className={`${styles.line} ${styles.good}`}><span>{discount.name}</span><span>− {formatPrice(discount.amount)}</span></p>
          ))}
          <p className={styles.pay}><span>You pay</span><span>{formatPrice(quote.amount)}</span></p>
          <button type="button" className={styles.main} disabled={!canPurchase || !ready || busy || coupon.trim().toUpperCase() !== applied} onClick={pay}>
            {!canPurchase ? 'Coming soon' : busy ? 'One second…' : `Pay ${formatPrice(quote.amount)}`}
          </button>
          <p className={styles.fine}>One payment. {lastPaid || quote.campaignEnd
            ? `Your ${checkoutPlan.label} start${checkoutPlan.months === 1 ? 's' : ''} after ${formatDay([lastPaid, quote.campaignEnd].filter(Boolean).sort((a, b) => Date.parse(b!) - Date.parse(a!))[0]!)}.`
            : `Works until ${formatDay(monthsLater(now, checkoutPlan.months))}.`}</p>
        </Sheet>
      )}
    </div>
  );
}

function Compare({ compare }: { compare: Data['compare'] }) {
  const rows = [
    { icon: Compass, name: 'Guide Home', ...compare.guide },
    { icon: Presentation, name: 'AI Tutor', free: '1 topic', plus: 'Every chapter' },
    { icon: Archive, name: 'The Vault', free: 'Class notes', plus: '+ LOCKD+ notes' },
    { icon: MessageCircle, name: 'Lockie on any page', ...compare.lockie },
    { icon: WandSparkles, name: 'Explain this slide', ...compare.explain },
    { icon: Swords, name: 'Battles', free: 'Join rooms', plus: '1v1 and hosting' },
    { icon: FileText, name: 'Sample papers', ...compare.papers },
  ];
  return (
    <section className={styles.table} aria-label="Free or LOCKD+">
      <table>
        <thead><tr><td /><th scope="col">Free</th><th scope="col">LOCKD+</th></tr></thead>
        <tbody>
          {rows.map(({ icon: Icon, name, free, plus }) => (
            <tr key={name}><th scope="row"><span><Icon size={20} aria-hidden />{name}</span></th><td>{free}</td><td>{plus}</td></tr>
          ))}
        </tbody>
      </table>
      <p className={styles.also}>Also: Rescue Kit, Memory Lab, Watch It Instead</p>
    </section>
  );
}

function Answers() {
  return (
    <dl className={styles.answers}>
      <div><dt>What if it ends?</dt><dd>You go back to Free. Your notes, XP and progress stay.</dd></div>
      <div><dt>Is there a limit?</dt><dd>Only on AI, every month. You can always see what is left.</dd></div>
      <div><dt>Paid but still locked?</dt><dd>Tap <Link href="/my-subscription#payments">Check my payment</Link>. Do not pay twice.</dd></div>
    </dl>
  );
}

function Payment({ purchase, busy, onCheck, onResume }: { purchase: Purchase; busy: boolean; onCheck: () => void; onResume?: () => void }) {
  return (
    <article className={styles.paid}>
      <div>
        <b>{purchase.snapshot.name}, {formatPrice(purchase.amount)}</b>
        <p>{states[purchase.state]}, {formatDate(purchase.created_at)}</p>
        {purchase.snapshot.discounts.map((discount) => <p key={discount.name}>{discount.name}: {formatPrice(discount.amount)} off</p>)}
        {purchase.starts_at && purchase.expires_at && <p>{formatDay(purchase.starts_at)} to {formatDay(purchase.expires_at)}</p>}
        {purchase.refunded_amount > 0 && <p>Refunded: {formatPrice(purchase.refunded_amount)}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {(pending(purchase) || purchase.state === 'expired') && <button type="button" className={styles.small} disabled={busy} onClick={onCheck}>Check my payment</button>}
        {onResume && <button type="button" className={`${styles.small} ${styles.hot}`} disabled={busy} onClick={onResume}>Finish paying</button>}
      </div>
    </article>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Opening a dialog focuses its first button, so the coupon box is picked after that.
    dialog?.querySelector<HTMLElement>('[data-first]')?.focus();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} className={styles.sheet} onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === ref.current) onClose(); }}>
      <div className={styles.sheetTop}><h2>{title}</h2><button type="button" aria-label="Close" className={styles.close} onClick={onClose}><X size={21} aria-hidden /></button></div>
      {children}
    </dialog>
  );
}
