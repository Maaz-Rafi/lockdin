'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Brain, Check, ChevronDown, Copy, Loader2, Swords, Ticket, Users } from 'lucide-react';
import { StudentAvatar } from '@/components/ui/StudentAvatar';
import { useStudent } from '@/components/auth/StudentProvider';
import { posterLines } from '@/lib/arena-poster.mjs';
import type { BattleAvatar } from '@/lib/battle-types';
import { cn } from '@/lib/utils';
import { poster } from './poster';
import styles from './arena.module.css';

export { styles as arena };

export type Level = 'easy' | 'medium' | 'hard';
type Tab = 'solo' | 'duel' | 'group';
export type Fighter = { name: string; seed?: string | null; avatar?: BattleAvatar | null };

/** First name only, so it fits on the poster. */
export const shortName = (name?: string | null) => {
  const full = (name ?? '').trim();
  return /^player \d$/i.test(full) ? full : full.split(/\s+/)[0] || 'You';
};

export function useMe(): Fighter {
  const { profile } = useStudent();
  return {
    name: shortName(profile.nickname || profile.full_name),
    seed: profile.id,
    avatar: { avatarKey: profile.avatar_key, avatarUrl: profile.avatar_url, avatarStatus: profile.avatar_status as BattleAvatar['avatarStatus'] },
  };
}

/** Every new round or screen starts at the top, so the question and the clock are never scrolled away. */
export function useTopOn(moment: string) {
  const last = useRef(moment);
  useEffect(() => {
    if (last.current === moment) return;
    last.current = moment;
    window.scrollTo(0, 0);
  }, [moment]);
}

export function Arena({ children }: { children: ReactNode }) {
  return <div className={`${styles.arena} ${poster.variable}`}>{children}</div>;
}

export function Below({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return <div className={cn(styles.below, narrow && styles.narrow)}>{children}</div>;
}

const TABS = [
  { id: 'solo', href: '/quiz', label: 'Solo quiz', icon: Brain },
  { id: 'duel', href: '/arena', label: '1v1 battle', icon: Swords },
  { id: 'group', href: '/arena/group', label: 'Group room', icon: Users },
] as const;

export function ArenaTabs({ active }: { active: Tab }) {
  return (
    <nav className={styles.tabs} aria-label="Arenas">
      {TABS.map(({ id, href, label, icon: Icon }) => (
        <Link key={id} href={href} aria-current={id === active ? 'page' : undefined}>
          <Icon size={17} aria-hidden="true" /> {label}
        </Link>
      ))}
    </nav>
  );
}

/** The split orange and blue poster on top. */
export function Stage({ active, compact = false, children }: { active?: Tab; compact?: boolean; children: ReactNode }) {
  return (
    <section className={cn(styles.stage, compact && styles.compact)}>
      <div className={styles.split} aria-hidden="true" />
      <div className={styles.ring}>
        {active && <ArenaTabs active={active} />}
        {children}
      </div>
    </section>
  );
}

/** Poster lettering that always fits its side, however long the name is. */
export function Poster({ text, className, as: Tag = 'span' }: { text: string; className?: string; as?: 'span' | 'h1' | 'h2' | 'p' }) {
  const { lines, longest } = posterLines(text);
  return (
    <Tag className={cn(styles.poster, className)} style={{ '--letters': longest * 0.49, '--lines': lines.length } as CSSProperties}>
      {lines.map((line, index) => <span key={index}>{line}{index < lines.length - 1 ? ' ' : ''}</span>)}
    </Tag>
  );
}

export function Pic({ who, className, tilt }: { who: Fighter | null; className?: string; tilt?: 'left' | 'right' }) {
  const look = cn(styles.pic, tilt === 'left' && styles.tiltLeft, tilt === 'right' && styles.tiltRight, className);
  if (!who) return <span className={cn(look, styles.nobody)} role="img" aria-label="Nobody yet">?</span>;
  return (
    <span className={look}>
      <StudentAvatar
        name={who.name}
        seed={who.seed || who.name}
        avatarKey={who.avatar?.avatarKey}
        avatarUrl={who.avatar?.avatarUrl}
        avatarStatus={who.avatar?.avatarStatus}
        square
      />
    </span>
  );
}

/** The shouted headline of a lobby, with two faces around it. */
export function Shout({ me, lines }: { me: Fighter; lines: [string, string] }) {
  return (
    <div className={styles.shout}>
      <Pic who={me} tilt="left" />
      <div className={styles.shoutBox}>
        <p className={styles.shoutText} style={{ '--letters': Math.max(...lines.map((line) => line.length)) * 0.52 } as CSSProperties}>
          {lines.map((line) => <span key={line}>{line} </span>)}
        </p>
      </div>
      <Pic who={null} tilt="right" />
    </div>
  );
}

/** You on the left, whoever or whatever you fight on the right. */
export function Versus({ me, note, title, rival, middle = 'VS' }: {
  me: Fighter; note?: string; title: string; rival?: Fighter | null; middle?: ReactNode;
}) {
  return (
    <div className={styles.versus}>
      <div className={styles.corner}>
        <Pic who={me} tilt="left" />
        <Poster text={me.name} className={styles.myName} />
      </div>
      <strong className={cn(styles.vs, styles.slam)}>{middle}</strong>
      <div className={cn(styles.corner, styles.rival)} key={title}>
        {rival !== undefined ? (
          <><Pic who={rival} tilt="right" /><Poster text={title} className={styles.myName} /></>
        ) : (
          <>{note && <p className={styles.stageNote}>{note}</p>}<Poster text={title} className={styles.bigName} /></>
        )}
      </div>
    </div>
  );
}

export function Panel({ title, extra, children, className }: { title?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn(styles.panel, className)}>
      {(title || extra) && <div className={styles.panelTop}>{title && <h2>{title}</h2>}{extra}</div>}
      {children}
    </section>
  );
}

