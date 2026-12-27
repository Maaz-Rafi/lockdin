'use client';

import type { Show } from '@/lib/tutor/types';
import { SKETCH_NAMES } from '@/lib/tutor/icons.mjs';
import { button, field } from './api';

const KINDS: Array<[string, string]> = [
  ['none', 'Nothing on the board'], ['title', 'Big heading'], ['note', 'Sentence'], ['exam', 'Exam line (green box)'], ['trick', 'Memory trick'], ['tree', 'Tree (types and parts)'], ['chat', 'Chat between two friends'], ['myth', 'Cap or no cap (mistake and truth)'], ['define', 'Word and meaning'],
  ['list', 'Bullet points'], ['steps', 'Numbered steps'], ['formula', 'Formula'], ['table', 'Table'], ['sketch', 'Hand sketch'], ['picture', 'AI picture'],
];

/** Starts the new kind with the words that are already there, so nothing typed is thrown away. */
const blank = (kind: string, old?: Show): Show | undefined => {
  const words = !old ? '' : 'text' in old ? old.text : 'meaning' in old ? old.meaning : 'title' in old ? old.title : 'root' in old ? old.root : 'fact' in old ? old.fact : old.caption;
  const items = old && 'items' in old ? old.items.map((item) => (typeof item === 'string' ? item : item.label)) : [words || 'First point'];
  switch (kind) {
    case 'title': case 'note': case 'exam': return { t: kind, text: words || 'Write here' };
    case 'define': return { t: 'define', term: 'Word', meaning: words || 'Its meaning' };
    case 'list': case 'steps': return { t: kind, title: '', items };
    case 'trick': return { t: 'trick', text: words || 'The trick', items, meaning: '' };
    case 'tree': return { t: 'tree', root: words || 'Main idea', branches: [{ label: 'First type', items: [] }, { label: 'Second type', items: [] }] };
    case 'chat': return { t: 'chat', title: '', lines: [{ who: 'Riya', text: words || 'Wait, what is this?' }, { who: 'Kabir', text: 'Let me explain.' }] };
    case 'myth': return { t: 'myth', myth: 'What people get wrong', fact: words || 'What is really true' };
    case 'formula': return { t: 'formula', text: words || 'A = B + C', meaning: '' };
    case 'table': return { t: 'table', title: '', head: ['First', 'Second'], rows: [['', '']] };
    case 'sketch': return { t: 'sketch', title: '', items: items.slice(0, 4).map((label) => ({ icon: 'idea', label })), link: 'arrow' };
    case 'picture': return { t: 'picture', prompt: words || 'Describe the picture', caption: words, icon: 'idea' };
    default: return undefined;
  }
};

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="grid gap-1 text-sm text-[var(--text-2)]">{label}{children}</label>
);
const lines = (value: string) => value.split('\n');

