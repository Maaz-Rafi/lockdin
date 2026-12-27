'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useDeferredValue, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Bookmark, ChevronDown, Download, LockKeyhole, Search, X } from 'lucide-react';
import { useStudent } from '@/components/auth/StudentProvider';
import { useLayoutPreference } from '@/components/layout/use-layout-preference';
import { DocumentViewer } from './LazyDocumentViewer';
import { learningRequest, useLearningCatalog } from './use-learning';
import { formatSemesterLabel } from '@/lib/learning/semesters.mjs';
import { fileNames, fileType, folderRows, highlight, matchesAll, pageWord, searchWords, shelfOf, shelves } from '@/lib/learning/vault.mjs';
import type { Catalog, LearningResource } from '@/lib/learning/types';
import { cn } from '@/lib/utils';
import styles from './vault.module.css';

type Slide = { resourceId: string; page: number; text: string };
type Row = { id: string; number: string; name: string; cells: LearningResource[][] };
type Open = { id: string; page: number };

const nothingSaved: string[] = [];
const validSaved = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= 5000 && value.every((id) => typeof id === 'string');
const SAVED = 'saved';
const downloadUrl = (file: LearningResource) => `/api/student/resources/${encodeURIComponent(file.id)}/download`;

function Marked({ text, words }: { text: string; words: string[] }) {
  return highlight(text, words).map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>));
}

function Sheet({ file }: { file: LearningResource }) {
  const type = fileType(file.file_kind);
  return <span aria-hidden className={cn(styles.sheet, type === 'PPT' && styles.ppt, type === 'PDF' && styles.pdf)}>{type}</span>;
}

