'use client';
import { usePathname, useRouter } from 'next/navigation';
const links = [
  ['Overview', '/admin'],
  ['Subjects & Chapters', '/admin/subjects'],
  ['Notes & Materials', '/admin/resources'],
  ['Exam Syllabus', '/admin/syllabus'],
  ['Exam Calendar', '/admin/exams'],
  ['AI Study Companion', '/admin/study-companion'],
  ['Student Approvals', '/admin/users'],
  ['Rescue Kits', '/admin/rescue-kit'],
  ['Topper’s Advice', '/admin/toppers'],
  ['Doubt Moderation', '/admin/doubts'],
  ['AI Questions', '/admin/questions'],
  ['Battle Controls', '/admin/battles'],
  ['Content & Notices', '/admin/content'],
  ['Settings', '/admin/settings'],
  ['Audit Logs', '/admin/audit-logs'],
];
export function AdminMobileNav() {
  const router = useRouter(),
    path = usePathname();
  return (
    <nav className="md:hidden border-b border-[#2A2C35] px-3 py-3">
      <label className="flex items-center gap-3 text-xs text-[#A78BFA]">
        Admin navigation
        <select
          aria-label="Admin navigation"
          className="min-w-0 flex-1 rounded-lg border border-[#2A2C35] bg-[#1D1F26] p-2 text-[#F1F2F4]"
          value={path}
          onChange={(e) => router.push(e.target.value)}
        >
          {links.map(([name, href]) => (
            <option key={href} value={href}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
