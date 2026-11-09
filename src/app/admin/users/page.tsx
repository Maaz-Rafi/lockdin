'use client';

import React, { useState } from 'react';
import {
  Users,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  KeyRound,
  Plus,
  Search,
  Filter,
} from 'lucide-react';
import { DEMO_PROFILE, DEMO_ADMIN_PROFILE } from '@/lib/demo-data';

export default function AdminUsersPage() {
  const [users, setUsers] = useState([
    {
      id: 'u1',
      name: 'Kabir Mehta',
      email: 'kabir.bba26@tapmi.edu.in',
      role: 'student',
      status: 'pending',
      joinedAt: 'Today',
    },
    {
      id: 'u2',
      name: 'Divya Nair',
      email: 'divya.nair@gmail.com',
      role: 'student',
      status: 'pending',
      joinedAt: 'Today',
    },
    {
      id: 'u3',
      name: 'Aditya Kashyap',
      email: 'student.bba26@tapmi.edu.in',
      role: 'student',
      status: 'approved',
      joinedAt: '2 days ago',
    },
    {
      id: 'u4',
      name: 'Prof. Vikram Rao',
      email: 'admin.lockdin@tapmi.edu.in',
      role: 'admin',
      status: 'approved',
      joinedAt: '1 week ago',
    },
  ]);

  const [invites, setInvites] = useState([
    { code: 'TAPMI-BBA-BATCH26', usesRemaining: 15, role: 'student', expires: 'Dec 31, 2026' },
  ]);

  const [newInviteCode, setNewInviteCode] = useState('');

  const handleApprove = (id: string) => {
    setUsers(users.map((u) => (u.id === id ? { ...u, status: 'approved' } : u)));
  };

  const handleToggleRole = (id: string) => {
    setUsers(
      users.map((u) => {
        if (u.id === id) {
          const nextRole = u.role === 'student' ? 'moderator' : u.role === 'moderator' ? 'admin' : 'student';
          return { ...u, role: nextRole };
        }
        return u;
      })
    );
  };

  const handleCreateInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newInviteCode.trim()) return;

    setInvites([
      { code: newInviteCode.toUpperCase(), usesRemaining: 10, role: 'student', expires: 'Dec 31, 2026' },
      ...invites,
    ]);
    setNewInviteCode('');
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-bold text-[#A78BFA] uppercase tracking-wider mb-1 flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5" />
          <span>Access Control</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
          User Approvals & Role Administration
        </h1>
        <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
          Approve newly registered Google accounts, assign moderator roles, and issue student onboarding invitation codes.
        </p>
      </div>

      {/* 2-Column Grid: Users Table & Invitation Generator */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: User Roster */}
        <div className="lg:col-span-2 p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
          <div className="flex items-center justify-between pb-2 border-b border-[#2A2C35]">
            <h2 className="text-base font-bold text-[#F1F2F4]">Student Accounts ({users.length})</h2>
            <span className="text-xs text-[#FBBF24] font-semibold">
              {users.filter((u) => u.status === 'pending').length} Awaiting Approval
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#2A2C35] text-[10px] text-[#9B9CAA] uppercase tracking-wider">
                  <th className="pb-3 px-2">Student Name</th>
                  <th className="pb-3 px-2">Role</th>
                  <th className="pb-3 px-2">Status</th>
                  <th className="pb-3 px-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2A2C35]/60">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#111218]/50">
                    <td className="py-3 px-2">
                      <div className="font-bold text-[#F1F2F4]">{u.name}</div>
                      <div className="text-[10px] text-[#9B9CAA]">{u.email}</div>
                    </td>
                    <td className="py-3 px-2">
                      <button
                        onClick={() => handleToggleRole(u.id)}
                        className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-[#111218] text-[#A78BFA] border border-[#2A2C35] hover:border-[#A78BFA] transition-colors"
                        title="Click to toggle role: student -> moderator -> admin"
                      >
                        {u.role}
                      </button>
                    </td>
                    <td className="py-3 px-2">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          u.status === 'approved'
                            ? 'bg-[#4ADE80]/15 text-[#4ADE80]'
                            : 'bg-[#FBBF24]/15 text-[#FBBF24]'
                        }`}
                      >
                        {u.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-2 text-right">
                      {u.status === 'pending' ? (
                        <button
                          onClick={() => handleApprove(u.id)}
                          className="px-3 py-1 rounded-lg bg-[#4ADE80] text-black text-[11px] font-bold hover:bg-[#4ADE80]/90 transition-colors"
                        >
                          Approve
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#9B9CAA]">Approved</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Col: Invitation Generator */}
        <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
          <div className="flex items-center gap-2 text-sm font-bold text-[#F1F2F4]">
            <KeyRound className="w-4 h-4 text-[#B6F36A]" />
            <span>Generate Invitation Codes</span>
          </div>
          <p className="text-xs text-[#9B9CAA]">
            Create activation codes for authorized TAPMI batches for instant approval bypass.
          </p>

          <form onSubmit={handleCreateInvite} className="space-y-3">
            <input
              type="text"
              placeholder="e.g. BBA-SECTION-A"
              value={newInviteCode}
              onChange={(e) => setNewInviteCode(e.target.value.toUpperCase())}
              className="w-full bg-[#111218] border border-[#2A2C35] focus:border-[#B6F36A] rounded-xl px-3 py-2 text-xs font-mono uppercase text-[#F1F2F4] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newInviteCode.trim()}
              className="w-full py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-colors disabled:opacity-50"
            >
              Issue Code
            </button>
          </form>

          <div className="space-y-2 pt-2 border-t border-[#2A2C35]">
            <div className="text-[10px] font-bold text-[#9B9CAA] uppercase tracking-wider">
              Active Codes
            </div>
            {invites.map((inv, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-mono font-bold text-[#B6F36A]">{inv.code}</div>
                  <div className="text-[10px] text-[#9B9CAA]">{inv.usesRemaining} uses left</div>
                </div>
                <span className="text-[10px] text-[#4ADE80] font-semibold">Active</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