type Chapter = { id: string; name: string; unit_number: number | string; display_label?: string | null };

export function OpponentPicker({ title = 'Pick your opponent', subjects, subject, onSubject, chapters, chapter, onChapter, everyChapter = '', disabled }: {
  title?: string; subjects: { id: string; name: string }[]; subject: string; onSubject: (id: string) => void;
  chapters: Chapter[]; chapter: string; onChapter: (id: string) => void; everyChapter?: string; disabled?: boolean;
}) {
  const heading = useId();
  return (
    <section className={cn(styles.panel, styles.opponents)}>
      <h2 id={heading}>{title}</h2>
      <div className={styles.chips} role="group" aria-labelledby={heading}>
        {subjects.map((item) => (
          <button key={item.id} type="button" className={styles.chip} aria-pressed={item.id === subject} disabled={disabled} onClick={() => onSubject(item.id)}>
            {item.name}
          </button>
        ))}
      </div>
      <span className={styles.select}>
        <select aria-label="Chapter" value={chapter} disabled={disabled || !chapters.length} onChange={(event) => onChapter(event.target.value)}>
          <option value={everyChapter}>All chapters</option>
          {chapters.map((item) => (
            <option key={item.id} value={item.id}>Chapter {item.display_label?.trim() || item.unit_number} · {item.name}</option>
          ))}
        </select>
        <ChevronDown size={18} aria-hidden="true" />
      </span>
    </section>
  );
}

const LEVELS = [
  { id: 'easy', name: 'Easy', note: 'warm-up', face: 'happy' },
  { id: 'medium', name: 'Medium', note: 'locked in', face: 'focused' },
  { id: 'hard', name: 'Hard', note: 'no mercy', face: 'hyped' },
] as const;

