'use client';

import React, { useState } from 'react';
import {
  Swords,
  Trophy,
  Users,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Play,
  RotateCcw,
} from 'lucide-react';

export default function AdminBattlesPage() {
  const [rooms] = useState([
    {
      id: 'room-1',
      code: 'TAP101',
      subject: 'Financial Accounting',
      topic: 'Journal Entries',
      player1: 'Aditya (Host)',
      player2: 'Rohan V.',
      status: 'completed',
      score: '800 - 700',
      time: '15m ago',
    },
    {
      id: 'room-2',
      code: 'MAT202',
      subject: 'Business Math',
      topic: 'Optimization',
      player1: 'Karan B.',
      player2: 'Waiting for P2...',
      status: 'waiting',
      score: '-',
      time: 'Just now',
    },
  ]);

  const [tournaments] = useState([
    {
      id: 't-1',
      name: 'Autumn BBA 1v1 Accounting Invitational',
      participants: '8 / 8 Students',
      status: 'round_1_active',
      prize: '500 XP + Gladiator Crest',
    },
  ]);

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-bold text-[#B6F36A] uppercase tracking-wider mb-1 flex items-center gap-1.5">
          <Swords className="w-3.5 h-3.5" />
          <span>Matchmaking & Tournaments</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
          Battle Room & Tournament Oversight
        </h1>
        <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
          Inspect synchronized room states, handle dispute reports, and organize private knockout tournaments.
        </p>
      </div>

      {/* Live Match Rooms Table */}
      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
        <div className="flex items-center justify-between pb-2 border-b border-[#2A2C35]">
          <h2 className="text-base font-bold text-[#F1F2F4]">Active & Recent 1v1 Match Rooms</h2>
          <span className="text-xs text-[#9B9CAA]">Real-time synchronization enabled</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#2A2C35] text-[10px] text-[#9B9CAA] uppercase tracking-wider">
                <th className="pb-3 px-3">Room Code</th>
                <th className="pb-3 px-3">Subject & Topic</th>
                <th className="pb-3 px-3">Participants</th>
                <th className="pb-3 px-3">Score</th>
                <th className="pb-3 px-3">Status</th>
                <th className="pb-3 px-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2A2C35]/60 font-mono text-xs">
              {rooms.map((r) => (
                <tr key={r.id} className="hover:bg-[#111218]/50">
                  <td className="py-3 px-3 font-bold text-[#B6F36A]">{r.code}</td>
                  <td className="py-3 px-3 font-sans">
                    <div className="font-bold text-[#F1F2F4]">{r.subject}</div>
                    <div className="text-[10px] text-[#9B9CAA]">{r.topic}</div>
                  </td>
                  <td className="py-3 px-3 font-sans text-[#F1F2F4]">
                    {r.player1} vs {r.player2}
                  </td>
                  <td className="py-3 px-3 text-[#B6F36A] font-bold">{r.score}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        r.status === 'completed'
                          ? 'bg-[#4ADE80]/15 text-[#4ADE80]'
                          : 'bg-[#FBBF24]/15 text-[#FBBF24]'
                      }`}
                    >
                      {r.status.toUpperCase()}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right font-sans text-[#9B9CAA]">{r.time}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tournaments Foundation */}
      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
        <div className="flex items-center justify-between pb-2 border-b border-[#2A2C35]">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#FBBF24]" />
            <h2 className="text-base font-bold text-[#F1F2F4]">Private Academic Tournaments</h2>
          </div>
          <span className="text-[10px] text-[#4ADE80] font-bold px-2 py-0.5 rounded bg-[#4ADE80]/15">
            Knockout Bracket Active
          </span>
        </div>

        {tournaments.map((t) => (
          <div
            key={t.id}
            className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-between text-xs"
          >
            <div>
              <div className="font-bold text-[#F1F2F4]">{t.name}</div>
              <div className="text-[11px] text-[#9B9CAA]">
                {t.participants} • Prize: {t.prize}
              </div>
            </div>
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-[#B6F36A] text-black">
              Round 1 Live
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

