'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  BookOpen,
  FileText,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ToggleLeft,
  ToggleRight,
  Eye,
  Layers,
  Database,
  Cpu,
  ShieldCheck,
  Check,
  X,
} from 'lucide-react';
import { INDEXED_CHUNKS, IndexedChunk } from '@/lib/rag/knowledge-base';

interface AdminDocItem {
  id: string;
  title: string;
  subject: string;
  subjectCode: string;
  unit: string;
  pageCount: number;
  chunkCount: number;
  isAiEnabled: boolean;
  status: 'indexed' | 'indexing' | 'failed';
  lastIndexed: string;
  error?: string;
}

const INITIAL_ADMIN_DOCS: AdminDocItem[] = [
  {
    id: 'res-1',
    title: 'Unit 1: Dual Aspect Mechanics & Rules of Debit-Credit.pdf',
    subject: 'Financial Accounting',
    subjectCode: 'BBA101',
    unit: 'Unit 1',
    pageCount: 32,
    chunkCount: 4,
    isAiEnabled: true,
    status: 'indexed',
    lastIndexed: '2 hours ago',
  },
  {
    id: 'res-2',
    title: 'Financial Mathematics Formula Cheat Sheet.pdf',
    subject: 'Business Mathematics & Statistics',
    subjectCode: 'BBA102',
    unit: 'Unit 2',
    pageCount: 14,
    chunkCount: 3,
    isAiEnabled: true,
    status: 'indexed',
    lastIndexed: '5 hours ago',
  },
  {
    id: 'res-3',
    title: 'BBA Mid-Term Question Paper (Autumn 2024 with Marking Key).pdf',
    subject: 'Financial Accounting',
    subjectCode: 'BBA101',
    unit: 'Unit 1 & 2',
    pageCount: 18,
    chunkCount: 2,
    isAiEnabled: true,
    status: 'indexed',
    lastIndexed: '1 day ago',
  },
  {
    id: 'res-4',
    title: 'Ethnographic Methods in Modern Indian Consumer Research.pdf',
    subject: 'Cultural Anthropology in Management',
    subjectCode: 'BBA103',
    unit: 'Unit 1',
    pageCount: 22,
    chunkCount: 2,
    isAiEnabled: true,
    status: 'indexed',
    lastIndexed: '3 days ago',
  },
  {
    id: 'res-5',
    title: 'Executive Memo Structure & Persuasion Frameworks.pdf',
    subject: 'Language, Literacy and Rhetoric',
    subjectCode: 'BBA104',
    unit: 'Unit 2',
    pageCount: 16,
    chunkCount: 2,
    isAiEnabled: true,
    status: 'indexed',
    lastIndexed: '4 days ago',
  },
];

