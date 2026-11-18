'use client';
import { usePathname, useRouter } from 'next/navigation';
const links = [
  ['Overview', '/admin'],
  ['Academic Semesters', '/admin/semesters'],
  ['Subjects & Chapters', '/admin/subjects'],
  ['Rescue Kit', '/admin/rescue-kit'],
  ['Notes & Materials', '/admin/resources'],
  ['Exam Syllabus', '/admin/syllabus'],
  ['Exam Calendar', '/admin/exams'],
  ['AI Management', '/admin/ai-management'],
  ['AI Study Companion', '/admin/study-companion'],
  ['Memberships & Billing', '/admin/memberships'],
  ['Student Access', '/admin/users'],
  ['Topper’s Advice', '/admin/toppers'],
  ['Community Management', '/admin/community'],
  ['AI Questions', '/admin/questions'],
  ['Battle Controls', '/admin/battles'],
  ['Student Feedback', '/admin/student-feedback'],
  ['Notification Management', '/admin/content'],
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
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#2A2C35] bg-[#1D1F26] p-2 text-[#F1F2F4]"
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
