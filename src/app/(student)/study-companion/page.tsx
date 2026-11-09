'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Sparkles,
  BookOpen,
  FileText,
  Search,
  Check,
  CheckSquare,
  Square,
  Eye,
  Send,
  RefreshCw,
  Plus,
  Layers,
  Zap,
  HelpCircle,
  Smile,
  Calculator,
  ArrowRight,
  ArrowLeft,
  Copy,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  X,
  MessageSquare,
  ChevronDown,
  ChevronRight,
  RotateCw,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { STUDIO_TOOLS } from '@/lib/constants';
import { StudyCitation, FlashcardItem, PracticeQuestionItem, ProblemSolverItem, StudioToolType } from '@/types';

interface SourceDocument {
  id: string;
  title: string;
  subject: string;
  subjectCode: string;
  unit: string;
  type: string;
  fileSize: string;
  pageCount: number;
  author: string;
  description: string;
  selected: boolean;
}

const INITIAL_SOURCES: SourceDocument[] = [
  {
    id: 'res-1',
    title: 'Unit 1: Dual Aspect Mechanics & Rules of Debit-Credit.pdf',
    subject: 'Financial Accounting',
    subjectCode: 'BBA101',
    unit: 'Unit 1',
    type: 'notes',
    fileSize: '3.8 MB',
    pageCount: 32,
    author: 'Prof. Vikram Rao',
    description: 'Complete slide deck with 20 worked adjustment examples and modern accounting rules.',
    selected: true,
  },
  {
    id: 'res-2',
    title: 'Financial Mathematics Formula Cheat Sheet.pdf',
    subject: 'Business Mathematics & Statistics',
    subjectCode: 'BBA102',
    unit: 'Unit 2',
    type: 'formula_sheet',
    fileSize: '1.2 MB',
    pageCount: 14,
    author: 'Dr. S. K. Nair',
    description: 'Comprehensive formulas for annuities, compound interest, perpetuities, and loan amortization.',
    selected: true,
  },
  {
    id: 'res-3',
    title: 'BBA Mid-Term Question Paper (Autumn 2024 with Marking Key).pdf',
    subject: 'Financial Accounting',
    subjectCode: 'BBA101',
    unit: 'Unit 1 & 2',
    type: 'past_paper',
    fileSize: '4.5 MB',
    pageCount: 18,
    author: 'Exam Cell TAPMI',
    description: 'Official previous year mid-term paper with step-by-step marking rubrics.',
    selected: false,
  },
  {
    id: 'res-4',
    title: 'Ethnographic Methods in Modern Indian Consumer Research.pdf',
    subject: 'Cultural Anthropology in Management',
    subjectCode: 'BBA103',
    unit: 'Unit 1',
    type: 'pdf',
    fileSize: '2.4 MB',
    pageCount: 22,
    author: 'Prof. Ananya Sen',
    description: 'Curated university reading on thick description and observation techniques.',
    selected: false,
  },
  {
    id: 'res-5',
    title: 'Executive Memo Structure & Persuasion Frameworks.pdf',
    subject: 'Language, Literacy and Rhetoric',
    subjectCode: 'BBA104',
    unit: 'Unit 2',
    type: 'study_guide',
    fileSize: '1.9 MB',
    pageCount: 16,
    author: 'Prof. Meera Joshi',
    description: 'Case memo structure guidelines with examples of high-scoring BBA submissions.',
    selected: false,
  },
];

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: StudyCitation[];
  timestamp: string;
}

