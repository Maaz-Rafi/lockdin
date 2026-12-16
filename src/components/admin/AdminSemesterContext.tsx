'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Calendar } from 'lucide-react';

export interface AdminSemesterItem {
  id: string;
  name: string;
  semester_number: number;
  academic_year?: string;
  batch_label?: string;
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
  semesters: AdminSemesterItem[];
  assignments: AdminSemesterAssignment[];
  selectedSemester: string; // semesterId | 'all' | 'unassigned'
  setSelectedSemester: (value: string) => void;
  matchesSubject: (subjectId: string, legacySemesterNumber?: number | null) => boolean;
  activeSemesterNumber: number | null;
  reloadSemesters: () => Promise<void>;
}

const STORAGE_KEY = 'lockdin-admin-semester';

const AdminSemesterContext = createContext<AdminSemesterContextValue>({
  semesters: [],
  assignments: [],
  selectedSemester: 'all',
  setSelectedSemester: () => undefined,
  matchesSubject: () => true,
  activeSemesterNumber: null,
  reloadSemesters: async () => undefined,
});

export function AdminSemesterProvider({ children }: { children: React.ReactNode }) {
  const [semesters, setSemesters] = useState<AdminSemesterItem[]>([]);
  const [assignments, setAssignments] = useState<AdminSemesterAssignment[]>([]);
  const [selectedSemester, setSelectedState] = useState<string>('all');

  const reloadSemesters = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/semesters', { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      const sems = (json.semesters ?? []) as AdminSemesterItem[];
      const assigns = (json.assignments ?? []) as AdminSemesterAssignment[];
      setSemesters(sems);
      setAssignments(assigns);

      const saved =
        typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;
      const validSaved =
        saved &&
        (saved === 'all' || saved === 'unassigned' || sems.some((s) => s.id === saved));
      if (validSaved && saved) {
        setSelectedState(saved);
      } else {
        const latest =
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

  const setSelectedSemester = useCallback((value: string) => {
    setSelectedState(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // ignore storage errors
    }
  }, []);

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
      if (selectedSemester === 'all') return true;
      if (selectedSemester === 'unassigned') {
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
    [assignments, linkedSubjectIdsAll, selectedSemester, selectedSemRow],
  );

  const value = useMemo<AdminSemesterContextValue>(
    () => ({
      semesters,
      assignments,
      selectedSemester,
      setSelectedSemester,
      matchesSubject,
      activeSemesterNumber: selectedSemRow?.semester_number ?? null,
      reloadSemesters,
    }),
    [semesters, assignments, selectedSemester, setSelectedSemester, matchesSubject, selectedSemRow, reloadSemesters],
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
  const { semesters, selectedSemester, setSelectedSemester } = useAdminSemester();

  return (
    <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-2.5 py-1 text-xs">
      <Calendar className="h-3.5 w-3.5 text-[var(--blue)]" aria-hidden="true" />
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
            {s.is_current ? ' (Latest)' : ''}
            {s.status !== 'published' ? ` [${s.status}]` : ''}
          </option>
        ))}
        <option value="all">All semesters</option>
        <option value="unassigned">Unassigned subjects</option>
      </select>
    </label>
  );
}
