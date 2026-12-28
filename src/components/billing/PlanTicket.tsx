'use client';

import Image from 'next/image';
import type { CSSProperties, PointerEvent, ReactNode } from 'react';
import { StudentAvatar } from '@/components/ui/StudentAvatar';
import { formatDay, formatPrice } from '@/lib/billing/types';
import { daysLeft, monthsText, passDots } from '@/lib/billing/plans.mjs';
import type { Profile } from '@/types';
import styles from './plans.module.css';

/** The ticket leans towards the mouse, and the light follows it. The rest is CSS. */
function lean(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType !== 'mouse') return;
  const box = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width, y = (event.clientY - box.top) / box.height;
  event.currentTarget.style.setProperty('--px', x.toFixed(3));
  event.currentTarget.style.setProperty('--py', y.toFixed(3));
}

function Ticket({ children, stub, className, label }: { children: ReactNode; stub: ReactNode; className?: string; label: string }) {
  return (
    <div className={`${styles.ticketBox} ${className ?? ''}`} role="group" aria-label={label} onPointerMove={lean}>
      <div className={styles.lift}>
        <div className={styles.ticket}><span className={styles.shine} aria-hidden /><div className={styles.body}>{children}</div><div className={styles.stub}>{stub}</div></div>
      </div>
    </div>
  );
}

/** Long numbers get smaller letters, so they always fit. */
const fit = (text: string, short: number) => ({ '--shrink': Math.min(1, short / text.length) } as CSSProperties);

export function PriceTicket({ amount, months, saving }: { amount: number; months: number; saving: number }) {
  const price = formatPrice(amount), saved = saving > 0 ? formatPrice(saving) : String(months);
  return (
    <Ticket label={`LOCKD+ for ${monthsText(months)}: ${price}`} className={styles.price}
      stub={<><span>{saving > 0 ? 'You save' : 'Just'}</span><b className={styles.big} style={fit(saved, 4)}>{saved}</b>{saving <= 0 && <span>{months === 1 ? 'month' : 'months'}</span>}</>}>
      <span className={styles.brand}>LOCKD+</span>
      <b key={price} className={styles.big} style={fit(price, 4)}>{price}</b>
      <span className={styles.once}>{monthsText(months)}, paid once</span>
      <Image src="/lockie/lockie-thumbsup.webp" alt="" width={282} height={282} priority />
    </Ticket>
  );
}

export function PassTicket({ profile, name, title, from, until, now }: {
  profile: Profile; name: string; title: string; from: string | null; until: string; now: number;
}) {
  const end = Date.parse(until), left = daysLeft(end, now);
  const dots = passDots(from ? Date.parse(from) : now, end, now);
  return (
    <Ticket label={`${title} until ${formatDay(until)}`} className={styles.pass}
      stub={<>{left ? <b className={styles.big} style={fit(String(left), 2)}>{left}</b> : <b className={styles.big} style={fit('Last', 2)}>Last</b>}<span>{left === 0 ? 'day' : left === 1 ? 'day left' : 'days left'}</span></>}>
      <div className={styles.passTop}><span className={styles.brand}>{title}</span><span className={styles.until}>Until {formatDay(until)}</span></div>
      <div className={styles.who}>
        <span className={styles.face}><StudentAvatar square name={name} seed={profile.id} avatarKey={profile.avatar_key} avatarUrl={profile.avatar_url} avatarStatus={profile.avatar_status} /></span>
        <div><b>{name}</b><span>Semester {profile.semester}, BBA</span><span className={styles.untilLow}>Until {formatDay(until)}</span></div>
      </div>
      <div className={styles.dots} aria-hidden style={{ '--dots': dots.length > 31 ? Math.ceil(dots.length / 2) : Math.max(dots.length, 20) } as CSSProperties}>
        {dots.map((on, i) => <i key={i} className={on ? undefined : styles.used} style={{ '--i': i } as CSSProperties} />)}
      </div>
    </Ticket>
  );
}