export const Face = ({ mood, className }: { mood: string; className?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/lockie/lockie-${mood}.webp`} alt="" className={className} decoding="async" />
);

export function LevelPicker({ value, onChange, disabled, pays }: {
  value: Level; onChange: (value: Level) => void; disabled?: boolean; /** XP for each right answer. */ pays?: Record<Level, number>;
}) {
  const heading = useId();
  return (
    <section className={styles.panel}>
      <h2 id={heading}>How hard do you want it?</h2>
      <div className={styles.levels} role="group" aria-labelledby={heading}>
        {LEVELS.map((level) => (
          <button key={level.id} type="button" aria-pressed={value === level.id} disabled={disabled} onClick={() => onChange(level.id)}>
            <b>{level.name}</b> <i>{level.note}</i>
            {pays && <small>{pays[level.id]} XP<span> each</span></small>}
            <Face mood={level.face} />
          </button>
        ))}
      </div>
    </section>
  );
}

const ROUND_NOTES: Record<number, string> = { 5: 'quick one', 10: 'proper fight', 15: 'main event' };

export function RoundPicker({ value, options = [5, 10, 15], onChange, disabled }: {
  value: number; options?: number[]; onChange: (value: number) => void; disabled?: boolean;
}) {
  const heading = useId();
  return (
    <section className={styles.panel}>
      <h2 id={heading}>How many rounds?</h2>
      <div className={styles.rounds} role="group" aria-labelledby={heading}>
        {options.map((count) => (
          <button key={count} type="button" aria-pressed={value === count} disabled={disabled} onClick={() => onChange(count)}>
            <b>{count}</b> <i>{ROUND_NOTES[count] ?? 'every chapter'}</i>
          </button>
        ))}
      </div>
    </section>
  );
}

export function ChipPicker<T extends string>({ title, value, options, onChange }: {
  title: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  const heading = useId();
  return (
    <div className={styles.chipRow}>
      <h2 id={heading}>{title}</h2>
      <div className={styles.chips} role="group" aria-labelledby={heading}>
        {options.map((item) => (
          <button key={item.value} type="button" className={styles.chip} aria-pressed={value === item.value} onClick={() => onChange(item.value)}>{item.label}</button>
        ))}
      </div>
    </div>
  );
}

/** Six boxes that are really one text field, so paste, backspace and phone keyboards just work. */
export function CodeTicket({ title = 'Got a code from a friend?', note, busy, onCode, shortest = 5, children }: {
  title?: string; note?: string; busy?: boolean; onCode: (code: string) => void; shortest?: number; children?: ReactNode;
}) {
  const [code, setCode] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy && code.length >= shortest) onCode(code);
  };
  return (
    <section className={styles.ticket}>
      <h2><Ticket size={20} aria-hidden="true" /> {title}</h2>
      {children ?? <form onSubmit={submit}>
        <span className={styles.code}>
          <input
            aria-label="Room code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={6} value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          />
          {Array.from({ length: 6 }, (_, index) => (
            <span key={index} aria-hidden="true" data-on={Boolean(code[index])} data-next={index === Math.min(code.length, 5)}>{code[index] ?? ''}</span>
          ))}
        </span>
        <button type="submit" className={styles.enter} disabled={busy || code.length < shortest}>
          {busy ? <Loader2 className="animate-spin" size={22} aria-label="Joining" /> : 'Enter'}
        </button>
      </form>}
      {note && <p>{note}</p>}
    </section>
  );
}

/** Asks once, right where the button was, instead of a browser popup that would freeze a live match. */
export function SureButton({ label, question, yes, disabled, onYes }: {
  label: string; question: string; yes: string; disabled?: boolean; onYes: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className={styles.quiet} disabled={disabled} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <div role="alertdialog" aria-label={question} className={styles.sure}>
      <b>{question}</b>
      <button type="button" className={styles.danger} disabled={disabled} onClick={() => { setAsking(false); onYes(); }}>{yes}</button>
      <button type="button" className={styles.quiet} autoFocus onClick={() => setAsking(false)}>Stay</button>
    </div>
  );
}

export function CopyCode({ code }: { code: string }) {
  const [note, setNote] = useState('');
  return (
    <div className={styles.bigCode}>
      <strong aria-label={`Room code ${code.split('').join(' ')}`}>{code.split('').map((letter, index) => <span key={index} aria-hidden="true">{letter}</span>)}</strong>
      <button type="button" className={styles.quiet} onClick={() => void navigator.clipboard.writeText(code)
        .then(() => setNote('Copied')).catch(() => setNote('Select the code to copy it'))}>
        {note === 'Copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} <span aria-live="polite">{note || 'Copy code'}</span>
      </button>
    </div>
  );
}

type Side = { who?: Fighter; badge?: string; name: string; points: ReactNode; share: number; info?: ReactNode };

/** The bar on top of a running match: two sides, two scores and the clock or round in the middle. */
export function Scoreboard({ left, right, middle, hot = false, label }: { left: Side; right: Side; middle: ReactNode; hot?: boolean; label: string }) {
  const side = (data: Side, mirrored: boolean) => (
    <div className={cn(styles.side, mirrored && styles.mirrored)}>
      {data.who ? <Pic who={data.who} /> : <span className={cn(styles.pic, styles.nobody)} aria-hidden="true">{data.badge}</span>}
      <div>
        <p className={styles.score}><span>{data.name}</span><b>{data.points}</b></p>
        <span className={styles.bar} aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, data.share * 100))}%` }} /></span>
        {data.info && <small>{data.info}</small>}
      </div>
    </div>
  );
  return (
    <div className={styles.board} role="group" aria-label={label}>
      {side(left, false)}
      <strong className={styles.clock} data-hot={hot}>{middle}</strong>
      {side(right, true)}
    </div>
  );
}