export function ShowEditor({ show, onChange, onRedraw, redrawing }: {
  show?: Show;
  onChange: (show?: Show) => void;
  onRedraw?: () => void;
  redrawing?: boolean;
}) {
  const text = (label: string, value: string, set: (value: string) => Show, tall = false) => (
    <Row label={label}>
      {tall
        ? <textarea className={`${field} text-[var(--text)]`} rows={3} value={value} onChange={(event) => onChange(set(event.target.value))} />
        : <input className={`${field} text-[var(--text)]`} value={value} onChange={(event) => onChange(set(event.target.value))} />}
    </Row>
  );
  return (
    <div className="grid content-start gap-2">
      <Row label="On the board">
        <select className={`${field} text-[var(--text)]`} value={show?.t ?? 'none'} onChange={(event) => onChange(blank(event.target.value, show))}>
          {KINDS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          {show?.t === 'slide' && <option value="slide">Professor&apos;s slide</option>}
        </select>
      </Row>
      {show && (show.t === 'title' || show.t === 'note' || show.t === 'exam') && text('Text', show.text, (value) => ({ ...show, text: value }), show.t !== 'title')}
      {show?.t === 'define' && <>{text('Word', show.term, (term) => ({ ...show, term }))}{text('Meaning', show.meaning, (meaning) => ({ ...show, meaning }), true)}</>}
      {show?.t === 'formula' && <>{text('Formula', show.text, (value) => ({ ...show, text: value }))}{text('What it means', show.meaning, (meaning) => ({ ...show, meaning }))}</>}
      {show?.t === 'trick' && (
        <>
          {text('The trick, in one line', show.text, (value) => ({ ...show, text: value }))}
          {text('What each part stands for, one per line', show.items.join('\n'), (value) => ({ ...show, items: lines(value) }), true)}
          {text('Extra line (optional)', show.meaning, (meaning) => ({ ...show, meaning }))}
        </>
      )}
      {show?.t === 'myth' && <>{text('Cap: the common mistake', show.myth, (myth) => ({ ...show, myth }))}{text('No cap: what is true', show.fact, (fact) => ({ ...show, fact }), true)}</>}
      {show?.t === 'chat' && (
        <>
          {text('Heading (optional)', show.title, (title) => ({ ...show, title }))}
          {text('One message per line, like: Riya: message', show.lines.map((item) => (item.who ? `${item.who}: ${item.text}` : item.text)).join('\n'), (value) => ({
            ...show,
            lines: lines(value).map((row) => {
              const cut = row.indexOf(':');
              return cut < 0 ? { who: '', text: row } : { who: row.slice(0, cut), text: row.slice(cut + 1).replace(/^ /, '') };
            }),
          }), true)}
        </>
      )}
      {show?.t === 'tree' && (
        <>
          {text('Main idea', show.root, (root) => ({ ...show, root }))}
          {text('One branch per line, like: Type: point, point', show.branches.map((branch) => branch.label + (branch.items.length ? `: ${branch.items.join(', ')}` : '')).join('\n'), (value) => ({
            ...show,
            branches: lines(value).map((row) => {
              const cut = row.indexOf(':');
              return cut < 0 ? { label: row, items: [] } : { label: row.slice(0, cut), items: row.slice(cut + 1).split(',').map((item) => item.replace(/^ /, '')) };
            }),
          }), true)}
        </>
      )}
      {(show?.t === 'list' || show?.t === 'steps') && (
        <>{text('Heading (optional)', show.title, (title) => ({ ...show, title }))}{text('One point per line', show.items.join('\n'), (value) => ({ ...show, items: lines(value) }), true)}</>
      )}
      {show?.t === 'table' && (
        <>
          {text('Heading (optional)', show.title, (title) => ({ ...show, title }))}
          {text('Columns, with | between them', show.head.join(' | '), (value) => ({ ...show, head: value.split('|').map((cell) => cell.replace(/^ | $/g, '')) }))}
          {text('Rows, one per line, with | between cells', show.rows.map((row) => row.join(' | ')).join('\n'), (value) => ({ ...show, rows: lines(value).map((row) => row.split('|').map((cell) => cell.replace(/^ | $/g, ''))) }), true)}
        </>
      )}
      {show?.t === 'sketch' && (
        <>
          {show.items.map((item, i) => (
            <div key={i} className="flex gap-2">
              <select aria-label={`Drawing ${i + 1}`} className={`${field} max-w-36`} value={item.icon} onChange={(event) => onChange({ ...show, items: show.items.map((old, n) => (n === i ? { ...old, icon: event.target.value } : old)) })}>
                {SKETCH_NAMES.map((name: string) => <option key={name}>{name}</option>)}
              </select>
              <input aria-label={`Label ${i + 1}`} className={field} value={item.label} onChange={(event) => onChange({ ...show, items: show.items.map((old, n) => (n === i ? { ...old, label: event.target.value } : old)) })} />
              {show.items.length > 1 && <button type="button" className={button} onClick={() => onChange({ ...show, items: show.items.filter((_, n) => n !== i) })}>Remove</button>}
            </div>
          ))}
          {show.items.length < 4 && <button type="button" className={button} onClick={() => onChange({ ...show, items: [...show.items, { icon: 'idea', label: 'New' }] })}>Add a drawing</button>}
        </>
      )}
      {show?.t === 'picture' && (
        <>
          {text('What the picture shows', show.prompt, (prompt) => ({ ...show, prompt }), true)}
          {text('Caption', show.caption, (caption) => ({ ...show, caption }))}
          {onRedraw && <button type="button" className={button} onClick={onRedraw} disabled={redrawing}>{redrawing ? 'Drawing…' : show.id ? 'Save and draw again (about ₹0.60)' : 'Save and draw (about ₹0.60)'}</button>}
        </>
      )}
      {show?.t === 'slide' && text(`Caption for slide ${show.page}`, show.caption, (caption) => ({ ...show, caption }))}
    </div>
  );
}
