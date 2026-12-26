'use client';

import type { Question, Written } from '@/lib/tutor/types';
import { button, field } from './api';

const label = 'grid gap-1 text-sm text-[var(--text-2)]';
const text = `${field} text-[var(--text)]`;

export const newQuestion = (): Question => ({ q: 'New question?', options: ['Right answer', 'Wrong answer 1', 'Wrong answer 2', 'Wrong answer 3'], answer: 0, right: 'Yes. Exactly that.', wrong: { say: 'Not quite. Here is why.' } });
export const newWritten = (): Written => ({ q: 'Explain in your own words.', marks: 5, points: ['First point', 'Second point'], model: 'The answer that gets full marks.' });

/** One multiple-choice question: the guess before the lesson, a check inside it, or the quiz at the end. */
export function QuestionFields({ name, title, item, onChange, onRemove }: {
  name: string; title: string; item: Question; onChange: (patch: Partial<Question>) => void; onRemove?: () => void;
}) {
  return (
    <fieldset className="grid gap-2 border-t border-[var(--line)] pt-3">
      <label className={label}>{title}<textarea className={text} rows={2} value={item.q} onChange={(event) => onChange({ q: event.target.value })} /></label>
      {item.options.map((option, i) => (
        <div key={i} className="flex items-center gap-2">
          <input type="radio" name={name} checked={item.answer === i} onChange={() => onChange({ answer: i })} aria-label={`Option ${i + 1} is right`} />
          <input aria-label={`Option ${i + 1}`} className={field} value={option} onChange={(event) => onChange({ options: item.options.map((old, k) => (k === i ? event.target.value : old)) })} />
        </div>
      ))}
      {item.options.length < 4 && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-[var(--danger-text)]">
          This question has only {item.options.length} options.
          <button type="button" className={button} onClick={() => onChange({ options: [...item.options, 'New option'] })}>Add an option</button>
        </p>
      )}
      <label className={label}>When right, Lockie says<input className={text} value={item.right} onChange={(event) => onChange({ right: event.target.value })} /></label>
      <label className={label}>When wrong, Lockie explains<textarea className={text} rows={3} value={item.wrong.say} onChange={(event) => onChange({ wrong: { ...item.wrong, say: event.target.value } })} /></label>
      {onRemove && <button type="button" className={`${button} w-fit`} onClick={onRemove}>Remove question</button>}
    </fieldset>
  );
}

/** The question students answer in their own words. */
export function WrittenFields({ item, onChange, onRemove }: { item: Written; onChange: (patch: Partial<Written>) => void; onRemove: () => void }) {
  return (
    <fieldset className="grid gap-2 border-t border-[var(--line)] pt-3">
      <label className={label}>Question<textarea className={text} rows={2} value={item.q} onChange={(event) => onChange({ q: event.target.value })} /></label>
      <label className={label}>Marks<input type="number" min={2} max={10} className={`${text} max-w-24`} value={item.marks} onChange={(event) => onChange({ marks: Number(event.target.value) })} /></label>
      <label className={label}>What earns the marks, one per line<textarea className={text} rows={5} value={item.points.join('\n')} onChange={(event) => onChange({ points: event.target.value.split('\n') })} /></label>
      <label className={label}>Full-marks answer (students see it after they answer)<textarea className={text} rows={6} value={item.model} onChange={(event) => onChange({ model: event.target.value })} /></label>
      <button type="button" className={`${button} w-fit`} onClick={onRemove}>Remove question</button>
    </fieldset>
  );
}
