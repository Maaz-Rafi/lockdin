'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Calendar, Layers } from 'lucide-react';

export interface AdminBatchItem {
  id: string;
  name: string;
  slug?: string;
  description?: string;
  status: 'active' | 'archived';
  current_semester_id: string | null;
  sort_order?: number;
}

export interface AdminSemesterItem {
  id: string;
  name: string;
  semester_number: number;
  academic_year?: string;
  batch_label?: string;
  batch_id?: string | null;
  status: string;
  is_current: boolean;
  sort_order: number;
}

export interface AdminSemesterAssignment {
  semester_id: string;
  subject_id: string;
  sort_order: number;
}

interface AdminSemesterContextValue {
  batches: AdminBatchItem[];
  semesters: AdminSemesterItem[];
  assignments: AdminSemesterAssignment[];
  selectedBatch: string; // batchId | 'all'
  setSelectedBatch: (value: string) => void;
  selectedSemester: string; // semesterId | 'all' | 'unassigned'
  setSelectedSemester: (value: string) => void;
  matchesSubject: (subjectId: string, legacySemesterNumber?: number | null) => boolean;
  activeSemesterNumber: number | null;
  reloadSemesters: () => Promise<void>;
}

const STORAGE_KEY = 'lockdin-admin-semester';
const BATCH_STORAGE_KEY = 'lockdin-admin-batch';

const AdminSemesterContext = createContext<AdminSemesterContextValue>({
  batches: [],
  semesters: [],
  assignments: [],
  selectedBatch: 'all',
  setSelectedBatch: () => undefined,
  selectedSemester: 'all',
  setSelectedSemester: () => undefined,
  matchesSubject: () => true,
  activeSemesterNumber: null,
  reloadSemesters: async () => undefined,
});

