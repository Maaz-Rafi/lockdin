import type { Metadata } from 'next';
import Link from 'next/link';
import styles from './founder.module.css';

export const metadata: Metadata = {
  title: 'A little story behind LOCKD.IN | Maaz Rafi',
  description: 'A note from Maaz Rafi on why LOCKD.IN was built.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default function FounderPage() {
  return (
    <div className={styles.root}>
      <div className={`${styles.glow} ${styles.g1}`} aria-hidden="true" />
      <div className={`${styles.glow} ${styles.g2}`} aria-hidden="true" />

      <header className={styles.header}>
        <div className={styles.wrap}>
          <div className={styles.eyebrow}>✦ A little story behind LOCKD.IN</div>
          <h1 className={styles.h1}>
            Studying shouldn&apos;t feel like a <span className={styles.hl}>scavenger hunt</span>.
          </h1>
          <p className={styles.sub}>But for one semester, that&apos;s exactly what it was.</p>
        </div>
      </header>

      <div className={`${styles.wrap} ${styles.chaosWrap}`}>
        <div className={styles.chaos}>
          <div className={styles.bit} style={{ transform: 'rotate(-2.5deg)' }}>
            📧 <b>Outlook</b> · that one update
          </div>
          <div className={styles.bit} style={{ transform: 'rotate(1.5deg)' }}>
            💬 <b>WhatsApp</b> · 247 unread
          </div>
          <div className={styles.bit} style={{ transform: 'rotate(-1deg)' }}>
            📁 <b>Drive</b> · Untitled(3).pdf
          </div>
          <div className={styles.bit} style={{ transform: 'rotate(2deg)' }}>
            📸 <b>DMs</b> · &ldquo;bro send slides&rdquo;
          </div>
          <div className={styles.bit} style={{ transform: 'rotate(-2deg)' }}>
            🤖 <b>AI</b> · &ldquo;ok last prompt&rdquo;
          </div>
        </div>
        <div className={styles.arrowdown} aria-hidden="true">
          ↓
        </div>
        <div className={styles.one}>
          <div className={styles.mark}>LOCKD.IN</div>
          <p>Everything. One place. Already knows your syllabus.</p>
        </div>
      </div>

      <main className={`${styles.wrap} ${styles.story}`}>
        <p>LOCKD.IN started with a problem every one of us knows far too well.</p>

        <p className={styles.soft}>
          Notes living in one place. Updates buried in Outlook. Deadlines in a group chat that never sleeps. Slides
          sitting in somebody&apos;s DMs. And every single time I wanted AI to actually help me study, I had to go
          gather all of it again, paste it in, and write one more prompt.
        </p>

        <div className={styles.pull}>
          Somewhere between the fifteenth copy-paste and the &ldquo;okay, last prompt, I promise&rdquo;, it hit me.
        </div>

        <p>
          The studying was never the hard part. <strong>The juggling was.</strong>
        </p>

        <p className={styles.soft}>
          So I built the thing I kept wishing existed. One place where your notes, your revision, your practice and an
          AI that actually knows your syllabus all live together. Not another app to manage, just a study zone that
          already knows what you&apos;re walking into.
        </p>

        <p>
          It&apos;s made out of a student&apos;s frustration, built in the gaps between my own exams, with one hope:
          that your semester feels a little simpler than mine did.
        </p>

        <div className={styles.sig}>
          <div className={styles.portraitWrap}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/founder/maaz-rafi.jpg"
              alt="Maaz Rafi, founder of LOCKD.IN"
              width={200}
              height={200}
              className={styles.portrait}
            />
          </div>
          <div className={styles.sigBody}>
            <div className={styles.nm}>Maaz Rafi</div>
            <div className={styles.ro}>FOUNDER · LOCKD.IN</div>
            <div className={styles.bl}>
              Still a student. Still taking the same exams. Which is exactly why this thing is built the way it is.
              If it doesn&apos;t help me at 2 a.m. the night before, it doesn&apos;t ship.
            </div>
          </div>
        </div>
      </main>

      <div className={`${styles.outro} ${styles.wrap}`}>
        <div className={styles.tag}>
          Your semester. Your study zone. <span>Lock in.</span>
        </div>
        <Link className={styles.cta} href="/">
          Take me to LOCKD.IN →
        </Link>
        <div className={styles.fine}>Built for TAPMI Bengaluru · tapmi-lockd.in</div>
      </div>
    </div>
  );
}
