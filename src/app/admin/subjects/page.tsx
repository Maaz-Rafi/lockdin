'use client';

import React, { useState } from 'react';
import {
  BookOpen,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  Check,
  Save,
} from 'lucide-react';
import { DEMO_SUBJECTS } from '@/lib/demo-data';
import { Subject } from '@/types';

export default function AdminSubjectsPage() {
  const [subjects, setSubjects] = useState<Subject[]>(DEMO_SUBJECTS);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [semester, setSemester] = useState(1);

  const handleCreateSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newCode.trim()) return;

    const newSubj: Subject = {
      id: `subj-${Date.now()}`,
      name: newName,
      code: newCode.toUpperCase(),
      slug: newName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      semester,
      description: newDesc,
      status: 'published',
      sort_order: subjects.length + 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      units: [
        {
          id: `u-${Date.now()}-1`,
          subject_id: `subj-${Date.now()}`,
          name: 'Unit 1: Fundamentals',
          unit_number: 1,
          description: 'Foundational concepts and principles.',
          sort_order: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          topics: [
            {
              id: `t-${Date.now()}-1`,
              unit_id: `u-${Date.now()}-1`,
              name: 'Core Concepts Overview',
              description: 'Introductory syllabus scope.',
              sort_order: 1,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        },
      ],
    };

    setSubjects([...subjects, newSubj]);
    setIsAddOpen(false);
    setNewName('');
    setNewCode('');
    setNewDesc('');
  };

  const handleDelete = (id: string) => {
    if (confirm('Are you sure you want to delete this subject and its associated syllabus?')) {
      setSubjects(subjects.filter((s) => s.id !== id));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-[#A78BFA] uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5" />
            <span>Curriculum Management</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
            Subjects & Syllabus Architecture
          </h1>
          <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
            Add, edit, or archive university course subjects, units, and topic checklists without editing codebase files.
          </p>
        </div>

        <button
          onClick={() => setIsAddOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center gap-2 self-start sm:self-auto shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Subject</span>
        </button>
      </div>

      {/* Add Modal */}
      {isAddOpen && (
        <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#B6F36A]/40 space-y-4 shadow-xl">
          <div className="flex items-center justify-between pb-2 border-b border-[#2A2C35]">
            <h2 className="text-sm font-bold text-[#F1F2F4]">Create New Academic Subject</h2>
            <button
              onClick={() => setIsAddOpen(false)}
              className="text-xs text-[#9B9CAA] hover:text-[#F1F2F4]"
            >
              Cancel ✕
            </button>
          </div>

          <form onSubmit={handleCreateSubject} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                  Subject Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Corporate Finance"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                  className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                  Subject Code
                </label>
                <input
                  type="text"
                  placeholder="e.g. BBA106"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  required
                  className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] uppercase focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                  Semester
                </label>
                <select
                  value={semester}
                  onChange={(e) => setSemester(Number(e.target.value))}
                  className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                >
                  {[1, 2, 3, 4, 5, 6].map((sem) => (
                    <option key={sem} value={sem}>
                      Semester {sem}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                Description / Course Overview
              </label>
              <textarea
                rows={2}
                placeholder="Core topics, scope, and objectives..."
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl p-3 text-xs text-[#F1F2F4] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#111218] text-xs text-[#9B9CAA]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#B6F36A] text-black font-bold text-xs"
              >
                Save Subject
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Subjects Table */}
      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#2A2C35] text-[10px] text-[#9B9CAA] uppercase tracking-wider">
                <th className="pb-3 px-3">Code</th>
                <th className="pb-3 px-3">Subject Name</th>
                <th className="pb-3 px-3">Semester</th>
                <th className="pb-3 px-3">Units Count</th>
                <th className="pb-3 px-3">Status</th>
                <th className="pb-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A2C35]/60">
              {subjects.map((s) => (
                <tr key={s.id} className="hover:bg-[#111218]/50">
                  <td className="py-3 px-3 font-mono font-bold text-[#B6F36A]">{s.code}</td>
                  <td className="py-3 px-3">
                    <div className="font-bold text-[#F1F2F4]">{s.name}</div>
                    <div className="text-[10px] text-[#9B9CAA] truncate max-w-sm">{s.description}</div>
                  </td>
                  <td className="py-3 px-3 text-[#F1F2F4]">Sem {s.semester}</td>
                  <td className="py-3 px-3 text-[#9B9CAA]">{s.units?.length || 2} Units</td>
                  <td className="py-3 px-3">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#4ADE80]/15 text-[#4ADE80]">
                      PUBLISHED
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    <button
                      onClick={() => handleDelete(s.id)}
                      className="p-1.5 rounded-lg text-[#F87171] hover:bg-[#F87171]/10 transition-colors"
                      title="Delete Subject"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

