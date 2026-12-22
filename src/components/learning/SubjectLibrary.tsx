'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, Download, FileText, LockKeyhole } from 'lucide-react';
import { materialGroup, materialLabels } from '@/lib/learning/materials.mjs';
import type {
  Chapter,
  LearningResource,
  MaterialCategory,
} from '@/lib/learning/types';

const categories = Object.keys(materialLabels) as MaterialCategory[];
const groups = [...categories, 'legacy'] as const;
const control =
  'inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--surface-3)]';

export function MaterialGroups({
  items,
  paid,
  onPreview,
}: {
  items: LearningResource[];
  paid: boolean;
  onPreview: (id: string) => void;
}) {
  if (!items.length)
    return (
      <p className="py-2 text-xs text-[var(--text-2)]">No notes uploaded yet.</p>
    );
  return (
    <div className="space-y-3">
      {groups.map((group) => {
        const files = items.filter(
          (item) => materialGroup(item.category) === group,
        );
        if (!files.length) return null;
        return (
          <section key={group}>
            <h3 className="mb-1.5 text-xs font-semibold text-[var(--accent-text)]">
              {group === 'legacy'
                ? 'Existing materials'
                : materialLabels[group]}
            </h3>
            <ul className="divide-y divide-[var(--line)] rounded-xl bg-[var(--surface-2)] px-3">
              {files.map((file) => (
                <li
                  key={file.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5"
                >
                  <FileText
                    size={16}
                    strokeWidth={1.5}
                    className="shrink-0 text-[var(--accent)]"
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1 basis-32">
                    <p className="break-words text-sm font-medium text-[var(--text)]">{file.title}</p>
                    <p className="text-xs text-[var(--text-2)]">
                      {file.file_kind.toUpperCase()}
                      {file.source_attribution &&
                        ` · ${file.source_attribution}`}
                    </p>
                  </div>
                  {file.accessible ? (
                    <div className="flex flex-wrap gap-2">
                      {file.file_kind === 'link' && file.reference_url ? (
                        <a
                          className={control}
                          href={file.reference_url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open link
                        </a>
                      ) : (
                        <button
                          className={control}
                          onClick={() => onPreview(file.id)}
                          aria-label={`Preview ${file.title}`}
                        >
                          Preview
                        </button>
                      )}
                      {file.downloadable && (
                        <a
                          className={control}
                          href={`/api/student/resources/${encodeURIComponent(file.id)}/download`}
                          aria-label={`Download ${file.title}`}
                        >
                          <Download size={13} aria-hidden /> Download
                        </a>
                      )}
                    </div>
                  ) : !paid && file.requires_subscription ? (
                    <Link
                      href="/subscription-required"
                      className={`${control} text-[var(--accent)]`}
                    >
                      <LockKeyhole size={13} aria-hidden /> Locked
                    </Link>
                  ) : (
                    <span className="text-xs text-[var(--text-2)]">
                      Preview unavailable
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function SubjectLibrary({
  chapters,
  completed,
  saving,
  onCompletion,
  resources,
  paid,
  onPreview,
}: {
  chapters: Chapter[];
  completed: ReadonlySet<string>;
  saving: boolean;
  onCompletion: (id: string, completed: boolean) => void;
  resources: LearningResource[];
  paid: boolean;
  onPreview: (id: string) => void;
}) {
  const [filter, setFilter] = useState<MaterialCategory | 'all'>('all');
  const [expanded, setExpanded] = useState<string[]>([]);
  const reduceMotion = useReducedMotion();
  const filtered = resources.filter(
    (resource) =>
      filter === 'all' || materialGroup(resource.category) === filter,
  );
  const unassigned = filtered.filter((resource) => !resource.unit_id);

  return (
    <section className="min-w-0 space-y-3" aria-label="Subject library">
      <p className="text-xs text-[var(--text-2)]">{chapters.filter((c) => completed.has(c.id)).length}/{chapters.length} chapters completed</p>
      <div
        className="flex gap-2 overflow-x-auto pb-2"
        role="group"
        aria-label="Filter notes"
      >
        {(['all', ...categories] as const).map((option) => (
          <button
            key={option}
            aria-pressed={filter === option}
            onClick={() => setFilter(option)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === option
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]'
            }`}
          >
            {option === 'all' ? 'All Notes' : materialLabels[option]}
          </button>
        ))}
      </div>
      {chapters.map((chapter) => {
        const open = expanded.includes(chapter.id);
        const items = filtered.filter(
          (resource) => resource.unit_id === chapter.id,
        );
        const panel = `materials-${chapter.id}`;
        return (
          <article
            key={chapter.id}
            className="rounded-xl border border-[var(--line)] bg-[var(--surface)]"
          >
            <h2>
              <button
                aria-expanded={open}
                aria-controls={panel}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium hover:bg-[var(--surface-3)]"
                onClick={() =>
                  setExpanded((previous) =>
                    open
                      ? previous.filter((id) => id !== chapter.id)
                      : [...previous, chapter.id],
                  )
                }
              >
                <span>
                  Chapter {chapter.display_label?.trim() || chapter.unit_number} · {chapter.name}
                </span>
                {completed.has(chapter.id) && <span className="ml-auto text-xs text-[var(--success-text)]">Completed</span>}
                <ChevronDown
                  size={16}
                  aria-hidden
                  className={`shrink-0 text-[var(--accent)] transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
                />
              </button>
            </h2>
            <div id={panel} inert={!open}>
              <AnimatePresence initial={false}>
                {open && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.16 }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-3 border-t border-[var(--line)] p-3 sm:p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex w-fit items-center gap-2 text-sm">
                          <input type="checkbox" className="accent-[var(--accent)]" checked={completed.has(chapter.id)} disabled={saving} onChange={(event) => onCompletion(chapter.id, event.target.checked)} />
                          Completed
                        </label>
                        <Link
                          href={`/guide?subjectId=${encodeURIComponent(chapter.subject_id)}&chapterId=${encodeURIComponent(chapter.id)}`}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1 text-xs font-bold text-[#202B36] hover:bg-[var(--accent-hover)]"
                        >
                          Study with Lockie
                        </Link>
                      </div>
                      <MaterialGroups
                        items={items}
                        paid={paid}
                        onPreview={onPreview}
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </article>
        );
      })}
      {!chapters.length && (
        <p className="text-sm text-[var(--text-2)]">
          No chapters have been published yet.
        </p>
      )}
      {unassigned.length > 0 && (
        <MaterialGroups items={unassigned} paid={paid} onPreview={onPreview} />
      )}
    </section>
  );
}
