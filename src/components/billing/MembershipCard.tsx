'use client';

import React, { useState } from 'react';
import { useReducedMotion } from 'framer-motion';

interface MembershipCardProps {
  tier: 'launch' | 'premium';
  studentName: string;
  semester: number;
  validTo: string;
}

export function MembershipCard({ tier, studentName, semester, validTo }: MembershipCardProps) {
  const reducedMotion = useReducedMotion();
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      x: Math.max(-8, Math.min(8, -py * 14)),
      y: Math.max(-8, Math.min(8, px * 14)),
    });
  };

  const resetTilt = () => setTilt({ x: 0, y: 0 });

  return (
    <div
      className="w-full max-w-[380px] aspect-[1.6/1] rounded-2xl p-[1.5px] transition-transform duration-200"
      style={{
        background: 'var(--gold-foil)',
        transform: reducedMotion
          ? undefined
          : `perspective(900px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
      }}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
    >
      <div
        className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[14.5px] p-5 text-[#F4F6F8]"
        style={{ background: 'linear-gradient(135deg, #151D25, #202B36)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-lg font-extrabold tracking-tight text-[#FFE3B3]">
            LOCKD+
          </span>
          <span className="rounded-full border border-[#FFE3B3]/40 bg-[#2A251B] px-2.5 py-0.5 text-xs font-semibold text-[#FFE3B3]">
            {tier === 'launch' ? 'LAUNCH PASS' : 'MEMBER'}
          </span>
        </div>

        <div className="space-y-1">
          <div className="font-display text-xl font-bold text-[#F4F6F8] truncate">
            {studentName}
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-[#9FB1C0]">
            <span>TAPMI BBA &apos;26 · Sem {semester}</span>
            <span className="font-mono tabular-nums text-[#FFE3B3]">Valid to {validTo}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