export function AdminSemesterProvider({ children }: { children: React.ReactNode }) {
  const [batches, setBatches] = useState<AdminBatchItem[]>([]);
  const [semesters, setSemesters] = useState<AdminSemesterItem[]>([]);
  const [assignments, setAssignments] = useState<AdminSemesterAssignment[]>([]);
  const [selectedBatch, setSelectedBatchState] = useState<string>('all');
  const [selectedSemester, setSelectedState] = useState<string>('all');

  const reloadSemesters = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/semesters', { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      const loadedBatches = ((json.batches ?? []) as AdminBatchItem[]).filter((b) => b.status !== 'archived');
      const sems = (json.semesters ?? []) as AdminSemesterItem[];
      const assigns = (json.assignments ?? []) as AdminSemesterAssignment[];
      setBatches(loadedBatches);
      setSemesters(sems);
      setAssignments(assigns);

      const savedBatch =
        typeof window !== 'undefined' ? window.localStorage.getItem(BATCH_STORAGE_KEY) : null;
      const validSavedBatch =
        savedBatch && (savedBatch === 'all' || loadedBatches.some((b) => b.id === savedBatch))
          ? savedBatch
          : loadedBatches[0]?.id ?? 'all';
      setSelectedBatchState(validSavedBatch);

      const saved =
        typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;
      const validSaved =
        saved &&
        (saved === 'all' || saved === 'unassigned' || sems.some((s) => s.id === saved));
      if (validSaved && saved) {
        setSelectedState(saved);
      } else {
        const activeBatch = loadedBatches.find((b) => b.id === validSavedBatch);
        const latest =
          (activeBatch?.current_semester_id
            ? sems.find((s) => s.id === activeBatch.current_semester_id)
            : null) ??
          sems.find((s) => s.is_current && s.status === 'published') ??
          sems.find((s) => s.status === 'published') ??
          sems[0];
        setSelectedState(latest ? latest.id : 'all');
      }
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void reloadSemesters(), 0);
    return () => window.clearTimeout(t);
  }, [reloadSemesters]);

  const setSelectedBatch = useCallback(
    (value: string) => {
      setSelectedBatchState(value);
      try {
        window.localStorage.setItem(BATCH_STORAGE_KEY, value);
      } catch {
        // ignore storage errors
      }
      if (value !== 'all') {
        const batch = batches.find((b) => b.id === value);
        if (batch?.current_semester_id) {
          setSelectedState(batch.current_semester_id);
          try {
            window.localStorage.setItem(STORAGE_KEY, batch.current_semester_id);
          } catch {
            // ignore
          }
        }
      }
    },
    [batches],
  );

  const setSelectedSemester = useCallback((value: string) => {
    setSelectedState(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // ignore storage errors
    }
  }, []);

  const scopedSemesters = useMemo(() => {
    if (selectedBatch === 'all') return semesters;
    const inBatch = semesters.filter((s) => !s.batch_id || s.batch_id === selectedBatch);
    return inBatch.length ? inBatch : semesters;
  }, [semesters, selectedBatch]);

  const linkedSubjectIdsAll = useMemo(
    () => new Set(assignments.map((a) => a.subject_id)),
    [assignments],
  );

  const selectedSemRow = useMemo(
    () => semesters.find((s) => s.id === selectedSemester) ?? null,
    [semesters, selectedSemester],
  );

  const matchesSubject = useCallback(
    (subjectId: string, legacySemesterNumber?: number | null) => {
      if (selectedSemester === 'unassigned') {
        return !linkedSubjectIdsAll.has(subjectId);
      }
      if (selectedSemester === 'all') {
        if (selectedBatch === 'all') return true;
        const batchSemIds = new Set(scopedSemesters.map((s) => s.id));
        if (assignments.some((a) => batchSemIds.has(a.semester_id) && a.subject_id === subjectId)) {
          return true;
        }
        return !linkedSubjectIdsAll.has(subjectId);
      }
      const linkedInSem = assignments.some(
        (a) => a.semester_id === selectedSemester && a.subject_id === subjectId,
      );
      if (linkedInSem) return true;
      if (!linkedSubjectIdsAll.has(subjectId) && selectedSemRow && legacySemesterNumber) {
        return Number(legacySemesterNumber) === Number(selectedSemRow.semester_number);
      }
      return false;
    },
    [assignments, linkedSubjectIdsAll, scopedSemesters, selectedBatch, selectedSemester, selectedSemRow],
  );

  const value = useMemo<AdminSemesterContextValue>(
    () => ({
      batches,
      semesters: scopedSemesters,
      assignments,
      selectedBatch,
      setSelectedBatch,
      selectedSemester,
      setSelectedSemester,
      matchesSubject,
      activeSemesterNumber: selectedSemRow?.semester_number ?? null,
      reloadSemesters,
    }),
    [
      batches,
      scopedSemesters,
      assignments,
      selectedBatch,
      setSelectedBatch,
      selectedSemester,
      setSelectedSemester,
      matchesSubject,
      selectedSemRow,
      reloadSemesters,
    ],
  );

  return (
    <AdminSemesterContext.Provider value={value}>
      {children}
    </AdminSemesterContext.Provider>
  );
}

export function useAdminSemester() {
  return useContext(AdminSemesterContext);
}

export function AdminSemesterSelector() {
  const {
    batches,
    semesters,
    selectedBatch,
    setSelectedBatch,
    selectedSemester,
    setSelectedSemester,
  } = useAdminSemester();

  return (
    <div className="flex flex-wrap items-center gap-2">
      {batches.length > 0 && (
        <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-2.5 py-1 text-xs">
          <Layers className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span className="sr-only">Filter admin console by batch</span>
          <select
            aria-label="Global Admin Batch Filter"
            value={selectedBatch}
            onChange={(e) => setSelectedBatch(e.target.value)}
            className="bg-transparent font-semibold text-[var(--text)] focus:outline-none"
          >
            <option value="all">All batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-2.5 py-1 text-xs">
        <Calendar className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
        <span className="sr-only">Filter admin console by semester</span>
        <select
          aria-label="Global Admin Semester Filter"
          value={selectedSemester}
          onChange={(e) => setSelectedSemester(e.target.value)}
          className="bg-transparent font-semibold text-[var(--text)] focus:outline-none"
        >
          {semesters.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.is_current ? ' (Current)' : ''}
              {s.status !== 'published' ? ` [${s.status}]` : ''}
            </option>
          ))}
          <option value="all">All semesters</option>
          <option value="unassigned">Unassigned</option>
        </select>
      </label>
    </div>
  );
}