export function Vault({ subject, open, page, item }: { subject?: string; open?: string; page: number; item?: string }) {
  const { profile } = useStudent();
  const [viewing, setViewing] = useState<string | null>(null);
  const [mine, setMine] = useState<string | null>(null);
  const { data, error, loading, refresh } = useLearningCatalog('vault', viewing);
  const [saved, setSaved] = useLayoutPreference(`lockdin.resource-bookmarks.v1.${profile.id}`, nothingSaved, validSaved);
  const [tab, setTab] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [viewer, setViewer] = useState<Open | null>(open ? { id: open, page } : null);
  const body = useRef<HTMLDivElement>(null);

  const files = data?.resources ?? [];
  const subjects = data?.subjects ?? [];
  const byId = new Map(files.map((file) => [file.id, file]));
  const linked = byId.get(item ?? open ?? '')?.subject_id;
  const filled = subjects.find((s) => files.some((file) => file.subject_id === s.id));
  const active = tab === SAVED || subjects.some((s) => s.id === tab) ? tab
    : linked ?? subjects.find((s) => s.slug === subject)?.id
      ?? byId.get(data?.lastStop?.resourceId ?? '')?.subject_id ?? (filled ?? subjects[0])?.id ?? null;
  const words = searchWords(useDeferredValue(search));

  useEffect(() => {
    if (data && item) body.current?.querySelector(`[data-file="${CSS.escape(item)}"]`)?.scrollIntoView({ block: 'center' });
  }, [data, item]);

  const toggle = (id: string) => setSaved((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const shared = { saved, toggle, open: (id: string, at = 1) => setViewer({ id, page: at }) };
  const opened = viewer ? byId.get(viewer.id) : undefined;
  const openedSubject = subjects.find((s) => s.id === opened?.subject_id);
  const semester = data?.effectiveSemester;

  return (
    <div className={styles.vault}>
      <header className={styles.top}>
        <h1>The Vault</h1>
        {data && <Semester data={data} onPick={(id) => {
          const own = semester?.isViewingOverride ? mine : semester?.id ?? null;
          setMine(own);
          setViewing(id === own ? null : id);
          setTab(null);
        }} />}
      </header>

      <label className={styles.find}>
        <Search size={21} aria-hidden />
        <input type="search" aria-label="Search any PPT or PDF" placeholder="Search any PPT or PDF" value={search} maxLength={80}
          onChange={(event) => setSearch(event.target.value)} />
        {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}><X size={20} aria-hidden /></button>}
      </label>

      {error && <p role="alert" className={styles.note}>{error} <button type="button" className="underline" onClick={() => void refresh()}>Try again</button></p>}
      {loading && !data && <div role="status" className={styles.wait}><span className="sr-only">Opening the Vault…</span><i /><i /><i /></div>}

      {data && words.length > 0 && <Results key="results" words={words} query={search} viewing={viewing} data={data} {...shared} />}

      {data && !words.length && (
        <>
          <Lockie data={data} files={byId} onContinue={(at) => shared.open(at.resourceId, at.page)} />
          <Tabs subjects={subjects} active={active} onPick={setTab} />
          <div ref={body} id="vault-folder" role="tabpanel" aria-labelledby={active ? `vault-tab-${active}` : undefined} className={styles.folder}>
            {active === SAVED
              ? <FileList files={files.filter((file) => saved.includes(file.id))} words={[]} data={data} {...shared}
                  empty="Nothing saved yet. Tap the bookmark on any file and it lands here." />
              : <Folder rows={active ? folderRows(active, data.chapters, files) as Row[] : []} marked={item} {...shared} />}
          </div>
        </>
      )}

      {viewer && (
        <DocumentViewer key={`${viewer.id}:${viewer.page}`} resourceId={viewer.id} initialPage={viewer.page}
          activeVersion={opened && opened.file_kind !== 'link' ? opened.active_version_id ?? undefined : undefined}
          quizHref={openedSubject ? `/quiz?subject=${encodeURIComponent(openedSubject.slug)}${opened?.unit_id ? `&chapter=${opened.unit_id}` : ''}` : undefined}
          saved={saved.includes(viewer.id)} onSave={() => toggle(viewer.id)}
          onClose={() => { setViewer(null); void refresh(true); }} />
      )}
    </div>
  );
}

function Semester({ data, onPick }: { data: Catalog; onPick: (id: string) => void }) {
  const list = data.semesters ?? [];
  const current = data.effectiveSemester;
  const names = list.map((s) => s.name);
  if (list.length < 2 || !current?.id) return current?.name ? <span className={styles.semester}>{current.name}</span> : null;
  return (
    <span className={styles.semester}>
      <select aria-label="Semester" value={current.id} onChange={(event) => onPick(event.target.value)}>
        {!list.some((s) => s.id === current.id) && <option value={current.id}>{current.name}</option>}
        {list.map((s) => <option key={s.id} value={s.id}>{names.filter((name) => name === s.name).length > 1 ? formatSemesterLabel(s) : s.name}</option>)}
      </select>
      <ChevronDown size={16} aria-hidden />
    </span>
  );
}

function Lockie({ data, files, onContinue }: {
  data: Catalog; files: Map<string, LearningResource>; onContinue: (stop: { resourceId: string; page: number }) => void;
}) {
  const stop = data.lastStop;
  const file = stop ? files.get(stop.resourceId) : undefined;
  const name = data.chapters.find((chapter) => chapter.id === file?.unit_id)?.name ?? file?.title;
  return (
    <div className={styles.lockie}>
      <div className={styles.bubble}>
        {stop && file
          ? <><p>You stopped at <b>{pageWord(file.file_kind)} {stop.page}</b> of {name}</p>
              <button type="button" onClick={() => onContinue(stop)}>Continue</button></>
          : <p>Open anything. I’ll remember the exact slide you stop at.</p>}
      </div>
      <Image src="/lockie/lockie-pointing.webp" alt="" width={284} height={284} priority />
    </div>
  );
}

function Tabs({ subjects, active, onPick }: { subjects: Catalog['subjects']; active: string | null; onPick: (id: string) => void }) {
  const ids = [...subjects.map((s) => s.id), SAVED];
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = list.current, on = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (row && on) row.scrollLeft = on.offsetLeft - 16;
  }, [active]);
  const keys = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = ids[(ids.indexOf(active ?? '') + step + ids.length) % ids.length];
    onPick(next);
    list.current?.querySelector<HTMLElement>(`#${CSS.escape(`vault-tab-${next}`)}`)?.focus();
  };
  const tab = (id: string) => ({
    id: `vault-tab-${id}`, type: 'button' as const, role: 'tab', 'aria-selected': active === id, 'aria-controls': 'vault-folder',
    tabIndex: active === id ? 0 : -1, onClick: () => onPick(id),
  });
  return (
    <div ref={list} role="tablist" aria-label="Subjects" className={styles.tabs} onKeyDown={keys}>
      {subjects.map((s) => <button key={s.id} title={s.name} {...tab(s.id)}><span>{s.name}</span></button>)}
      <button {...tab(SAVED)}><Bookmark size={16} aria-hidden /><span>Saved</span></button>
    </div>
  );
}

