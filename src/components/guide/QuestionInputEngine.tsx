'use client';

import React, { useMemo, useState } from 'react';
import { GuideMarkdown } from './GuideMarkdown';

export interface StructuredQuestionSpec {
  questionId: string;
  questionType?: string;
  answerType?: string;
  options?: string[];
  answerSchema?: {
    rows?: number;
    cols?: number;
    columnHeaders?: string[];
    rowHeaders?: string[];
    variables?: string[];
    unitLabel?: string;
    matchingLeft?: string[];
    matchingRight?: string[];
    stepLabels?: string[];
  };
}

interface QuestionInputEngineProps {
  question: StructuredQuestionSpec;
  disabled?: boolean;
  onSubmit: (answer: unknown) => void;
}

const MATH_SYMBOLS = ['+', '-', '*', '/', '^', '(', ')', 'sqrt(', 'x', 'x^2', ' = '];

function toKatexPreview(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  const formatted = clean
    .replace(/sqrt\(([^)]+)\)/gi, '\\sqrt{$1}')
    .replace(/\*/g, ' \\cdot ');
  return `$$${formatted}$$`;
}

export function QuestionInputEngine({
  question,
  disabled = false,
  onSubmit,
}: QuestionInputEngineProps) {
  const mode = String(question.answerType || question.questionType || 'mcq').toLowerCase();
  const schema = question.answerSchema ?? {};

  // Shared draft states keyed by question mount
  const [textDraft, setTextDraft] = useState('');
  const [multiPicked, setMultiPicked] = useState<number[]>([]);
  const [showPlainFallback, setShowPlainFallback] = useState(false);

  const rows = Math.max(1, Math.min(6, Number(schema.rows) || 2));
  const cols = Math.max(1, Math.min(6, Number(schema.cols) || 2));
  const [matrixCells, setMatrixCells] = useState<string[][]>(() =>
    Array.from({ length: rows }, () => Array.from({ length: cols }, () => '')),
  );

  const vecCols = Math.max(2, Math.min(6, Number(schema.cols) || 3));
  const [vectorCells, setVectorCells] = useState<string[]>(() =>
    Array.from({ length: vecCols }, () => ''),
  );

  const stepLabels = useMemo(
    () =>
      Array.isArray(schema.stepLabels) && schema.stepLabels.length > 0
        ? schema.stepLabels
        : ['Step 1: Formula / setup', 'Step 2: Intermediate calculation'],
    [schema.stepLabels],
  );
  const [stepsDraft, setStepsDraft] = useState<string[]>(() => stepLabels.map(() => ''));
  const [stepFinalDraft, setStepFinalDraft] = useState('');

  const matchLeft = useMemo(() => schema.matchingLeft ?? [], [schema.matchingLeft]);
  const matchRight = useMemo(() => schema.matchingRight ?? [], [schema.matchingRight]);
  const [matchOrder, setMatchOrder] = useState<string[]>(() => matchLeft.map(() => matchRight[0] ?? ''));

  const [validationMsg, setValidationMsg] = useState('');

  if (mode === 'mcq' && Array.isArray(question.options)) {
    return (
      <div className="mt-3 grid gap-2" role="radiogroup" aria-label="Multiple choice options">
        {question.options.map((opt, idx) => (
          <button
            key={idx}
            type="button"
            disabled={disabled}
            onClick={() => onSubmit(idx)}
            className="flex min-h-11 items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:cursor-not-allowed disabled:opacity-55"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--line-strong)] bg-[var(--surface-2)] text-xs font-bold text-[var(--text)]">
              {String.fromCharCode(65 + idx)}
            </span>
            <span className="flex-1">
              <GuideMarkdown content={opt} />
            </span>
          </button>
        ))}
      </div>
    );
  }

  if (mode === 'multi_select' && Array.isArray(question.options)) {
    return (
      <div className="mt-3 space-y-2.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--blue-on-surface)]">
          Select all correct statements
        </p>
        <div className="grid gap-2">
          {question.options.map((opt, idx) => {
            const checked = multiPicked.includes(idx);
            return (
              <label
                key={idx}
                className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                  checked ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--line)] bg-[var(--surface)]'
                } text-[var(--text)]`}
              >
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={checked}
                  onChange={(e) =>
                    setMultiPicked((prev) =>
                      e.target.checked ? [...prev, idx] : prev.filter((v) => v !== idx),
                    )
                  }
                  className="h-4 w-4 accent-[#FF9F1C]"
                />
                <span className="flex-1">
                  <GuideMarkdown content={opt} />
                </span>
              </label>
            );
          })}
        </div>
        <button
          type="button"
          disabled={disabled || multiPicked.length === 0}
          onClick={() => onSubmit(multiPicked)}
          className="min-h-11 rounded-xl bg-[#FF9F1C] px-4 py-2 text-xs font-bold text-[#202B36] hover:bg-[#E88A00] disabled:opacity-50"
        >
          Submit selected ({multiPicked.length})
        </button>
      </div>
    );
  }

  if ((mode === 'matrix_grid' || mode === 'matrix' || mode === 'math_table' || mode === 'table') && !showPlainFallback) {
    const isTable = mode === 'math_table' || mode === 'table';
    return (
      <div className="mt-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--blue-on-surface)]">
            {isTable ? `Fill Table (${rows} × ${cols})` : `Enter ${rows} × ${cols} Matrix Values`}
          </span>
          <button
            type="button"
            onClick={() => setShowPlainFallback(true)}
            className="text-[11px] font-medium text-[var(--text-2)] underline"
          >
            Switch to plain text fallback
          </button>
        </div>

        <div className="overflow-x-auto">
          <div
            className={`inline-block rounded-xl bg-[var(--surface)] p-3 ${
              isTable
                ? 'border border-[var(--line-strong)]'
                : 'border-x-4 border-y border-[var(--text)]'
            }`}
          >
            {isTable && Array.isArray(schema.columnHeaders) && (
              <div
                className="mb-1.5 grid gap-2 text-center text-[11px] font-bold text-[var(--blue-on-surface)]"
                style={{ gridTemplateColumns: `repeat(${cols}, minmax(64px, 1fr))` }}
              >
                {schema.columnHeaders.slice(0, cols).map((h, ci) => (
                  <span key={ci}>{h}</span>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {matrixCells.map((rowArr, rIdx) => (
                <div
                  key={rIdx}
                  className="grid gap-2"
                  style={{ gridTemplateColumns: `repeat(${cols}, minmax(64px, 84px))` }}
                >
                  {rowArr.map((cell, cIdx) => (
                    <input
                      key={`${rIdx}-${cIdx}`}
                      type="text"
                      inputMode="decimal"
                      disabled={disabled}
                      aria-label={`Row ${rIdx + 1} Column ${cIdx + 1}`}
                      value={cell}
                      onChange={(e) => {
                        const val = e.target.value;
                        setValidationMsg('');
                        setMatrixCells((prev) =>
                          prev.map((row, ri) =>
                            ri === rIdx ? row.map((cv, ci) => (ci === cIdx ? val : cv)) : row,
                          ),
                        );
                      }}
                      placeholder="0"
                      className="min-h-11 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--surface-2)] px-2 text-center font-mono text-sm text-[var(--text)] focus:border-[var(--blue-on-surface)] focus:outline-none"
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        {validationMsg && <p className="text-xs font-medium text-[var(--danger-text)]">{validationMsg}</p>}

        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            const incomplete = matrixCells.some((r) => r.some((c) => !c.trim()));
            if (incomplete) {
              setValidationMsg('Fill all matrix/table cells before submitting.');
              return;
            }
            onSubmit(matrixCells);
          }}
          className="min-h-11 rounded-xl bg-[#FF9F1C] px-4 py-2 text-xs font-bold text-[#202B36] hover:bg-[#E88A00] disabled:opacity-50"
        >
          Submit {isTable ? 'table' : 'matrix'}
        </button>
      </div>
    );
  }

  if ((mode === 'vector_tuple' || mode === 'vector') && !showPlainFallback) {
    return (
      <div className="mt-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--blue-on-surface)]">Enter Ordered Vector / Tuple</span>
          <button
            type="button"
            onClick={() => setShowPlainFallback(true)}
            className="text-[11px] font-medium text-[var(--text-2)] underline"
          >
            Plain text fallback
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-lg font-bold text-[var(--text)]">(</span>
          {vectorCells.map((val, idx) => (
            <React.Fragment key={idx}>
              <input
                type="text"
                inputMode="decimal"
                disabled={disabled}
                aria-label={`Component ${idx + 1}`}
                value={val}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setValidationMsg('');
                  setVectorCells((prev) => prev.map((v, i) => (i === idx ? nextVal : v)));
                }}
                placeholder={`c${idx + 1}`}
                className="min-h-11 w-20 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-center font-mono text-sm text-[var(--text)]"
              />
              {idx < vectorCells.length - 1 && <span className="font-mono text-base font-bold">,</span>}
            </React.Fragment>
          ))}
          <span className="font-mono text-lg font-bold text-[var(--text)]">)</span>
        </div>
        {validationMsg && <p className="text-xs font-medium text-[var(--danger-text)]">{validationMsg}</p>}
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (vectorCells.some((v) => !v.trim())) {
              setValidationMsg('Complete every component inside the vector.');
              return;
            }
            onSubmit(vectorCells);
          }}
          className="min-h-11 rounded-xl bg-[#FF9F1C] px-4 py-2 text-xs font-bold text-[#202B36] hover:bg-[#E88A00] disabled:opacity-50"
        >
          Submit vector
        </button>
      </div>
    );
  }

  if (mode === 'step_math' || mode === 'step_by_step') {
    return (
      <div className="mt-3 space-y-2.5">
        <p className="text-xs font-semibold text-[var(--blue-on-surface)]">Show working steps &amp; final numeric value</p>
        {stepLabels.map((lbl, idx) => (
          <label key={idx} className="block space-y-1">
            <span className="text-[11px] font-medium text-[var(--text-2)]">{lbl}</span>
            <input
              type="text"
              disabled={disabled}
              value={stepsDraft[idx] ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                setStepsDraft((prev) => prev.map((s, i) => (i === idx ? v : s)));
              }}
              placeholder="Write intermediate equation or value (optional)"
              className="min-h-11 w-full rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-2 text-xs sm:text-sm text-[var(--text)]"
            />
          </label>
        ))}

        <label className="block space-y-1">
          <span className="text-xs font-bold text-[var(--text)]">
            Final Answer {schema.unitLabel ? `(${schema.unitLabel})` : ''}
          </span>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              disabled={disabled}
              value={stepFinalDraft}
              onChange={(e) => {
                setValidationMsg('');
                setStepFinalDraft(e.target.value);
              }}
              placeholder="e.g. 24.5 or 3/4"
              className="min-h-11 flex-1 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-2 font-mono text-sm text-[var(--text)]"
            />
            <button
              type="button"
              disabled={disabled || !stepFinalDraft.trim()}
              onClick={() => onSubmit({ steps: stepsDraft, finalAnswer: stepFinalDraft })}
              className="min-h-11 rounded-xl bg-[#FF9F1C] px-4 py-2 text-xs font-bold text-[#202B36] hover:bg-[#E88A00] disabled:opacity-50"
            >
              Submit working
            </button>
          </div>
        </label>
      </div>
    );
  }

  if (mode === 'matching_ordering' && matchLeft.length > 0 && matchRight.length > 0) {
    return (
      <div className="mt-3 space-y-2.5">
        <p className="text-xs font-semibold text-[var(--blue-on-surface)]">Match each item cleanly</p>
        <div className="space-y-2">
          {matchLeft.map((leftItem, idx) => (
            <div key={idx} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 text-xs">
              <span className="font-semibold text-[var(--text)]">{leftItem}</span>
              <select
                disabled={disabled}
                aria-label={`Match for ${leftItem}`}
                value={matchOrder[idx] ?? matchRight[0]}
                onChange={(e) => {
                  const val = e.target.value;
                  setMatchOrder((prev) => prev.map((m, i) => (i === idx ? val : m)));
                }}
                className="min-h-10 rounded-lg border border-[var(--line-strong)] bg-[var(--surface-2)] px-2.5 text-xs text-[var(--text)]"
              >
                {matchRight.map((rOpt, rIdx) => (
                  <option key={rIdx} value={rOpt}>
                    {rOpt}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onSubmit(matchOrder)}
          className="min-h-11 rounded-xl bg-[#FF9F1C] px-4 py-2 text-xs font-bold text-[#202B36] hover:bg-[#E88A00] disabled:opacity-50"
        >
          Submit matches
        </button>
      </div>
    );
  }

  if (
    (mode === 'numeric' ||
      mode === 'symbolic_expression' ||
      mode === 'quadratic_equation' ||
      mode === 'equation') &&
    !showPlainFallback
  ) {
    const isEquationMode = mode !== 'numeric';
    return (
      <div className="mt-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--blue-on-surface)]">
            {isEquationMode
              ? 'Mathematical Expression / Equation Editor'
              : `Numeric Answer ${schema.unitLabel ? `(${schema.unitLabel})` : ''}`}
          </span>
          <button
            type="button"
            onClick={() => setShowPlainFallback(true)}
            className="text-[11px] font-medium text-[var(--text-2)] underline"
          >
            Plain input
          </button>
        </div>

        {/* Touch-friendly symbol keypad */}
        <div className="flex flex-wrap gap-1.5" role="toolbar" aria-label="Math symbols keypad">
          {MATH_SYMBOLS.map((sym) => (
            <button
              key={sym}
              type="button"
              disabled={disabled}
              onClick={() => setTextDraft((prev) => prev + sym)}
              className="min-h-9 min-w-9 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 font-mono text-xs font-semibold text-[var(--text)] hover:border-[var(--blue-on-surface)] disabled:opacity-50"
            >
              {sym.trim() || '='}
            </button>
          ))}
        </div>

        {textDraft.trim() && isEquationMode && (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]">
            <span className="mr-2 font-sans text-[11px] font-semibold uppercase text-[var(--text-2)]">
              Preview:
            </span>
            <GuideMarkdown content={toKatexPreview(textDraft)} />
          </div>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            disabled={disabled}
            value={textDraft}
            onChange={(e) => {
              setValidationMsg('');
              setTextDraft(e.target.value);
            }}
            placeholder={
              isEquationMode
                ? 'e.g. x^2 - 5x + 6 = 0 or (x - 2)(x - 3)'
                : 'e.g. 12.5, 3/4, or 15%'
            }
            className="min-h-11 flex-1 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2 font-mono text-sm text-[var(--text)] focus:border-[var(--blue-on-surface)] focus:outline-none"
          />
          <button
            type="button"
            disabled={disabled || !textDraft.trim()}
            onClick={() => onSubmit(textDraft)}
            className="min-h-11 rounded-xl bg-[#FF9F1C] px-4 py-2 text-xs font-bold text-[#202B36] hover:bg-[#E88A00] disabled:opacity-50"
          >
            Submit answer
          </button>
        </div>
      </div>
    );
  }

  // Accessible written answer + fallback
  return (
    <div className="mt-3 space-y-2">
      {showPlainFallback && (
        <button
          type="button"
          onClick={() => setShowPlainFallback(false)}
          className="text-[11px] font-medium text-[var(--blue-on-surface)] underline"
        >
          Back to structured math editor
        </button>
      )}
      <textarea
        rows={3}
        disabled={disabled}
        value={textDraft}
        onChange={(e) => setTextDraft(e.target.value)}
        placeholder="Write your clear exam response, steps, or answer..."
        className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-[var(--blue-on-surface)] focus:outline-none"
      />
      <button
        type="button"
        disabled={disabled || !textDraft.trim()}
        onClick={() => onSubmit(textDraft)}
        className="min-h-11 rounded-xl bg-[#FF9F1C] px-4 py-2 text-xs font-bold text-[#202B36] hover:bg-[#E88A00] disabled:opacity-50"
      >
        Submit answer
      </button>
    </div>
  );
}
