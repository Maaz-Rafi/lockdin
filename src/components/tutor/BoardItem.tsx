'use client';

import React, { useState } from 'react';
import { GuideMarkdown } from '@/components/guide/GuideMarkdown';
import type { Show } from '@/lib/tutor/types';
import { SKETCHES } from './sketches';
import styles from './tutor.module.css';

/** Handwritten text. Each word can be uncovered by the pen; **stars** get a highlighter stroke afterwards. */
export function Hand({ text, className }: { text: string; className?: string }) {
  const chunks = text.split(/(\*\*[^*]+\*\*)/).filter(Boolean);
  const words = (part: string, key: string, marked = false) => {
    const pieces = part.split(/\s+/).filter(Boolean);
    return pieces.map((word, i) => (
      <React.Fragment key={`${key}-${i}`}>
        {(i > 0 || /^\s/.test(part)) && ' '}
        <span className={styles.word}>
          <span data-ink="w" data-n={word.length + 1} className={styles.word}>{word}</span>
          {/* One stroke per word, so the marker also follows a key phrase onto its next line. */}
          {marked && <i data-ink="h" data-n="3" aria-hidden="true" className={styles.marker} data-more={i < pieces.length - 1 || undefined} />}
        </span>
        {i === pieces.length - 1 && /\s$/.test(part) && ' '}
      </React.Fragment>
    ));
  };
  return (
    <span className={className}>
      {chunks.map((chunk, i) =>
        chunk.startsWith('**') && chunk.endsWith('**') && chunk.length > 4 ? (
          <b key={i} className={styles.key}>{words(chunk.slice(2, -2), String(i), true)}</b>
        ) : (
          <React.Fragment key={i}>{words(chunk.replace(/\*\*/g, ''), String(i))}</React.Fragment>
        ),
      )}
    </span>
  );
}

function Drawing({ name, size = 92 }: { name: string; size?: number }) {
  const Icon = SKETCHES[name] ?? SKETCHES.idea;
  return <Icon data-ink="d" data-n="22" size={size} strokeWidth={1.35} className={styles.drawing} aria-hidden="true" />;
}

function Picture({ src, show }: { src: string | null; show: Extract<Show, { t: 'picture' | 'slide' }> }) {
  const [broken, setBroken] = useState(false);
  return (
    <figure className={`${styles.photo} ${show.t === 'slide' ? styles.slide : ''}`} data-ink="f" data-n="26">
      {src && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element -- private image behind a signed-in route
        <img src={src} alt={show.caption} draggable={false} onError={() => setBroken(true)} />
      ) : (
        <div className={styles.photoFallback}><Drawing name={show.icon} size={150} /></div>
      )}
      {show.caption && <figcaption>{show.caption}</figcaption>}
    </figure>
  );
}

const LINK = { arrow: '→', vs: 'vs', plus: '+', none: '' };
const cells = (count: number) => ({ '--cols': count }) as React.CSSProperties;

