'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  Upload,
  Plus,
  Trash2,
  Download,
  FileText,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { DEMO_SUBJECTS } from '@/lib/demo-data';
import { RESOURCE_TYPES } from '@/lib/constants';

export default function AdminResourcesPage() {
  const [resources, setResources] = useState([
    {
      id: 'res-1',
      title: 'Unit 1: Dual Aspect Mechanics & Rules of Debit-Credit.pdf',
      subject: 'Financial Accounting',
      subjectCode: 'BBA101',
      type: 'notes',
      fileSize: '3.8 MB',
      permission: 'Internal TAPMI Use',
      uploadedAt: 'Nov 7, 2026',
    },
    {
      id: 'res-2',
      title: 'Financial Mathematics Formula Cheat Sheet.pdf',
      subject: 'Business Mathematics & Statistics',
      subjectCode: 'BBA102',
      type: 'formula_sheet',
      fileSize: '1.2 MB',
      permission: 'Open Student Access',
      uploadedAt: 'Nov 5, 2026',
    },
  ]);

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSubject, setNewSubject] = useState('Financial Accounting');
  const [newType, setNewType] = useState('notes');

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const newRes = {
      id: `res-${Date.now()}`,
      title: newTitle.endsWith('.pdf') ? newTitle : `${newTitle}.pdf`,
      subject: newSubject,
      subjectCode: 'BBA101',
      type: newType,
      fileSize: '2.5 MB',
      permission: 'Internal TAPMI Use',
      uploadedAt: 'Just now',
    };

    setResources([newRes, ...resources]);
    setIsUploadOpen(false);
    setNewTitle('');
  };

  const handleDelete = (id: string) => {
    setResources(resources.filter((r) => r.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-[#A78BFA] uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <Archive className="w-3.5 h-3.5" />
            <span>Vault Materials Administration</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
            Notes Vault Management
          </h1>
          <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
            Upload authorized professor slides, syllabus readings, and past papers into private Supabase storage.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin/study-companion"
            className="px-3.5 py-2.5 rounded-xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#A78BFA] text-[#A78BFA] font-bold text-xs flex items-center gap-1.5 transition-all"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Knowledge Index</span>
          </Link>
          <button
            onClick={() => setIsUploadOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center gap-2 shadow-sm"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Material</span>
          </button>
        </div>
      </div>

      {isUploadOpen && (
        <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#B6F36A]/40 space-y-4 shadow-xl">
          <div className="flex items-center justify-between pb-2 border-b border-[#2A2C35]">
            <h2 className="text-sm font-bold text-[#F1F2F4]">Upload Study Resource</h2>
            <button
              onClick={() => setIsUploadOpen(false)}
              className="text-xs text-[#9B9CAA] hover:text-[#F1F2F4]"
            >
              Cancel ✕
            </button>
          </div>

          <form onSubmit={handleUpload} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                  Document Title
                </label>
                <input
                  type="text"
                  placeholder="e.g. Unit 3 Depreciation Comparative Models.pdf"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  required
                  className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                  Subject
                </label>
                <select
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                >
                  {DEMO_SUBJECTS.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                  Category
                </label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value)}
                  className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                >
                  {RESOURCE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                  Distribution Permission
                </label>
                <select className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none">
                  <option value="internal">Internal TAPMI Student Use Only</option>
                  <option value="open">Permitted Reference Reading</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsUploadOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#111218] text-xs text-[#9B9CAA]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#B6F36A] text-black font-bold text-xs"
              >
                Save & Publish to Vault
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Resources Table */}
      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#2A2C35] text-[10px] text-[#9B9CAA] uppercase tracking-wider">
                <th className="pb-3 px-3">Resource Name</th>
                <th className="pb-3 px-3">Subject</th>
                <th className="pb-3 px-3">Type</th>
                <th className="pb-3 px-3">Size</th>
                <th className="pb-3 px-3">Permission</th>
                <th className="pb-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A2C35]/60">
              {resources.map((r) => (
                <tr key={r.id} className="hover:bg-[#111218]/50">
                  <td className="py-3 px-3">
                    <div className="font-bold text-[#F1F2F4] flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#B6F36A] shrink-0" />
                      <span>{r.title}</span>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-[#9B9CAA]">{r.subject}</td>
                  <td className="py-3 px-3 text-[#A78BFA] font-mono text-[10px] uppercase">
                    {r.type}
                  </td>
                  <td className="py-3 px-3 text-[#9B9CAA]">{r.fileSize}</td>
                  <td className="py-3 px-3 text-[10px] text-[#4ADE80] font-semibold">
                    {r.permission}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <button
                      onClick={() => handleDelete(r.id)}
                      className="p-1.5 rounded-lg text-[#F87171] hover:bg-[#F87171]/10 transition-colors"
                      title="Delete file"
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