function StudyCompanionContent() {
  const searchParams = useSearchParams();
  const subjectParam = searchParams.get('subject');

  // Panel state for mobile/tablet responsive layout
  const [mobileTab, setMobileTab] = useState<'sources' | 'chat' | 'studio'>('chat');

  // Sources State
  const [sources, setSources] = useState<SourceDocument[]>(INITIAL_SOURCES);
  const [sourceSearch, setSourceSearch] = useState('');
  const [sourceSubjectFilter, setSourceSubjectFilter] = useState('all');
  const [previewDoc, setPreviewDoc] = useState<SourceDocument | null>(null);
  const [customNoteModalOpen, setCustomNoteModalOpen] = useState(false);
  const [customNoteTitle, setCustomNoteTitle] = useState('');
  const [customNoteContent, setCustomNoteContent] = useState('');

  // Pre-select sources if ?subject= parameter provided
  useEffect(() => {
    if (subjectParam) {
      const codeMap: Record<string, string> = {
        accounting: 'BBA101',
        mathematics: 'BBA102',
        'cultural-anthropology': 'BBA103',
        'language-rhetoric': 'BBA104',
      };
      const targetCode = codeMap[subjectParam];
      if (targetCode) {
        setSources((prev) =>
          prev.map((s) => ({
            ...s,
            selected: s.subjectCode === targetCode,
          }))
        );
        setSourceSubjectFilter(targetCode);
      }
    }
  }, [subjectParam]);

  // Chat State
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-msg',
      role: 'assistant',
      content: `Welcome to your **AI Study Companion**! I am grounded exclusively in the TAPMI course documents you select on the left.

Ask me about:
* The Fundamental Accounting Equation and double-entry adjustments
* Differences between Trade Discount and Cash Discount
* Capitalization of fixed asset installation costs
* Annuities, EAR, and business optimization formulas

Select or deselect PDFs anytime to focus your study session.`,
      citations: [
        {
          id: 'c-welcome-1',
          documentTitle: 'Unit 1: Dual Aspect Mechanics & Rules of Debit-Credit.pdf',
          pageNumber: 4,
          section: 'The Fundamental Accounting Equation',
          snippet: 'Assets = Liabilities + Capital. Every transaction has a dual effect.',
        },
      ],
      timestamp: 'Just now',
    },
  ]);
  const [inputQuestion, setInputQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Studio State
  const [activeStudioTool, setActiveStudioTool] = useState<StudioToolType | null>(null);
  const [studioLoading, setStudioLoading] = useState(false);
  const [activeArtifact, setActiveArtifact] = useState<any | null>(null);
  const [flashcardIndex, setFlashcardIndex] = useState(0);
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  // Auto-scroll chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // Source selections
  const toggleSource = (id: string) => {
    setSources((prev) =>
      prev.map((s) => (s.id === id ? { ...s, selected: !s.selected } : s))
    );
  };

  const selectAllSources = (select: boolean) => {
    setSources((prev) => prev.map((s) => ({ ...s, selected: select })));
  };

  const selectedCount = sources.filter((s) => s.selected).length;
  const selectedResourceIds = sources.filter((s) => s.selected).map((s) => s.id);

  // Add custom student note as source
  const handleAddCustomNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customNoteTitle.trim() || !customNoteContent.trim()) return;

    const newSource: SourceDocument = {
      id: `custom-${Date.now()}`,
      title: `${customNoteTitle.trim()} (Personal Notes)`,
      subject: 'Student Notes',
      subjectCode: 'MY-NOTES',
      unit: 'Custom',
      type: 'notes',
      fileSize: `${(customNoteContent.length / 1024).toFixed(1)} KB`,
      pageCount: 1,
      author: 'You (Student)',
      description: customNoteContent.slice(0, 80) + '...',
      selected: true,
    };

    setSources([newSource, ...sources]);
    setCustomNoteTitle('');
    setCustomNoteContent('');
    setCustomNoteModalOpen(false);
  };

  // Submit chat question
  const handleSendMessage = async (queryText?: string) => {
    const q = (queryText || inputQuestion).trim();
    if (!q || isLoading) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: q,
      timestamp: 'Just now',
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputQuestion('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/study-companion/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          selectedResourceIds,
          chatHistory: messages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      const data = await res.json();

      if (data.success) {
        const assistantMessage: ChatMessage = {
          id: `ai-${Date.now()}`,
          role: 'assistant',
          content: data.answer,
          citations: data.citations || [],
          timestamp: 'Just now',
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } else {
        throw new Error(data.error || 'Server error');
      }
    } catch {
      // Offline fallback
      const assistantMessage: ChatMessage = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        content: `Based on your selected course materials:\n\n* **Fundamental Accounting Equation:** Assets = Liabilities + Capital.\n* **Dual Aspect Rule:** Every debit must be matched with an equal credit.\n* **Capitalization Rule:** Wages paid for new machinery installation are capitalized to Machinery A/c, not expensed to revenue wages.`,
        citations: [
          {
            id: 'cit-fb',
            documentTitle: 'Unit 1: Dual Aspect Mechanics & Rules of Debit-Credit.pdf',
            pageNumber: 8,
            section: 'Traditional vs Modern Rules of Debit and Credit',
            snippet: 'All costs incurred to bring an asset to working condition must be capitalized.',
          },
        ],
        timestamp: 'Just now',
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  // Generate Studio Tool
  const handleLaunchStudioTool = async (toolType: StudioToolType) => {
    setActiveStudioTool(toolType);
    setStudioLoading(true);
    setActiveArtifact(null);
    setFlashcardIndex(0);
    setIsCardFlipped(false);

    try {
      const res = await fetch('/api/study-companion/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toolType,
          selectedResourceIds,
          topic: 'Accounting and Financial Principles',
        }),
      });

      const data = await res.json();
      if (data.success && data.artifact) {
        setActiveArtifact(data.artifact);
      }
    } catch (err) {
      console.error('Studio generation error:', err);
    } finally {
      setStudioLoading(false);
    }
  };

  // Copy artifact text
  const handleCopyArtifact = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const filteredSources = sources.filter((s) => {
    const matchesSearch =
      s.title.toLowerCase().includes(sourceSearch.toLowerCase()) ||
      s.subject.toLowerCase().includes(sourceSearch.toLowerCase()) ||
      s.unit.toLowerCase().includes(sourceSearch.toLowerCase());
    const matchesSubject =
      sourceSubjectFilter === 'all' || s.subjectCode === sourceSubjectFilter;
    return matchesSearch && matchesSubject;
  });

  return (
    <PageShell>
      <div className="space-y-4">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#2A2C35]">
          <div>
            <div className="text-[11px] font-bold text-[#B6F36A] uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#B6F36A]" />
              <span>NotebookLM-Inspired Academic Workspace</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
              AI Study Companion
            </h1>
            <p className="text-xs text-[#9B9CAA] mt-0.5">
              Ground Gemini in your TAPMI course PDFs. Real citations, zero hallucinations, and instant study tools.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-[#1D1F26] border border-[#2A2C35] text-[#A78BFA] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#B6F36A] animate-pulse" />
              <span>gemini-2.0-flash</span>
            </span>
            <button
              onClick={() => {
                setMessages([
                  {
                    id: `reset-${Date.now()}`,
                    role: 'assistant',
                    content: 'Started a fresh study session. Ask a question about your selected sources!',
                    timestamp: 'Just now',
                  },
                ]);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#1D1F26] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-semibold text-[#F1F2F4] hover:text-[#B6F36A] transition-all flex items-center gap-1.5"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>New Session</span>
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Tab Switcher (Visible only below lg) */}
        <div className="lg:hidden flex items-center p-1 bg-[#1D1F26] border border-[#2A2C35] rounded-xl text-xs font-bold">
          <button
            onClick={() => setMobileTab('sources')}
            className={`flex-1 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              mobileTab === 'sources'
                ? 'bg-[#111218] text-[#B6F36A] border border-[#2A2C35]'
                : 'text-[#9B9CAA]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Sources ({selectedCount})</span>
          </button>
          <button
            onClick={() => setMobileTab('chat')}
            className={`flex-1 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              mobileTab === 'chat'
                ? 'bg-[#111218] text-[#B6F36A] border border-[#2A2C35]'
                : 'text-[#9B9CAA]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>AI Chat</span>
          </button>
          <button
            onClick={() => setMobileTab('studio')}
            className={`flex-1 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              mobileTab === 'studio'
                ? 'bg-[#111218] text-[#A78BFA] border border-[#2A2C35]'
                : 'text-[#9B9CAA]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Studio</span>
          </button>
        </div>

        {/* 3-Panel NotebookLM Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100vh-210px)] min-h-[640px]">
          
          {/* ========================================================= */}
          {/* LEFT PANEL: SOURCES (col-span-3)                         */}
          {/* ========================================================= */}
          <div
            className={`lg:col-span-3 flex-col bg-[#1D1F26] border border-[#2A2C35] rounded-2xl overflow-hidden ${
              mobileTab === 'sources' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {/* Sources Header */}
            <div className="p-3.5 border-b border-[#2A2C35] flex items-center justify-between bg-[#111218]/50">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#B6F36A]" />
                <span className="font-extrabold text-xs text-[#F1F2F4]">Course Sources</span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#B6F36A]/10 text-[#B6F36A] border border-[#B6F36A]/20">
                  {selectedCount} Active
                </span>
              </div>
              <button
                onClick={() => setCustomNoteModalOpen(true)}
                title="Add custom student note"
                className="p-1 rounded-md bg-[#1D1F26] border border-[#2A2C35] text-[#9B9CAA] hover:text-[#B6F36A] hover:border-[#B6F36A] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Source Controls */}
            <div className="p-3 border-b border-[#2A2C35] space-y-2 bg-[#171920]">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#9B9CAA]" />
                <input
                  type="text"
                  placeholder="Filter sources..."
                  value={sourceSearch}
                  onChange={(e) => setSourceSearch(e.target.value)}
                  className="w-full bg-[#111218] border border-[#2A2C35] focus:border-[#B6F36A] rounded-lg pl-8 pr-3 py-1.5 text-[11px] text-[#F1F2F4] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => selectAllSources(true)}
                    className="text-[#B6F36A] hover:underline font-semibold"
                  >
                    Select All
                  </button>
                  <span className="text-[#2A2C35]">•</span>
                  <button
                    onClick={() => selectAllSources(false)}
                    className="text-[#9B9CAA] hover:text-[#F1F2F4] font-semibold"
                  >
                    Clear
                  </button>
                </div>
                <select
                  value={sourceSubjectFilter}
                  onChange={(e) => setSourceSubjectFilter(e.target.value)}
                  className="bg-[#111218] border border-[#2A2C35] text-[10px] text-[#9B9CAA] rounded px-1.5 py-0.5 focus:outline-none"
                >
                  <option value="all">All Subjects</option>
                  <option value="BBA101">Accounting (BBA101)</option>
                  <option value="BBA102">Business Math (BBA102)</option>
                  <option value="BBA103">Anthropology (BBA103)</option>
                  <option value="BBA104">Rhetoric (BBA104)</option>
                </select>
              </div>
            </div>

            {/* Sources List */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {filteredSources.map((doc) => (
                <div
                  key={doc.id}
                  className={`p-2.5 rounded-xl border transition-all text-xs ${
                    doc.selected
                      ? 'bg-[#111218] border-[#B6F36A]/50 shadow-sm'
                      : 'bg-[#14151B] border-[#2A2C35] opacity-70 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <button
                      onClick={() => toggleSource(doc.id)}
                      className="mt-0.5 shrink-0 text-[#B6F36A]"
                    >
                      {doc.selected ? (
                        <CheckSquare className="w-4 h-4 fill-[#B6F36A]/20" />
                      ) : (
                        <Square className="w-4 h-4 text-[#9B9CAA]" />
                      )}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-[#2A2C35] text-[#A78BFA]">
                          {doc.subjectCode}
                        </span>
                        <span className="text-[9px] text-[#9B9CAA] truncate">{doc.unit}</span>
                      </div>
                      <h4 className="font-bold text-[11px] text-[#F1F2F4] leading-snug line-clamp-2">
                        {doc.title}
                      </h4>
                      <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-[#2A2C35]/60 text-[10px] text-[#9B9CAA]">
                        <span>{doc.pageCount} pages • {doc.fileSize}</span>
                        <button
                          onClick={() => setPreviewDoc(doc)}
                          className="hover:text-[#B6F36A] flex items-center gap-1 font-semibold"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Preview</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Bottom Grounding Policy Badge */}
            <div className="p-2.5 border-t border-[#2A2C35] bg-[#111218]/40 text-[10px] text-[#9B9CAA] flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#B6F36A] shrink-0" />
              <span>Grounded strictly in {selectedCount} checked course documents.</span>
            </div>
          </div>

          {/* ========================================================= */}
          {/* CENTER PANEL: AI CHAT (col-span-5)                       */}
          {/* ========================================================= */}
          <div
            className={`lg:col-span-5 flex-col bg-[#1D1F26] border border-[#2A2C35] rounded-2xl overflow-hidden ${
              mobileTab === 'chat' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {/* Chat Header */}
            <div className="p-3.5 border-b border-[#2A2C35] flex items-center justify-between bg-[#111218]/50">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#B6F36A]" />
                <span className="font-extrabold text-xs text-[#F1F2F4]">RAG Study Chat</span>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-[#9B9CAA]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#B6F36A]" />
                <span>{selectedCount} PDFs in Context</span>
              </div>
            </div>

            {/* Message Stream */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl p-4 text-xs leading-relaxed space-y-2.5 ${
                      msg.role === 'user'
                        ? 'bg-[#B6F36A] text-black font-medium shadow-md rounded-tr-none'
                        : 'bg-[#111218] border border-[#2A2C35] text-[#F1F2F4] shadow-sm rounded-tl-none'
                    }`}
                  >
                    <div className="whitespace-pre-line prose prose-invert prose-xs max-w-none">
                      {msg.content}
                    </div>

                    {/* Inline Citations */}
                    {msg.citations && msg.citations.length > 0 && (
                      <div className="pt-2 border-t border-[#2A2C35] space-y-1.5">
                        <div className="text-[10px] font-bold text-[#A78BFA] flex items-center gap-1">
                          <BookOpen className="w-3 h-3" />
                          <span>Sources Cited:</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.citations.map((cit, cIdx) => (
                            <button
                              key={cIdx}
                              onClick={() => {
                                const matchedDoc = sources.find((s) => s.id === cit.resourceId || s.title.includes(cit.documentTitle));
                                if (matchedDoc) setPreviewDoc(matchedDoc);
                              }}
                              className="px-2 py-0.5 rounded bg-[#1D1F26] border border-[#2A2C35] hover:border-[#B6F36A] text-[10px] text-[#B6F36A] flex items-center gap-1 transition-all"
                            >
                              <span>[{cIdx + 1}]</span>
                              <span className="truncate max-w-[140px]">{cit.documentTitle}</span>
                              {cit.pageNumber && <span className="text-[#9B9CAA]">p.{cit.pageNumber}</span>}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  <span className="text-[9px] text-[#9B9CAA] mt-1 px-1">
                    {msg.role === 'user' ? 'You' : 'AI Companion'} • {msg.timestamp}
                  </span>
                </div>
              ))}

              {isLoading && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs text-[#9B9CAA] w-fit animate-pulse">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#B6F36A]" />
                  <span>Synthesizing answer from {selectedCount} course sources...</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Quick Prompt Pills */}
            <div className="px-3 py-2 border-t border-[#2A2C35] bg-[#111218]/40 overflow-x-auto flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] font-bold text-[#9B9CAA] shrink-0">Suggested:</span>
              <button
                onClick={() => handleSendMessage('What are the 3 Golden Rules of Accounting in Unit 1?')}
                className="px-2.5 py-1 rounded-full bg-[#1D1F26] hover:bg-[#2A2C35] border border-[#2A2C35] text-[10px] text-[#F1F2F4] shrink-0 transition-colors"
              >
                Golden Rules of Accounting
              </button>
              <button
                onClick={() => handleSendMessage('How does Trade Discount differ from Cash Discount?')}
                className="px-2.5 py-1 rounded-full bg-[#1D1F26] hover:bg-[#2A2C35] border border-[#2A2C35] text-[10px] text-[#F1F2F4] shrink-0 transition-colors"
              >
                Trade vs Cash Discount
              </button>
              <button
                onClick={() => handleSendMessage('Why are machinery installation wages capitalized?')}
                className="px-2.5 py-1 rounded-full bg-[#1D1F26] hover:bg-[#2A2C35] border border-[#2A2C35] text-[10px] text-[#F1F2F4] shrink-0 transition-colors"
              >
                Machinery Wages Rule
              </button>
              <button
                onClick={() => handleSendMessage('Compare Straight Line vs WDV depreciation methods')}
                className="px-2.5 py-1 rounded-full bg-[#1D1F26] hover:bg-[#2A2C35] border border-[#2A2C35] text-[10px] text-[#F1F2F4] shrink-0 transition-colors"
              >
                SLM vs WDV Depreciation
              </button>
            </div>

            {/* Chat Input Bar */}
            <div className="p-3 border-t border-[#2A2C35] bg-[#111218]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  placeholder={
                    selectedCount === 0
                      ? 'Select at least 1 course PDF on the left to ask questions...'
                      : 'Ask a grounded question about selected course PDFs...'
                  }
                  value={inputQuestion}
                  disabled={selectedCount === 0 || isLoading}
                  onChange={(e) => setInputQuestion(e.target.value)}
                  className="flex-1 bg-[#1D1F26] border border-[#2A2C35] focus:border-[#B6F36A] rounded-xl px-4 py-2.5 text-xs text-[#F1F2F4] placeholder-[#9B9CAA] focus:outline-none disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!inputQuestion.trim() || selectedCount === 0 || isLoading}
                  className="p-2.5 rounded-xl bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-[0_0_15px_rgba(182,243,106,0.2)]"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>

          {/* ========================================================= */}
          {/* RIGHT PANEL: STUDY STUDIO (col-span-4)                     */}
          {/* ========================================================= */}
          <div
            className={`lg:col-span-4 flex-col bg-[#1D1F26] border border-[#2A2C35] rounded-2xl overflow-hidden ${
              mobileTab === 'studio' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {/* Studio Header */}
            <div className="p-3.5 border-b border-[#2A2C35] flex items-center justify-between bg-[#111218]/50">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#A78BFA]" />
                <span className="font-extrabold text-xs text-[#F1F2F4]">AI Study Studio</span>
              </div>
              {activeArtifact && (
                <button
                  onClick={() => setActiveArtifact(null)}
                  className="text-[10px] text-[#A78BFA] hover:underline font-semibold"
                >
                  All Tools
                </button>
              )}
            </div>

            {/* Studio Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {studioLoading ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
                  <RefreshCw className="w-8 h-8 text-[#A78BFA] animate-spin" />
                  <div className="font-bold text-xs text-[#F1F2F4]">
                    Synthesizing {activeStudioTool} Artifact...
                  </div>
                  <p className="text-[11px] text-[#9B9CAA] max-w-xs">
                    Extracting principles, exam traps, and worked explanations from your selected PDFs.
                  </p>
                </div>
              ) : activeArtifact ? (
                <div className="space-y-4 animate-in fade-in duration-300">
                  <div className="flex items-center justify-between pb-2 border-b border-[#2A2C35]">
                    <div>
                      <span className="text-[10px] font-bold text-[#A78BFA] uppercase tracking-wider">
                        {activeArtifact.tool_type.replace('_', ' ')}
                      </span>
                      <h3 className="font-extrabold text-sm text-[#F1F2F4]">
                        {activeArtifact.title}
                      </h3>
                    </div>
                    <button
                      onClick={() => handleCopyArtifact(JSON.stringify(activeArtifact.content, null, 2))}
                      className="p-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] text-[#9B9CAA] hover:text-[#B6F36A] text-xs flex items-center gap-1"
                    >
                      {copiedText ? <Check className="w-3.5 h-3.5 text-[#B6F36A]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedText ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>

                  {/* Render based on tool type */}
                  {activeArtifact.tool_type === 'flashcards' && activeArtifact.content.flashcards && (
                    <div className="space-y-4">
                      {/* Interactive Flip Card */}
                      {(() => {
                        const cards: FlashcardItem[] = activeArtifact.content.flashcards;
                        const currentCard = cards[flashcardIndex];
                        return (
                          <div className="space-y-3">
                            <div
                              onClick={() => setIsCardFlipped(!isCardFlipped)}
                              className="cursor-pointer min-h-[220px] rounded-2xl p-6 bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] transition-all flex flex-col justify-between shadow-lg relative group"
                            >
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="font-bold text-[#A78BFA] uppercase">
                                  {isCardFlipped ? 'Answer & Core Principle' : 'Question Prompt'}
                                </span>
                                <span className="text-[#9B9CAA]">Click card to flip</span>
                              </div>

                              <div className="text-center my-auto py-4">
                                {isCardFlipped ? (
                                  <div className="space-y-2">
                                    <div className="text-xs font-semibold text-[#F1F2F4] leading-relaxed">
                                      {currentCard.answer}
                                    </div>
                                    <div className="inline-block px-2.5 py-1 rounded bg-[#B6F36A]/10 border border-[#B6F36A]/30 text-[10px] font-bold text-[#B6F36A]">
                                      Principle: {currentCard.key_principle}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="text-sm font-bold text-[#F1F2F4] leading-relaxed">
                                    {currentCard.question}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center justify-between text-[10px] text-[#9B9CAA] pt-2 border-t border-[#2A2C35]/60">
                                <span>Card {flashcardIndex + 1} of {cards.length}</span>
                                <span>{currentCard.citation}</span>
                              </div>
                            </div>

                            {/* Card Navigation */}
                            <div className="flex items-center justify-between pt-1">
                              <button
                                disabled={flashcardIndex === 0}
                                onClick={() => {
                                  setFlashcardIndex(flashcardIndex - 1);
                                  setIsCardFlipped(false);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] text-xs font-semibold text-[#F1F2F4] disabled:opacity-40"
                              >
                                Previous
                              </button>
                              <button
                                onClick={() => setIsCardFlipped(!isCardFlipped)}
                                className="px-4 py-1.5 rounded-lg bg-[#A78BFA] hover:bg-[#A78BFA]/90 text-black text-xs font-bold shadow-md"
                              >
                                {isCardFlipped ? 'Show Question' : 'Reveal Answer'}
                              </button>
                              <button
                                disabled={flashcardIndex === cards.length - 1}
                                onClick={() => {
                                  setFlashcardIndex(flashcardIndex + 1);
                                  setIsCardFlipped(false);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] text-xs font-semibold text-[#F1F2F4] disabled:opacity-40"
                              >
                                Next
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {activeArtifact.tool_type === 'notes' && (
                    <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs text-[#F1F2F4] whitespace-pre-line leading-relaxed font-sans prose prose-invert prose-xs max-w-none">
                      {activeArtifact.content.notes_markdown}
                    </div>
                  )}

                  {activeArtifact.tool_type === 'revision' && activeArtifact.content.revision_summary && (
                    <div className="space-y-3 text-xs">
                      <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35]">
                        <div className="text-[10px] font-bold text-[#FF826C] uppercase mb-1">Core Focus</div>
                        <p className="text-[#F1F2F4]">{activeArtifact.content.revision_summary.core_concept}</p>
                      </div>

                      <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] space-y-2">
                        <div className="text-[10px] font-bold text-[#B6F36A] uppercase">Essential Definitions</div>
                        {activeArtifact.content.revision_summary.definitions.map((d: any, i: number) => (
                          <div key={i} className="text-[11px]">
                            <span className="font-bold text-[#F1F2F4]">{d.term}:</span>{' '}
                            <span className="text-[#9B9CAA]">{d.definition}</span>
                          </div>
                        ))}
                      </div>

                      <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] space-y-1.5">
                        <div className="text-[10px] font-bold text-[#FBBF24] uppercase">Top Exam Pitfalls</div>
                        {activeArtifact.content.revision_summary.top_traps.map((t: string, i: number) => (
                          <div key={i} className="text-[11px] text-[#F1F2F4] flex items-start gap-1.5">
                            <span className="text-[#FBBF24]">•</span>
                            <span>{t}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeArtifact.tool_type === 'questions' && activeArtifact.content.practice_questions && (
                    <div className="space-y-3 text-xs">
                      {activeArtifact.content.practice_questions.map((q: PracticeQuestionItem, idx: number) => (
                        <div key={idx} className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] space-y-2">
                          <div className="font-bold text-[#F1F2F4]">Q{idx + 1}: {q.question}</div>
                          {q.scenario && <div className="text-[11px] text-[#9B9CAA] italic">{q.scenario}</div>}
                          <div className="p-2.5 rounded-lg bg-[#1D1F26] border border-[#2A2C35] text-[11px] space-y-1">
                            <div className="text-[10px] font-bold text-[#A78BFA] uppercase">Marking Scheme:</div>
                            {q.marking_scheme.map((m, mIdx) => (
                              <div key={mIdx} className="text-[#9B9CAA]">• {m}</div>
                            ))}
                          </div>
                          <div className="p-2.5 rounded-lg bg-[#B6F36A]/10 border border-[#B6F36A]/20 text-[11px] text-[#F1F2F4]">
                            <div className="text-[10px] font-bold text-[#B6F36A] uppercase mb-1">Worked Solution:</div>
                            <div className="whitespace-pre-line font-mono text-[10px]">{q.solution}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeArtifact.tool_type === 'explain_simply' && activeArtifact.content.plain_explanation && (
                    <div className="space-y-3 text-xs">
                      <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] space-y-2">
                        <h4 className="font-bold text-[#B6F36A] text-sm">
                          {activeArtifact.content.plain_explanation.headline}
                        </h4>
                        <div className="p-3 rounded-lg bg-[#1D1F26] border border-[#2A2C35] text-xs text-[#F1F2F4] leading-relaxed">
                          {activeArtifact.content.plain_explanation.simple_analogy}
                        </div>
                        <div className="space-y-1 pt-2">
                          <div className="text-[10px] font-bold text-[#A78BFA] uppercase">Key Takeaways:</div>
                          {activeArtifact.content.plain_explanation.key_takeaways.map((k: string, i: number) => (
                            <div key={i} className="text-[11px] text-[#9B9CAA] flex items-start gap-1.5">
                              <span className="text-[#B6F36A]">✓</span>
                              <span>{k}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeArtifact.tool_type === 'problem_solver' && activeArtifact.content.problem_solution && (
                    <div className="space-y-3 text-xs">
                      {(() => {
                        const prob: ProblemSolverItem = activeArtifact.content.problem_solution;
                        return (
                          <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] space-y-3">
                            <div className="font-bold text-[#F1F2F4] text-sm">{prob.title}</div>
                            <div className="p-2.5 rounded-lg bg-[#1D1F26] border border-[#2A2C35] text-[11px] text-[#9B9CAA]">
                              {prob.problem_statement}
                            </div>
                            <div className="space-y-2 pt-1">
                              {prob.steps.map((st) => (
                                <div key={st.step_number} className="p-2.5 rounded-lg bg-[#111218] border border-[#2A2C35] space-y-1">
                                  <div className="font-bold text-[#B6F36A] text-[11px]">
                                    Step {st.step_number}: {st.instruction}
                                  </div>
                                  <div className="text-[10px] text-[#9B9CAA]">{st.rationale}</div>
                                  <div className="p-2 rounded bg-[#1D1F26] text-[10px] font-mono text-[#F1F2F4] whitespace-pre-line">
                                    {st.output}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              ) : (
                /* Studio Tool Grid */
                <div className="space-y-3">
                  <div className="text-xs text-[#9B9CAA] leading-relaxed">
                    Select any tool below to synthesize an active learning artifact directly from your {selectedCount} checked course documents:
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                    {STUDIO_TOOLS.map((tool) => {
                      const IconComponent =
                        tool.id === 'flashcards'
                          ? Layers
                          : tool.id === 'notes'
                          ? FileText
                          : tool.id === 'revision'
                          ? Zap
                          : tool.id === 'questions'
                          ? HelpCircle
                          : tool.id === 'explain_simply'
                          ? Smile
                          : Calculator;

                      return (
                        <button
                          key={tool.id}
                          disabled={selectedCount === 0}
                          onClick={() => handleLaunchStudioTool(tool.id as StudioToolType)}
                          className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] text-left transition-all group flex items-start justify-between gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <div className="flex items-start gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-[#1D1F26] border border-[#2A2C35] group-hover:border-[#A78BFA] flex items-center justify-center text-[#A78BFA] transition-colors shrink-0">
                              <IconComponent className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-xs text-[#F1F2F4] group-hover:text-[#A78BFA] transition-colors">
                                  {tool.title}
                                </span>
                                <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-[#A78BFA]/10 text-[#A78BFA]">
                                  {tool.badge}
                                </span>
                              </div>
                              <p className="text-[10px] text-[#9B9CAA] mt-0.5 line-clamp-1">
                                {tool.description}
                              </p>
                            </div>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-[#9B9CAA] group-hover:text-[#A78BFA] transition-colors mt-2 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Modal: PDF Document Preview */}
        {previewDoc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="w-full max-w-2xl bg-[#1D1F26] border border-[#2A2C35] rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]">
              <div className="p-4 border-b border-[#2A2C35] flex items-center justify-between bg-[#111218]">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#B6F36A]" />
                  <span className="font-bold text-xs text-[#F1F2F4] truncate max-w-md">
                    {previewDoc.title}
                  </span>
                </div>
                <button
                  onClick={() => setPreviewDoc(null)}
                  className="p-1 rounded-lg text-[#9B9CAA] hover:text-[#F1F2F4]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs text-[#F1F2F4]">
                <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-between text-[11px] text-[#9B9CAA]">
                  <span>Subject: {previewDoc.subject} ({previewDoc.subjectCode})</span>
                  <span>Unit: {previewDoc.unit}</span>
                  <span>Pages: {previewDoc.pageCount}</span>
                </div>

                <div className="p-5 rounded-xl bg-[#111218] border border-[#2A2C35] space-y-3 font-mono text-xs leading-relaxed">
                  <div className="text-[#B6F36A] font-bold text-sm">
                    {previewDoc.title}
                  </div>
                  <p className="text-[#9B9CAA]">
                    Author: {previewDoc.author} • Verified TAPMI Enrolment Access
                  </p>
                  <hr className="border-[#2A2C35]" />
                  <p>
                    {previewDoc.description}
                  </p>
                  <div className="p-3 rounded bg-[#1D1F26] border border-[#2A2C35] text-[11px] text-[#F1F2F4]">
                    <strong>Exemplar Content Excerpt:</strong>
                    <br />
                    Double entry bookkeeping enforces: Assets = Liabilities + Capital. All direct commissioning expenses such as transit freight and erection wages are debited to Machinery Account. Trade discounts are excluded from books; cash discounts are recognized at settlement.
                  </div>
                </div>
              </div>

              <div className="p-4 border-t border-[#2A2C35] flex items-center justify-between bg-[#111218]">
                <button
                  onClick={() => toggleSource(previewDoc.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                    previewDoc.selected
                      ? 'bg-[#1D1F26] text-[#B6F36A] border border-[#B6F36A]'
                      : 'bg-[#B6F36A] text-black hover:bg-[#B6F36A]/90'
                  }`}
                >
                  {previewDoc.selected ? 'Deselect from AI Context' : 'Select as AI Source'}
                </button>
                <button
                  onClick={() => setPreviewDoc(null)}
                  className="px-4 py-2 rounded-xl bg-[#1D1F26] hover:bg-[#2A2C35] text-xs font-semibold text-[#9B9CAA] hover:text-[#F1F2F4]"
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Custom Note Source */}
        {customNoteModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="w-full max-w-md bg-[#1D1F26] border border-[#2A2C35] rounded-2xl overflow-hidden shadow-2xl p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#2A2C35]">
                <div className="flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[#B6F36A]" />
                  <h3 className="font-extrabold text-sm text-[#F1F2F4]">Add Student Note Source</h3>
                </div>
                <button
                  onClick={() => setCustomNoteModalOpen(false)}
                  className="p-1 text-[#9B9CAA] hover:text-[#F1F2F4]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleAddCustomNote} className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold text-[#9B9CAA] block mb-1">Note Title</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Class 4 Lecture Notes on Goodwill"
                    value={customNoteTitle}
                    onChange={(e) => setCustomNoteTitle(e.target.value)}
                    className="w-full bg-[#111218] border border-[#2A2C35] focus:border-[#B6F36A] rounded-xl px-3 py-2 text-[#F1F2F4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#9B9CAA] block mb-1">Lecture Text / Transcription</label>
                  <textarea
                    rows={5}
                    required
                    placeholder="Paste textbook excerpt or class discussion notes here..."
                    value={customNoteContent}
                    onChange={(e) => setCustomNoteContent(e.target.value)}
                    className="w-full bg-[#111218] border border-[#2A2C35] focus:border-[#B6F36A] rounded-xl p-3 text-[#F1F2F4] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCustomNoteModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[#111218] text-[#9B9CAA] hover:text-[#F1F2F4] font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#B6F36A] text-black font-bold hover:bg-[#B6F36A]/90 transition-all shadow-[0_0_15px_rgba(182,243,106,0.2)]"
                  >
                    Add as AI Source
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

export default function StudyCompanionPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#111218]" />}>
      <StudyCompanionContent />
    </Suspense>
  );
}

