'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { poster } from '@/components/arena/poster';
import { BrandMark } from '@/components/layout/BrandMark';
import styles from './door.module.css';

export { styles as door };

export type Pass = { name: string; year: string; email?: string; stamp: 'none' | 'ok' };

/** What the student holds up to Lockie. It fills in while they type. */
function StudentPass({ name, year, email, stamp }: Pass) {
  const first = name.trim();
  return (
    <div className={styles.pass} data-real={(first && year) || stamp === 'ok' ? '' : undefined} aria-hidden="true">
      <div className={styles.passTop}><span>Student pass</span><span className={styles.hole} /></div>
      <div className={styles.passBody}>
        <div className={styles.photo}>{first.charAt(0) || '?'}</div>
        <dl className={styles.fields}>
          <div><dt>Name</dt><dd data-empty={first ? undefined : ''}>{first || 'Who?'}</dd></div>
          <div><dt>College</dt><dd data-empty={year ? undefined : ''}>{year ? 'TAPMI BLR' : 'Prove it'}</dd></div>
          <div><dt>Joined</dt><dd data-empty={year ? undefined : ''}>{year || '20??'}</dd></div>
        </dl>
      </div>
      {email && <p className={styles.passMail}>{email}</p>}
      <div className={styles.bars} />
      {stamp === 'ok' ? <span className={styles.stamp} data-ok="">Verified</span> : <span className={styles.stamp}>Not verified</span>}
    </div>
  );
}

const MOODS = { front: { src: 'lockie-fullbody-front', w: 177, h: 449 }, laptop: { src: 'lockie-fullbody-three-quarter', w: 176, h: 448 } };

/** Lockie at the door on the left, the form on the right. */
export function DoorScene({ shout, says, pass, mood = 'front', children }: {
  shout: string; says: string; pass: Pass; mood?: keyof typeof MOODS; children: ReactNode;
}) {
  const lockie = MOODS[mood];
  return (
    <main className={`${styles.door} ${poster.variable}`}>
      <section className={styles.street} aria-label="Lockie at the door">
        <Link href="/" className={styles.brand}><BrandMark size={28} />LOCKD.IN</Link>
        <div className={styles.floor} aria-hidden="true" />
        <div className={styles.scene}>
          <div className={styles.words}>
            <p className={styles.shout}>{shout}</p>
            <p key={says} className={styles.says} role="status">{says}</p>
          </div>
          <Image src={`/lockie/${lockie.src}.webp`} width={lockie.w} height={lockie.h} alt="" className={styles.lockie} priority unoptimized />
          <StudentPass {...pass} />
        </div>
      </section>
      <section className={styles.desk}>{children}</section>
    </main>
  );
}
