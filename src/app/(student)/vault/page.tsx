'use client';

import React, { useState } from 'react';
import {
  Archive,
  Search,
  Filter,
  Download,
  FileText,
  Bookmark,
  Share2,
  AlertTriangle,
  Eye,
  CheckCircle2,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { RESOURCE_TYPES } from '@/lib/constants';

interface ResourceItem {
  id: string;
  title: string;
  subject: string;
  subjectCode: string;
  unit: string;
  type: string;
  fileSize: string;
  uploadedAt: string;
  downloads: number;
  description: string;
}

const DEMO_VAULT_ITEMS: ResourceItem[] = [
  {
    id: 'res-1',
    title: 'Unit 1: Dual Aspect Mechanics & Rules of Debit-Credit.pdf',
    subject: 'Financial Accounting',
    subjectCode: 'BBA101',
    unit: 'Unit 1',
    type: 'notes',
    fileSize: '3.8 MB',
    uploadedAt: '3 days ago',
    downloads: 142,
    description: 'Complete slide deck with 20 worked adjustment examples and modern accounting rules.',
  },
  {
    id: 'res-2',
    title: 'Financial Mathematics Formula Cheat Sheet.pdf',
    subject: 'Business Mathematics & Statistics',
    subjectCode: 'BBA102',
    unit: 'Unit 2',
    type: 'formula_sheet',
    fileSize: '1.2 MB',
    uploadedAt: '1 week ago',
    downloads: 215,
    description: 'Comprehensive formulas for annuities, compound interest, perpetuities, and loan amortization.',
  },
  {
    id: 'res-3',
    title: 'BBA Mid-Term Question Paper (Autumn 2024 with Marking Key).pdf',
    subject: 'Financial Accounting',
    subjectCode: 'BBA101',
    unit: 'Unit 1 & 2',
    type: 'past_paper',
    fileSize: '4.5 MB',
    uploadedAt: '5 days ago',
    downloads: 389,
    description: 'Official previous year mid-term paper with step-by-step marking rubrics.',
  },
  {
    id: 'res-4',
    title: 'Ethnographic Methods in Modern Indian Consumer Research.pdf',
    subject: 'Cultural Anthropology in Management',
    subjectCode: 'BBA103',
    unit: 'Unit 1',
    type: 'pdf',
    fileSize: '2.4 MB',
    uploadedAt: '2 weeks ago',
    downloads: 87,
    description: 'Curated university reading on thick description and observation techniques.',
  },
  {
    id: 'res-5',
    title: 'Executive Memo Structure & Persuasion Frameworks.pdf',
    subject: 'Language, Literacy and Rhetoric',
    subjectCode: 'BBA104',
    unit: 'Unit 2',
    type: 'study_guide',
    fileSize: '1.9 MB',
    uploadedAt: '4 days ago',
    downloads: 110,
    description: 'Case memo structure guidelines with examples of high-scoring BBA submissions.',
  },
];

export default function VaultPage() {
  const [search, setSearch] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('all');
  const [selectedType, setSelectedType] = useState('all');
  const [bookmarked, setBookmarked] = useState<Record<string, boolean>>({});
  const [previewItem, setPreviewItem] = useState<ResourceItem | null>(null);

  const toggleBookmark = (id: string) => {
    setBookmarked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filtered = DEMO_VAULT_ITEMS.filter((item) => {
    const matchesSearch =
      item.title.toLowerCase().includes(search.toLowerCase()) ||
      item.description.toLowerCase().includes(search.toLowerCase());
    const matchesSubj = selectedSubject === 'all' || item.subjectCode === selectedSubject;
    const matchesType = selectedType === 'all' || item.type === selectedType;
    return matchesSearch && matchesSubj && matchesType;
  });

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <div className="text-xs font-bold text-[#A78BFA] uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <Archive className="w-3.5 h-3.5" />
            <span>Academic Resource Repository</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
            The Notes Vault
          </h1>
          <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
            Access authorized faculty slides, past papers, formula sheets, and study packs with verified student permissions.
          </p>
        </div>

        {/* Security & Access Policy Notice */}
        <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] flex items-center justify-between text-xs text-[#9B9CAA]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#B6F36A]" />
            <span>Materials stored in private Supabase Storage buckets. Signed temporary URLs protect student downloads.</span>
          </div>
          <span className="text-[10px] uppercase font-bold text-[#A78BFA] bg-[#A78BFA]/10 px-2 py-0.5 rounded border border-[#A78BFA]/20 shrink-0">
            Internal TAPMI Use Only
          </span>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9B9CAA]" />
            <input
              type="text"
              placeholder="Search by title, topic, or file keywords..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-[#1D1F26] border border-[#2A2C35] focus:border-[#B6F36A] rounded-xl pl-9 pr-4 py-2 text-xs text-[#F1F2F4] placeholder-[#9B9CAA] focus:outline-none"
            />
          </div>

          <select
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="bg-[#1D1F26] border border-[#2A2C35] text-xs text-[#F1F2F4] rounded-xl px-3 py-2 focus:outline-none"
          >
            <option value="all">All Subjects</option>
            <option value="BBA101">Financial Accounting (BBA101)</option>
            <option value="BBA102">Business Math (BBA102)</option>
            <option value="BBA103">Cultural Anthropology (BBA103)</option>
            <option value="BBA104">Language & Rhetoric (BBA104)</option>
          </select>

          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="bg-[#1D1F26] border border-[#2A2C35] text-xs text-[#F1F2F4] rounded-xl px-3 py-2 focus:outline-none"
          >
            <option value="all">All Resource Types</option>
            {RESOURCE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        {/* Resource Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#3A3C45] transition-all flex flex-col justify-between space-y-4 group"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#111218] text-[#B6F36A] border border-[#2A2C35]">
                      {item.subjectCode}
                    </span>
                    <span className="text-[10px] text-[#9B9CAA]">{item.unit}</span>
                  </div>
                  <button
                    onClick={() => toggleBookmark(item.id)}
                    className="text-[#9B9CAA] hover:text-[#B6F36A] transition-colors p-1"
                    aria-label="Bookmark resource"
                  >
                    <Bookmark
                      className={`w-4 h-4 ${bookmarked[item.id] ? 'fill-[#B6F36A] text-[#B6F36A]' : ''}`}
                    />
                  </button>
                </div>

                <h3 className="text-sm font-bold text-[#F1F2F4] group-hover:text-[#B6F36A] transition-colors leading-snug mb-1">
                  {item.title}
                </h3>
                <p className="text-xs text-[#9B9CAA] line-clamp-2 leading-relaxed">
                  {item.description}
                </p>
              </div>

              <div className="pt-3 border-t border-[#2A2C35] flex items-center justify-between text-xs">
                <div className="text-[11px] text-[#9B9CAA] flex items-center gap-2">
                  <span>{item.fileSize}</span>
                  <span>•</span>
                  <span>{item.downloads} downloads</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPreviewItem(item)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] text-[11px] font-semibold text-[#F1F2F4] flex items-center gap-1 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#A78BFA]" />
                    <span>Preview</span>
                  </button>
                  <button
                    onClick={() => alert(`Generating signed Supabase URL for ${item.title}...`)}
                    className="px-3 py-1.5 rounded-lg bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black text-[11px] font-bold flex items-center gap-1.5 transition-colors shadow-sm"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              </div>
            </div>
          ))}

          {filtered.length === 0 && (
            <div className="col-span-full py-16 text-center text-xs text-[#9B9CAA]">
              No resources found matching the selected filters.
            </div>
          )}
        </div>

        {/* Document Preview Modal */}
        {previewItem && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-[#1D1F26] border border-[#2A2C35] rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#2A2C35]">
                <div className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-[#B6F36A]" />
                  <span className="font-bold text-sm text-[#F1F2F4]">PDF Document Preview</span>
                </div>
                <button
                  onClick={() => setPreviewItem(null)}
                  className="text-xs text-[#9B9CAA] hover:text-[#F1F2F4] p-1"
                >
                  Close ✕
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-base font-bold text-[#F1F2F4]">{previewItem.title}</div>
                <div className="text-xs text-[#9B9CAA]">
                  {previewItem.subject} • {previewItem.unit} • {previewItem.fileSize}
                </div>
                <p className="text-xs text-[#F1F2F4] bg-[#111218] p-4 rounded-xl border border-[#2A2C35] leading-relaxed">
                  {previewItem.description}
                  <br /><br />
                  <span className="text-[#9B9CAA] italic">
                    [Authenticated PDF Viewer Simulation] Full multi-page PDF rendering is authorized for enrolled TAPMI students via Supabase signed object streams.
                  </span>
                </p>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#2A2C35]">
                <button
                  onClick={() => setPreviewItem(null)}
                  className="px-4 py-2 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs font-semibold text-[#9B9CAA]"
                >
                  Dismiss
                </button>
                <button
                  onClick={() => {
                    alert(`Starting authorized download of ${previewItem.title}`);
                    setPreviewItem(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#B6F36A] text-black text-xs font-bold flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PDF</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