export function BoardItem({ show, picture }: { show: Show; picture: string | null }) {
  switch (show.t) {
    case 'title':
      return (
        <h2 className={styles.title}>
          <Hand text={show.text} />
          <i data-ink="x" data-n="8" aria-hidden="true" className={styles.titleLine} />
        </h2>
      );
    case 'note':
      return <p className={styles.note}><Hand text={show.text} /></p>;
    case 'exam':
      return (
        <div className={styles.exam}>
          <i data-ink="x" data-n="10" aria-hidden="true" className={styles.examBox} />
          <strong><Hand text="Write this in the exam" /></strong>
          <p><Hand text={show.text} /></p>
        </div>
      );
    case 'define':
      return (
        <div className={styles.define}>
          <strong><Hand text={show.term} /></strong>
          <i data-ink="x" data-n="4" aria-hidden="true" className={styles.termLine} />
          <p><Hand text={show.meaning} /></p>
        </div>
      );
    case 'formula':
      return (
        <div className={styles.formula}>
          {/[\\^_]/.test(show.text)
            ? <div data-ink="x" data-n="30" className={styles.math}><GuideMarkdown content={`$$${show.text.replace(/\$/g, '')}$$`} /></div>
            : <strong><Hand text={show.text} /></strong>}
          {show.meaning && <p><Hand text={show.meaning} /></p>}
        </div>
      );
    case 'list':
      return (
        <div>
          {show.title && <h3 className={styles.heading}><Hand text={show.title} /></h3>}
          <ul className={styles.list}>
            {show.items.map((item, i) => (
              <li key={i}><i data-ink="x" data-n="2" aria-hidden="true" className={styles.dash} /><Hand text={item} /></li>
            ))}
          </ul>
        </div>
      );
    case 'steps':
      return (
        <div>
          {show.title && <h3 className={styles.heading}><Hand text={show.title} /></h3>}
          <ol className={styles.steps}>
            {show.items.map((item, i) => (
              <li key={i}>
                <i data-ink="x" data-n="6" aria-hidden="true" className={styles.stepBox} />
                <em><Hand text={String(i + 1)} /></em>
                <Hand text={item} />
              </li>
            ))}
          </ol>
        </div>
      );
    case 'table':
      return (
        <div>
          {show.title && <h3 className={styles.heading}><Hand text={show.title} /></h3>}
          <div className={styles.table} style={cells(show.head.length)} role="table">
            <div role="row">{show.head.map((cell, i) => <strong key={i} role="columnheader"><Hand text={cell} /></strong>)}</div>
            {show.rows.map((row, r) => (
              <div key={r} role="row">
                <i data-ink="x" data-n="5" aria-hidden="true" className={styles.rule} />
                {row.map((cell, i) => <span key={i} role="cell"><Hand text={cell} /></span>)}
              </div>
            ))}
          </div>
        </div>
      );
    case 'sketch':
      return (
        <div>
          {show.title && <h3 className={styles.heading}><Hand text={show.title} /></h3>}
          <div className={styles.sketch}>
            {show.items.map((item, i) => (
              <React.Fragment key={i}>
                {i > 0 && LINK[show.link] && <span className={styles.link}><Hand text={LINK[show.link]} /></span>}
                <figure>
                  <Drawing name={item.icon} />
                  <figcaption><Hand text={item.label} /></figcaption>
                </figure>
              </React.Fragment>
            ))}
          </div>
        </div>
      );
    case 'chat': {
      const first = show.lines[0].who;
      return (
        <div>
          {show.title && <h3 className={styles.heading}><Hand text={show.title} /></h3>}
          <ul className={styles.chat}>
            {show.lines.map((line, i) => (
              <li key={i} data-mine={line.who !== first || undefined}>
                <small><Hand text={line.who} /></small>
                <p><i data-ink="x" data-n="6" aria-hidden="true" className={styles.bubble} /><Hand text={line.text} /></p>
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'myth':
      return (
        <div className={styles.myth}>
          <div><i data-ink="x" data-n="6" aria-hidden="true" className={styles.mythBox} /><strong><Hand text="CAP" /></strong><p><Hand text={show.myth} /></p></div>
          <div data-true=""><i data-ink="x" data-n="6" aria-hidden="true" className={styles.mythBox} /><strong><Hand text="NO CAP" /></strong><p><Hand text={show.fact} /></p></div>
        </div>
      );
    case 'trick':
      return (
        <div className={styles.trick}>
          <i data-ink="x" data-n="10" aria-hidden="true" className={styles.trickBox} />
          <span className={styles.trickHead}><Drawing name="brain" size={46} /><strong><Hand text="Trick to remember" /></strong></span>
          <p className={styles.trickLine}><Hand text={show.text} /></p>
          {show.items.length > 0 && <ul>{show.items.map((item, i) => <li key={i}><Hand text={item} /></li>)}</ul>}
          {show.meaning && <p><Hand text={show.meaning} /></p>}
        </div>
      );
    case 'tree':
      return (
        <div className={styles.tree}>
          <div className={styles.treeRoot}><i data-ink="x" data-n="5" aria-hidden="true" className={styles.stepBox} /><Hand text={show.root} /></div>
          <i data-ink="x" data-n="3" aria-hidden="true" className={styles.treeStem} />
          <div className={styles.treeBranches} style={cells(show.branches.length)}>
            {show.branches.map((branch, i) => (
              <div key={i}>
                <i data-ink="x" data-n="4" aria-hidden="true" className={styles.treeTop} />
                <strong><Hand text={branch.label} /></strong>
                {branch.items.length > 0 && <ul>{branch.items.map((item, k) => <li key={k}><Hand text={item} /></li>)}</ul>}
              </div>
            ))}
          </div>
        </div>
      );
    default:
      return <Picture src={picture} show={show} />;
  }
}
