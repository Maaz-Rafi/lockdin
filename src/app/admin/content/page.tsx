'use client';

import React, { useState } from 'react';
import {
  FileText,
  Plus,
  Trash2,
  CheckCircle2,
  Bell,
} from 'lucide-react';
import { DEMO_ANNOUNCEMENTS } from '@/lib/demo-data';
import { Announcement } from '@/types';

export default function AdminContentPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>(DEMO_ANNOUNCEMENTS);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [priority, setPriority] = useState<'normal' | 'important' | 'urgent'>('normal');

  const handleCreateAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;

    const newNotice: Announcement = {
      id: `ann-${Date.now()}`,
      title,
      content,
      priority,
      is_active: true,
      expires_at: null,
      created_by: 'admin',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setAnnouncements([newNotice, ...announcements]);
    setIsAddOpen(false);
    setTitle('');
    setContent('');
  };

  const handleDelete = (id: string) => {
    setAnnouncements(announcements.filter((a) => a.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-[#A78BFA] uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" />
            <span>Notice Board & Homepage Text</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
            Broadcast Announcements
          </h1>
          <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
            Publish official university announcements, examination deadlines, and platform alerts.
          </p>
        </div>

        <button
          onClick={() => setIsAddOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center gap-2 self-start sm:self-auto shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>New Announcement</span>
        </button>
      </div>

      {isAddOpen && (
        <form onSubmit={handleCreateAnnouncement} className="p-6 rounded-2xl bg-[#1D1F26] border border-[#B6F36A]/40 space-y-4 shadow-xl">
          <h2 className="text-sm font-bold text-[#F1F2F4]">Draft University Announcement</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">Title</label>
              <input
                type="text"
                placeholder="e.g. Accounting Mid-Term Hall Tickets Issued"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as any)}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              >
                <option value="normal">Normal</option>
                <option value="important">Important (Highlighted in Yellow)</option>
                <option value="urgent">Urgent (Red Banner)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">Content</label>
            <textarea
              rows={3}
              placeholder="Notice body text..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
              className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl p-3 text-xs text-[#F1F2F4] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="px-4 py-2 rounded-xl bg-[#111218] text-xs text-[#9B9CAA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#B6F36A] text-black font-bold text-xs"
            >
              Broadcast Notice
            </button>
          </div>
        </form>
      )}

      {/* Announcements List */}
      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-3 shadow-xl">
        {announcements.map((ann) => (
          <div
            key={ann.id}
            className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-start justify-between gap-4 text-xs"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#F1F2F4]">{ann.title}</span>
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase ${
                    ann.priority === 'urgent'
                      ? 'bg-[#F87171]/20 text-[#F87171]'
                      : ann.priority === 'important'
                      ? 'bg-[#FBBF24]/20 text-[#FBBF24]'
                      : 'bg-[#B6F36A]/15 text-[#B6F36A]'
                  }`}
                >
                  {ann.priority}
                </span>
              </div>
              <p className="text-[11px] text-[#9B9CAA]">{ann.content}</p>
            </div>
            <button
              onClick={() => handleDelete(ann.id)}
              className="p-1.5 rounded-lg text-[#F87171] hover:bg-[#F87171]/10 transition-colors shrink-0"
              title="Delete announcement"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

