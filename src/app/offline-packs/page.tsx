'use client';

import React, { useState } from 'react';
import {
  Download,
  CheckCircle2,
  FileArchive,
  ArrowRight,
  ShieldCheck,
  FileText,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { DEMO_SUBJECTS } from '@/lib/demo-data';

interface PackItem {
  id: string;
  title: string;
  subject: string;
  code: string;
  version: string;
  size: string;
  itemsCount: number;
  description: string;
  documents: string[];
}

const OFFLINE_PACKS: PackItem[] = [
  {
    id: 'pack-1',
    title: 'Financial Accounting Complete Mid-Term Survival Bundle',
    subject: 'Financial Accounting',
    code: 'BBA101',
    version: 'v2.4 (Updated Nov 2026)',
    size: '14.8 MB',
    itemsCount: 6,
    description: 'Unit 1 & 2 slides, Journal Entry rules, 3 Trial Balance adjustment worksheets, and 2024 Autumn Past Paper with solutions.',
    documents: [
      'Unit 1 — Dual Aspect Principle & Journalizing Rules.pdf',
      'Unit 2 — Ledger Posting & Trial Balance Balancing.pdf',
      'High-Yield Adjustments Cheat Sheet.pdf',
      'Autumn 2024 Mid-Term Past Paper with Marking Rubrics.pdf',
    ],
  },
  {
    id: 'pack-2',
    title: 'Business Mathematics & Statistics Formulas & Proofs Pack',
    subject: 'Business Mathematics & Statistics',
    code: 'BBA102',
    version: 'v1.8 (Updated Nov 2026)',
    size: '8.2 MB',
    itemsCount: 4,
    description: 'Complete formulas for Business Calculus, optimization criteria, and time value of money financial math tables.',
    documents: [
      'Financial Math Complete Formula Guide.pdf',
      'Calculus Extremes & Marginal Revenue Reference.pdf',
    ],
  },
  {
    id: 'pack-3',
    title: 'Cultural Anthropology Core Reading & Case Studies',
    subject: 'Cultural Anthropology in Management',
    code: 'BBA103',
    version: 'v1.2 (Updated Oct 2026)',
    size: '11.5 MB',
    itemsCount: 5,
    description: 'Ethnography methods handbook, consumer culture readings, and 3 high-scoring BBA case analyses.',
    documents: [
      'Ethnographic Research in South Indian Retail.pdf',
      'Geertz Framework in Marketing Strategy.pdf',
    ],
  },
];

export default function OfflinePacksPage() {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState(0);

  const handleDownload = (id: string) => {
    setDownloadingId(id);
    setDownloadProgress(0);

    const interval = setInterval(() => {
      setDownloadProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setTimeout(() => {
            setDownloadingId(null);
            alert('ZIP Archive download verified and authorized for offline study.');
          }, 300);
          return 100;
        }
        return prev + 25;
      });
    }, 200);
  };

  return (
    <PageShell>
      <div className="space-y-6">
        <div>
          <div className="text-xs font-bold text-[#4ADE80] uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" />
            <span>Curated Offline Bundles</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
            Offline Study Packs
          </h1>
          <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
            Download authorized subject collections as bundled ZIP archives for offline study during travel or poor internet connectivity.
          </p>
        </div>

        {/* Permissions notice */}
        <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs text-[#9B9CAA] flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#B6F36A] shrink-0" />
          <span>
            Content Permissions Notice: Downloaded materials remain subject to institutional distribution permissions. Do not re-distribute copyrighted faculty slides outside TAPMI.
          </span>
        </div>

        {/* Packs Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {OFFLINE_PACKS.map((pack) => {
            const isDownloading = downloadingId === pack.id;

            return (
              <div
                key={pack.id}
                className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#3A3C45] transition-all flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#111218] text-[#B6F36A] border border-[#2A2C35]">
                      {pack.code}
                    </span>
                    <span className="text-[10px] text-[#9B9CAA]">{pack.version}</span>
                  </div>

                  <h3 className="text-base font-bold text-[#F1F2F4] mb-2 leading-snug">
                    {pack.title}
                  </h3>
                  <p className="text-xs text-[#9B9CAA] mb-4 leading-relaxed">
                    {pack.description}
                  </p>

                  {/* Included Docs List */}
                  <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] space-y-1.5 mb-2">
                    <div className="text-[10px] font-bold text-[#9B9CAA] uppercase tracking-wider">
                      Included Documents ({pack.itemsCount})
                    </div>
                    {pack.documents.map((doc, idx) => (
                      <div
                        key={idx}
                        className="text-[11px] text-[#F1F2F4] flex items-center gap-1.5 truncate"
                      >
                        <FileText className="w-3 h-3 text-[#B6F36A] shrink-0" />
                        <span className="truncate">{doc}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#2A2C35] space-y-2">
                  <div className="flex justify-between items-center text-[11px] text-[#9B9CAA]">
                    <span>Bundle Size: {pack.size}</span>
                    <span>Ready for ZIP packaging</span>
                  </div>

                  {isDownloading ? (
                    <div className="space-y-1.5">
                      <div className="w-full h-2 bg-[#111218] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#B6F36A] rounded-full transition-all duration-200"
                          style={{ width: `${downloadProgress}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-center text-[#B6F36A] font-semibold">
                        Packaging ZIP: {downloadProgress}%
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleDownload(pack.id)}
                      className="w-full py-2.5 rounded-xl bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-sm"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Offline ZIP</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </PageShell>
  );
}