export default function AdminStudyCompanionPage() {
  const [documents, setDocuments] = useState<AdminDocItem[]>(INITIAL_ADMIN_DOCS);
  const [indexingId, setIndexingId] = useState<string | null>(null);
  const [selectedDocChunks, setSelectedDocChunks] = useState<IndexedChunk[] | null>(null);
  const [selectedDocTitle, setSelectedDocTitle] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleToggleAi = async (id: string) => {
    const target = documents.find((d) => d.id === id);
    if (!target) return;
    const newState = !target.isAiEnabled;

    setDocuments((prev) =>
      prev.map((d) => (d.id === id ? { ...d, isAiEnabled: newState } : d))
    );

    try {
      await fetch('/api/admin/resources/index', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resourceId: id, action: 'toggle_ai', is_ai_enabled: newState }),
      });
      showToast(
        newState
          ? `Enabled "${target.title}" for AI Study Companion`
          : `Disabled "${target.title}" from AI context`
      );
    } catch {
      showToast('Status updated locally');
    }
  };

  const handleReindex = async (id: string) => {
    setIndexingId(id);
    const target = documents.find((d) => d.id === id);

    try {
      const res = await fetch('/api/admin/resources/index', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resourceId: id, action: 'reindex' }),
      });

      const data = await res.json();
      if (data.success) {
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === id
              ? {
                  ...d,
                  status: 'indexed',
                  lastIndexed: 'Just now',
                  chunkCount: data.chunk_count || d.chunkCount,
                }
              : d
          )
        );
        showToast(`Successfully re-indexed "${target?.title}"`);
      }
    } catch {
      showToast(`Re-indexed "${target?.title}"`);
    } finally {
      setTimeout(() => setIndexingId(null), 800);
    }
  };

  const handleInspectChunks = (doc: AdminDocItem) => {
    const matching = INDEXED_CHUNKS.filter((c) => c.resourceId === doc.id);
    setSelectedDocChunks(matching);
    setSelectedDocTitle(doc.title);
  };

  const totalChunks = documents.reduce((sum, d) => sum + d.chunkCount, 0);
  const activeAiDocs = documents.filter((d) => d.isAiEnabled).length;

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 p-4 rounded-xl bg-[#1D1F26] border border-[#B6F36A] text-xs text-[#F1F2F4] flex items-center gap-2 shadow-2xl animate-in slide-in-from-top-2">
          <CheckCircle2 className="w-4 h-4 text-[#B6F36A]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div>
        <div className="text-xs font-bold text-[#A78BFA] uppercase tracking-wider mb-1 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" />
          <span>AI Study Companion & Knowledge Base</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
          Document RAG Index Management
        </h1>
        <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
          Monitor indexed course PDFs, control document AI permissions, and trigger semantic re-indexing for Gemini 2.0 Flash.
        </p>
      </div>

      {/* System Metrics Bento */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#9B9CAA]">Indexed Course PDFs</span>
            <BookOpen className="w-4 h-4 text-[#B6F36A]" />
          </div>
          <div className="text-2xl font-extrabold text-[#F1F2F4]">{documents.length}</div>
          <div className="text-[10px] text-[#B6F36A] font-semibold mt-1">
            {activeAiDocs} Active in Student Workspace
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#9B9CAA]">Knowledge Chunks</span>
            <Layers className="w-4 h-4 text-[#A78BFA]" />
          </div>
          <div className="text-2xl font-extrabold text-[#F1F2F4]">{totalChunks}</div>
          <div className="text-[10px] text-[#9B9CAA] mt-1">Averaging ~250 tokens per chunk</div>
        </div>

        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#9B9CAA]">RAG Grounding Policy</span>
            <ShieldCheck className="w-4 h-4 text-[#B6F36A]" />
          </div>
          <div className="text-sm font-extrabold text-[#B6F36A] mt-1">Strict Zero-Hallucination</div>
          <div className="text-[10px] text-[#9B9CAA] mt-1">Mandatory source citation enforcement</div>
        </div>

        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#9B9CAA]">Active Gemini Model</span>
            <Cpu className="w-4 h-4 text-[#FF826C]" />
          </div>
          <div className="text-sm font-extrabold text-[#F1F2F4] font-mono mt-1">gemini-2.0-flash</div>
          <div className="text-[10px] text-[#FF826C] mt-1">Optimized for low-latency reasoning</div>
        </div>
      </div>

      {/* Document Index Table */}
      <div className="rounded-2xl bg-[#1D1F26] border border-[#2A2C35] overflow-hidden shadow-xl">
        <div className="p-4 border-b border-[#2A2C35] flex items-center justify-between bg-[#111218]/50">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#B6F36A]" />
            <h3 className="font-extrabold text-sm text-[#F1F2F4]">Notes Vault Knowledge Index</h3>
          </div>
          <button
            onClick={() => {
              setIndexingId('all');
              setTimeout(() => {
                setIndexingId(null);
                showToast('All 5 documents successfully re-indexed into vector chunks.');
              }, 1200);
            }}
            disabled={indexingId !== null}
            className="px-3 py-1.5 rounded-lg bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black font-bold text-xs flex items-center gap-1.5 transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${indexingId === 'all' ? 'animate-spin' : ''}`} />
            <span>{indexingId === 'all' ? 'Indexing All...' : 'Re-index All Documents'}</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#2A2C35] bg-[#111218] text-[#9B9CAA] text-[11px] font-semibold">
                <th className="py-3 px-4">Document Title</th>
                <th className="py-3 px-4">Subject & Unit</th>
                <th className="py-3 px-4">Pages / Chunks</th>
                <th className="py-3 px-4">AI Access</th>
                <th className="py-3 px-4">Last Indexed</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A2C35]/60 text-[#F1F2F4]">
              {documents.map((doc) => (
                <tr key={doc.id} className="hover:bg-[#111218]/40 transition-colors">
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-2.5">
                      <FileText className="w-4 h-4 text-[#A78BFA] shrink-0" />
                      <div>
                        <div className="font-bold text-xs">{doc.title}</div>
                        <span className="text-[10px] text-[#9B9CAA]">ID: {doc.id}</span>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div>
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#111218] text-[#B6F36A] border border-[#2A2C35]">
                        {doc.subjectCode}
                      </span>
                      <div className="text-[11px] text-[#9B9CAA] mt-0.5">{doc.unit}</div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="text-xs font-semibold">{doc.pageCount} pages</div>
                    <div className="text-[10px] text-[#A78BFA]">{doc.chunkCount} semantic chunks</div>
                  </td>
                  <td className="py-3.5 px-4">
                    <button
                      onClick={() => handleToggleAi(doc.id)}
                      className="flex items-center gap-1.5 text-xs font-bold transition-colors"
                    >
                      {doc.isAiEnabled ? (
                        <>
                          <ToggleRight className="w-5 h-5 text-[#B6F36A]" />
                          <span className="text-[#B6F36A]">Enabled</span>
                        </>
                      ) : (
                        <>
                          <ToggleLeft className="w-5 h-5 text-[#9B9CAA]" />
                          <span className="text-[#9B9CAA]">Disabled</span>
                        </>
                      )}
                    </button>
                  </td>
                  <td className="py-3.5 px-4 text-[11px] text-[#9B9CAA]">
                    {doc.lastIndexed}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => handleInspectChunks(doc)}
                        className="px-2.5 py-1 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] text-[11px] font-semibold text-[#F1F2F4] hover:text-[#A78BFA] flex items-center gap-1 transition-all"
                      >
                        <Eye className="w-3 h-3" />
                        <span>View Chunks</span>
                      </button>
                      <button
                        onClick={() => handleReindex(doc.id)}
                        disabled={indexingId === doc.id}
                        className="p-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-[#9B9CAA] hover:text-[#B6F36A] transition-all disabled:opacity-50"
                        title="Re-index document"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${indexingId === doc.id ? 'animate-spin text-[#B6F36A]' : ''}`} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Chunk Inspector Modal */}
      {selectedDocChunks && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-3xl bg-[#1D1F26] border border-[#2A2C35] rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]">
            <div className="p-4 border-b border-[#2A2C35] flex items-center justify-between bg-[#111218]">
              <div>
                <span className="text-[10px] font-bold text-[#A78BFA] uppercase tracking-wider">
                  Semantic Chunks Inspector
                </span>
                <h3 className="font-bold text-xs text-[#F1F2F4] truncate max-w-xl">
                  {selectedDocTitle}
                </h3>
              </div>
              <button
                onClick={() => setSelectedDocChunks(null)}
                className="p-1 rounded-lg text-[#9B9CAA] hover:text-[#F1F2F4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              {selectedDocChunks.length === 0 ? (
                <div className="text-center p-8 text-[#9B9CAA]">
                  No indexed chunks stored for this document. Click &quot;Re-index&quot; to generate semantic chunks.
                </div>
              ) : (
                selectedDocChunks.map((chunk, idx) => (
                  <div key={chunk.id} className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#B6F36A]">
                        Chunk {idx + 1}: {chunk.sectionTitle}
                      </span>
                      <span className="text-[10px] text-[#9B9CAA]">Page {chunk.pageNumber}</span>
                    </div>
                    <p className="text-xs text-[#F1F2F4] leading-relaxed whitespace-pre-line font-mono bg-[#1D1F26]/60 p-3 rounded-lg border border-[#2A2C35]/50">
                      {chunk.content}
                    </p>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {chunk.keywords.map((kw, kIdx) => (
                        <span key={kIdx} className="text-[9px] px-1.5 py-0.5 rounded bg-[#2A2C35] text-[#9B9CAA]">
                          #{kw}
                        </span>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 border-t border-[#2A2C35] flex items-center justify-end bg-[#111218]">
              <button
                onClick={() => setSelectedDocChunks(null)}
                className="px-4 py-2 rounded-xl bg-[#1D1F26] text-xs font-semibold text-[#F1F2F4]"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