type Shared = { saved: string[]; toggle: (id: string) => void; open: (id: string, page?: number) => void };

function Folder({ rows, marked, ...shared }: Shared & { rows: Row[]; marked?: string }) {
  if (!rows.length) return <p className={styles.empty}>No files here yet. They show up the moment they are uploaded.</p>;
  return (
    <>
      <div className={cn(styles.row, styles.head)} aria-hidden><span>Chapter</span>{shelves.map((shelf) => <span key={shelf.id}>{shelf.title}</span>)}</div>
      <ul>
        {rows.map((row) => (
          <li key={row.id} className={styles.row}>
            <h2 className={styles.chapter}><i>{row.number}</i><span>{row.name}</span></h2>
            {row.cells.map((cell, i) => {
              const names = fileNames(cell, row.name);
              return (
                <div key={shelves[i].id} className={cn(styles.cell, !cell.length && styles.none)}>
                  {cell.map((file, n) => (
                    <Tile key={file.id} file={file} name={names[n]} shelf={shelves[i]} chapter={row.name}
                      short={cell.length > 1 ? `${shelves[i].short} ${n + 1}` : shelves[i].short} marked={marked === file.id} {...shared} />
                  ))}
                </div>
              );
            })}
          </li>
        ))}
      </ul>
    </>
  );
}

/** One file. One tap opens it. */
function Tile({ file, name, short, shelf, chapter, marked, saved, toggle, open }: Shared & {
  file: LearningResource; name: string; short: string; shelf: (typeof shelves)[number]; chapter: string; marked: boolean;
}) {
  const label = `${shelf.title}, ${chapter}: ${file.title}`;
  const face = (action: string) => (
    <><Sheet file={file} /><span className={styles.name}>{name}</span><span className={styles.short}>{short}</span><span className={styles.open}>{action}</span></>
  );
  if (!file.accessible) return (
    <div className={cn(styles.tile, styles.locked)} data-file={file.id} title={file.title}>
      <Link href="/premium" aria-label={`Unlock ${label}`}>{face('Unlock')}</Link>
      <LockKeyhole size={16} aria-hidden className={styles.lock} />
    </div>
  );
  const kept = saved.includes(file.id);
  return (
    <div className={cn(styles.tile, marked && styles.marked)} data-file={file.id} title={file.title}>
      {file.file_kind === 'link'
        ? <a href={file.reference_url || '#'} target="_blank" rel="noopener noreferrer" aria-label={`Open ${label}`}>{face('Open')}</a>
        : <button type="button" aria-label={`Open ${label}`} onClick={() => open(file.id)}>{face('Open')}</button>}
      <button type="button" className={cn(styles.tool, styles.keep, kept && styles.kept)} aria-label={`Save ${file.title}`} aria-pressed={kept}
        title="Save in this browser" onClick={() => toggle(file.id)}><Bookmark size={17} aria-hidden /></button>
      {file.downloadable && <a className={styles.tool} href={downloadUrl(file)} aria-label={`Download ${file.title}`} title="Download"><Download size={17} aria-hidden /></a>}
    </div>
  );
}

