'use client';

import React from 'react';
import {
  ScrollText,
  ShieldCheck,
  Clock,
  User,
  Filter,
} from 'lucide-react';

const AUDIT_LOGS = [
  {
    id: 'log-1',
    admin: 'Prof. Vikram Rao',
    action: 'BOOTSTRAP_INITIAL_ADMIN',
    entityType: 'profiles',
    entityId: 'a0000000-0000-0000-0000-000000000001',
    ip: '10.14.22.81 (TAPMI Campus LAN)',
    timestamp: 'Nov 9, 2026, 15:50:12',
    details: 'Initial administrator privileged role verified through secure bootstrap script.',
  },
  {
    id: 'log-2',
    admin: 'Prof. Vikram Rao',
    action: 'APPROVE_STUDENT_ACCESS',
    entityType: 'student_approvals',
    entityId: 'u-aditya-bba26',
    ip: '10.14.22.81',
    timestamp: 'Nov 9, 2026, 15:55:40',
    details: 'Verified TAPMI BBA enrolment ID card. Granted active student permissions.',
  },
  {
    id: 'log-3',
    admin: 'Prof. Vikram Rao',
    action: 'SEED_BATTLE_QUESTIONS',
    entityType: 'question_bank',
    entityId: 'accounting-journal-entries',
    ip: '10.14.22.81',
    timestamp: 'Nov 9, 2026, 16:01:22',
    details: 'Validated 10 Medium Accounting MCQs for signature 1v1 Battle Arena.',
  },
  {
    id: 'log-4',
    admin: 'Prof. Vikram Rao',
    action: 'PUBLISH_RESCUE_PACK',
    entityType: 'rescue_kits',
    entityId: '55555555-0000-0000-0000-000000000001',
    ip: '10.14.22.81',
    timestamp: 'Nov 9, 2026, 16:15:00',
    details: 'Published Accounting Midnight Rescue Pack with top 5 journal entry traps.',
  },
];

export default function AdminAuditLogsPage() {
  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-bold text-[#FF826C] uppercase tracking-wider mb-1 flex items-center gap-1.5">
          <ScrollText className="w-3.5 h-3.5" />
          <span>Security Compliance & Governance</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
          Admin Audit Logs
        </h1>
        <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
          Immutable records of privileged mutations, student approvals, role updates, and content publications.
        </p>
      </div>

      <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-between text-xs text-[#9B9CAA]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#4ADE80]" />
          <span>Zero-Trust Verification: Every admin route mutation is logged with administrator ID and client IP.</span>
        </div>
        <span className="text-[10px] text-[#A78BFA] font-bold">Read-Only Audit Trail</span>
      </div>

      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#2A2C35] text-[10px] text-[#9B9CAA] uppercase tracking-wider">
                <th className="pb-3 px-3">Timestamp</th>
                <th className="pb-3 px-3">Action</th>
                <th className="pb-3 px-3">Administrator</th>
                <th className="pb-3 px-3">IP Address</th>
                <th className="pb-3 px-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A2C35]/60 font-mono text-[11px]">
              {AUDIT_LOGS.map((log) => (
                <tr key={log.id} className="hover:bg-[#111218]/50">
                  <td className="py-3 px-3 text-[#9B9CAA] whitespace-nowrap">{log.timestamp}</td>
                  <td className="py-3 px-3">
                    <span className="font-bold text-[#B6F36A] px-2 py-0.5 rounded bg-[#111218] border border-[#2A2C35]">
                      {log.action}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-[#F1F2F4] font-sans font-semibold">
                    {log.admin}
                  </td>
                  <td className="py-3 px-3 text-[#9B9CAA]">{log.ip}</td>
                  <td className="py-3 px-3 font-sans text-xs text-[#9B9CAA] max-w-md">
                    {log.details}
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

