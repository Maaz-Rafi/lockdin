'use client';

import { useState, type ReactNode } from 'react';
import type { StudyPracticeItem, StudyQuizItem } from '@/lib/learning/study-activities';
import type { StudyCitation } from '@/types';

type Render = (text: string, citations?: StudyCitation[]) => ReactNode;
const button = 'rounded-lg border border-[var(--line-strong)] px-3 py-2 text-sm hover:border-[var(--accent)] disabled:opacity-60';

export function StudyQuiz({ questions, citations, render }: {
  questions: StudyQuizItem[];
  citations: StudyCitation[];
  render: Render;
}) {
  const [deck, setDeck] = useState(questions);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number>();
  const [answers, setAnswers] = useState<number[]>([]);
  const question = deck[index];
  const checked = answers[index] !== undefined;
  const finished = index === deck.length;
  const score = answers.filter((answer, i) => answer === deck[i].correctIndex).length;
  const missed = deck.filter((item, i) => answers[i] !== item.correctIndex);
  function start(items: StudyQuizItem[]) {
    setDeck(items);
    setIndex(0);
    setSelected(undefined);
    setAnswers([]);
  }

  return (
    <section aria-label="Study quiz" className="my-3 min-w-0 space-y-3 rounded-lg border border-[var(--line)] p-3">
      {finished ? <>
        <p className="text-base font-semibold" role="status">Score {score} of {deck.length}</p>
        <div className="flex flex-wrap gap-2">
          {missed.length > 0 && <button type="button" className={button} onClick={() => start(missed)}>Practice missed questions</button>}
          <button type="button" className={button} onClick={() => start(questions)}>Retake quiz</button>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer">Review answers</summary>
          {deck.map((item, i) => <div key={item.question} className="mt-3 border-t border-[var(--line)] pt-2">
            <p className="font-medium">{item.question}</p>
            <p>Your answer · {item.options[answers[i]]}</p>
            <p>Correct answer · {item.options[item.correctIndex]}</p>
            {render(item.general ? `**General explanation**\n\n${item.explanation}` : `${item.explanation} ${item.citation}`, citations)}
          </div>)}
        </details>
      </> : <>
        <p className="text-xs text-[var(--text-2)]">Question {index + 1} of {deck.length}{question.general ? ' · General knowledge' : ''}</p>
        <fieldset disabled={checked} className="min-w-0 space-y-2">
          <legend className="mb-2 break-words text-sm font-semibold">{question.question}</legend>
          {question.options.map((option, i) => (
            <label key={option} className="flex min-w-0 items-start gap-2 rounded-md border border-[var(--line)] p-2 text-sm">
              <input type="radio" className="mt-1 accent-[var(--accent)]" checked={selected === i} onChange={() => setSelected(i)} />
              <span className="min-w-0 break-words">{option}</span>
            </label>
          ))}
        </fieldset>
        {checked ? <>
          <p className="text-sm font-medium" role="status">{answers[index] === question.correctIndex ? 'Correct' : `Correct answer · ${question.options[question.correctIndex]}`}</p>
          {render(question.general ? `**General explanation**\n\n${question.explanation}` : `${question.explanation} ${question.citation}`, citations)}
          <button type="button" className={button} onClick={() => { setIndex(index + 1); setSelected(undefined); }}>
            {index + 1 === deck.length ? 'See results' : 'Next question'}
          </button>
        </> : <button type="button" className={button} disabled={selected === undefined} onClick={() => {
          if (selected !== undefined) setAnswers(previous => previous[index] === undefined ? [...previous, selected] : previous);
        }}>Check answer</button>}
      </>}
    </section>
  );
}

export function StudyExamPractice({ items, citations, render }: {
  items: StudyPracticeItem[];
  citations: StudyCitation[];
  render: Render;
}) {
  const topics = new Map<string, StudyPracticeItem[]>();
  for (const item of items) {
    const group = topics.get(item.topic) ?? [];
    group.push(item);
    topics.set(item.topic, group);
  }
  return (
    <section aria-label="Exam practice" className="my-3 min-w-0 space-y-4 rounded-lg border border-[var(--line)] p-3">
      <h3 className="text-base font-semibold">Exam practice</h3>
      {[...topics].map(([topic, questions]) => <div key={topic} className="min-w-0 space-y-2">
        <h4 className="break-words font-medium">{topic}</h4>
        {questions.map((item, i) => <div key={i} className="rounded-md border border-[var(--line)] p-2">
          <p className="break-words text-sm font-semibold">{item.question}</p>
          {render(`${item.reason} ${item.citation}`, citations)}
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer">Show suggested answer</summary>
            {render(`${item.answer} ${item.citation}`, citations)}
          </details>
        </div>)}
      </div>)}
    </section>
  );
}