function FileList({ files, words, data, empty, saved, toggle, open }: Shared & { files: LearningResource[]; words: string[]; data: Catalog; empty: string }) {
  if (!files.length) return <p className={styles.empty}>{empty}</p>;
  return (
    <ul className={styles.list}>
      {files.map((file) => {
        const chapter = data.chapters.find((c) => c.id === file.unit_id);
        const kept = saved.includes(file.id);
        return (
          <li key={file.id} data-file={file.id}>
            <Sheet file={file} />
            <div className={styles.what}>
              <h3><Marked text={file.title} words={words} /></h3>
              <p><span className={styles.full}>{data.subjects.find((s) => s.id === file.subject_id)?.name}</span><span className={styles.brief}>{shelves[shelfOf(file.category)].title}</span>
                {chapter ? `, chapter ${chapter.display_label?.trim() || chapter.unit_number}` : ''}</p>
            </div>
            <span className={styles.kind}>{shelves[shelfOf(file.category)].title}</span>
            <button type="button" className={cn(styles.tool, kept && styles.kept)} aria-label={`Save ${file.title}`} aria-pressed={kept}
              title="Save in this browser" onClick={() => toggle(file.id)}><Bookmark size={19} aria-hidden /></button>
            {file.downloadable
              ? <a className={styles.tool} href={downloadUrl(file)} aria-label={`Download ${file.title}`} title="Download"><Download size={19} aria-hidden /></a>
              : <span className={styles.tool} />}
            {!file.accessible ? <Link className={styles.go} href="/premium" aria-label={`Unlock ${file.title}`}>Unlock</Link>
              : file.file_kind === 'link' ? <a className={styles.go} href={file.reference_url || '#'} target="_blank" rel="noopener noreferrer" aria-label={`Open ${file.title}`}>Open</a>
              : <button type="button" className={styles.go} aria-label={`Open ${file.title}`} onClick={() => open(file.id)}>Open</button>}
          </li>
        );
      })}
    </ul>
  );
}

function Results({ words, query, viewing, data, ...shared }: Shared & { words: string[]; query: string; viewing: string | null; data: Catalog }) {
  const [all, setAll] = useState(false);
  const [found, setFound] = useState<{ key: string; slides: Slide[]; failed?: boolean } | null>(null);
  const key = words.join(' ');
  const long = words.some((word) => word.length > 2);
  useEffect(() => {
    if (!long) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: key, ...(viewing ? { viewingSemesterId: viewing } : {}) });
      learningRequest(`/api/student/vault-search?${params}`, { signal: controller.signal })
        .then((reply: { slides: Slide[] }) => setFound({ key, slides: reply.slides }))
        .catch(() => { if (!controller.signal.aborted) setFound({ key, slides: [], failed: true }); });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key, long, viewing]);

  const chapters = new Map(data.chapters.map((chapter) => [chapter.id, chapter]));
  const subjects = new Map(data.subjects.map((s) => [s.id, s]));
  const hits = (withSubject: boolean) => data.resources.filter((file) => matchesAll(words, file.title,
    chapters.get(file.unit_id ?? '')?.name, withSubject ? subjects.get(file.subject_id)?.name : ''));
  // A subject's name only counts when nothing else fits, or "culture" would list all of Cultural Anthropology.
  const close = hits(false);
  const files = (close.length ? close : hits(true))
    .sort((a, b) => Number(matchesAll(words, b.title)) - Number(matchesAll(words, a.title)));
  const slides = (found?.slides ?? []).flatMap((slide) => {
    const file = data.resources.find((entry) => entry.id === slide.resourceId);
    return file ? [{ ...slide, file }] : [];
  });
  const searching = long && found?.key !== key;
  return (
    <div className={styles.results}>
      <h2>Files</h2>
      <div className={styles.sheetlist}>
        <FileList files={all ? files : files.slice(0, 5)} words={words} data={data} empty={`No file is called “${query.trim()}”.`} {...shared} />
      </div>
      {!all && files.length > 5 && <button type="button" className={styles.more} onClick={() => setAll(true)}>Show all {files.length} files</button>}
      <h2>Inside the slides</h2>
      <div className={styles.sheetlist} aria-live="polite" aria-busy={searching}>
        {slides.length > 0 ? (
          <ul className={cn(styles.slides, searching && styles.stale)}>
            {slides.map(({ file, page, text }) => {
              const word = pageWord(file.file_kind);
              return (
                <li key={`${file.id}:${page}`}>
                  <button type="button" onClick={() => shared.open(file.id, page)}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- A private picture; loaded only when it is on screen. */}
                    <img loading="lazy" alt="" src={`/api/student/resources/${encodeURIComponent(file.id)}/pages/${page}?version=${encodeURIComponent(file.active_version_id ?? '')}`}
                      onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} />
                    <span className={styles.what}><span><Marked text={text} words={words} /></span><small>{file.title}, {word} {page}</small></span>
                    <span className={styles.go}>Go to {word} {page}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : <p className={styles.empty}>{searching ? 'Looking inside every slide…' : !long ? 'Type one more letter to look inside the slides.' : found?.failed ? 'Slide search is taking a nap. File names still work.' : 'Not on any slide. Try a shorter word.'}</p>}
      </div>
    </div>
  );
}