export function RoundDots({ total, current, results }: { total: number; current: number; results?: (boolean | null | undefined)[] }) {
  return (
    <span className={styles.dots} aria-hidden="true">
      {Array.from({ length: total }, (_, index) => {
        const result = results?.[index];
        return <i key={index} data-look={result === true ? 'right' : result === false ? 'wrong' : index === current ? 'now' : index < current ? 'done' : 'next'} />;
      })}
    </span>
  );
}

export function LockieSays({ mood, children, live = true }: { mood: string; children: ReactNode; live?: boolean }) {
  return (
    <div className={styles.says}>
      <Face mood={mood} />
      <div role={live ? 'status' : undefined}>{children}</div>
    </div>
  );
}

/** The last screen: one giant letter, who got cooked, and the numbers. */
export function Verdict({ letter, title, me, rival, happy, stats, children }: {
  letter: string; title: string; me: Fighter; rival?: Fighter | null; happy: boolean; stats: ReactNode; children: ReactNode;
}) {
  return (
    <section className={cn(styles.stage, styles.verdict)} data-happy={happy}>
      <div className={styles.split} aria-hidden="true" />
      <div className={styles.verdictBody}>
        <div className={styles.verdictMain}>
          <div className={styles.letterRow}>
            <strong className={cn(styles.letter, styles.slam)} data-long={letter.length > 1} aria-hidden="true">{letter}</strong>
            <Pic who={me} tilt="left" className={happy ? styles.crowned : undefined} />
          </div>
          <Poster text={title} as="h1" className={styles.verdictTitle} />
          <dl className={styles.stats}>{stats}</dl>
          <div className={styles.actions}>{children}</div>
        </div>
        <div className={styles.verdictSide}>
          {rival && <div className={happy ? styles.beaten : undefined}><Pic who={rival} tilt="right" /><b>{shortName(rival.name)}</b></div>}
          <Face mood={happy ? 'hyped' : 'concerned'} className={styles.verdictFace} />
        </div>
      </div>
    </section>
  );
}

export const Stat = ({ value, label, testId }: { value: ReactNode; label: string; testId?: string }) => (
  <div><dt>{label}</dt><dd data-testid={testId}>{value}</dd></div>
);

export const Trouble = ({ text }: { text?: string | null }) => (text ? <p role="alert" className={styles.trouble}>{text}</p> : null);
