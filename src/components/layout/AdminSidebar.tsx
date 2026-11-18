'use client';

import React from 'react';
import Link from 'next/link';
import { BrandMark } from './BrandMark';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Calendar,
  BookOpen,
  Archive,
  Sparkles,
  Trophy,
  Brain,
  Swords,
  Users,
  FileText,
  Settings,
  ScrollText,
  ArrowLeft,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const ADMIN_ITEMS = [
  { title: 'Overview', href: '/admin', icon: LayoutDashboard },
  { title: 'Academic Semesters', href: '/admin/semesters', icon: Calendar },
  { title: 'Subjects & Chapters', href: '/admin/subjects', icon: BookOpen },
  { title: 'Exam Syllabus', href: '/admin/syllabus', icon: BookOpen },
  { title: 'Exam Calendar', href: '/admin/exams', icon: ScrollText },
  { title: 'Rescue Kit', href: '/admin/rescue-kit', icon: FileText },
  { title: 'Notes & Materials', href: '/admin/resources', icon: Archive },
  { title: 'AI Management', href: '/admin/ai-management', icon: Sparkles },
  { title: 'AI Study Companion', href: '/admin/study-companion', icon: Sparkles },
  { title: "Topper's Advice", href: '/admin/toppers', icon: Trophy },
  { title: 'Community Management', href: '/admin/community', icon: Users },
  { title: 'AI Questions Bank', href: '/admin/questions', icon: Brain },
  { title: 'Battle Room Controls', href: '/admin/battles', icon: Swords },
  { title: 'Memberships & Billing', href: '/admin/memberships', icon: FileText },
  { title: 'Student Access', href: '/admin/users', icon: Users },
  { title: 'Student Feedback', href: '/admin/student-feedback', icon: FileText },
  { title: 'Notification Management', href: '/admin/content', icon: FileText },
  { title: 'System Settings', href: '/admin/settings', icon: Settings },
  { title: 'Audit Logs', href: '/admin/audit-logs', icon: ScrollText },
];

export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-64 shrink-0 bg-[#111218] border-r border-[#2A2C35] h-screen sticky top-0 hidden md:flex flex-col z-40 select-none">
      {/* Admin Header */}
      <div className="p-4 border-b border-[#2A2C35]">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs text-[#9B9CAA] hover:text-[#B6F36A] transition-colors mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Student App</span>
        </Link>
        <div className="flex items-center gap-2">
          <BrandMark size={36} />
          <div>
            <div className="font-extrabold text-sm text-[#F1F2F4] leading-tight">Admin Console</div>
            <div className="text-[10px] text-[#A78BFA] font-semibold">Authoritative Mode</div>
          </div>
        </div>
      </div>

      {/* Nav List */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        <div className="px-3 pb-2 text-[10px] font-bold text-[#9B9CAA] uppercase tracking-wider">
          Management
        </div>
        {ADMIN_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all',
                isActive
                  ? 'bg-[#1D1F26] text-[#A78BFA] border border-[#A78BFA]/40 shadow-sm'
                  : 'text-[#9B9CAA] hover:text-[#F1F2F4] hover:bg-[#1D1F26]/60'
              )}
            >
              <div className="flex items-center gap-2.5">
                <Icon
                  className={cn(
                    'w-4 h-4',
                    isActive ? 'text-[#A78BFA]' : 'text-[#9B9CAA]'
                  )}
                />
                <span>{item.title}</span>
              </div>

            </Link>
          );
        })}
      </nav>

      {/* Security badge */}
      <div className="p-3 m-3 rounded-lg bg-[#1D1F26] border border-[#2A2C35] text-[10px] text-[#9B9CAA]">
        <div className="text-[#A78BFA] font-bold mb-0.5">Admin access protected</div>
        <div>Pages and APIs require verified admin authentication.</div>
      </div>
    </aside>
  );
}

