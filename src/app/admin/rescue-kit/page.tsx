'use client';

import React, { useState } from 'react';
import {
  LifeBuoy,
  Plus,
  Trash2,
  CheckCircle2,
  Flame,
} from 'lucide-react';
import { DEMO_RESCUE_KIT } from '@/lib/demo-data';

export default function AdminRescueKitPage() {
  const [items, setItems] = useState(DEMO_RESCUE_KIT.items || []);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [itemType, setItemType] = useState('summary');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;

    const newItem = {
      id: `rk-${Date.now()}`,
      rescue_kit_id: '55555555-0000-0000-0000-000000000001',
      title,
      content,
      item_type: itemType as any,
      sort_order: items.length + 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setItems([...items, newItem]);
    setIsAddOpen(false);
    setTitle('');
    setContent('');
  };

  const handleDelete = (id: string) => {
    setItems(items.filter((i) => i.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-[#FF826C] uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <LifeBuoy className="w-3.5 h-3.5" />
            <span>Emergency Packs</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
            Rescue Kit Management
          </h1>
          <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
            Publish high-yield definitions, formula summaries, and recurring exam traps.
          </p>
        </div>

        <button
          onClick={() => setIsAddOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-[#FF826C] text-black font-bold text-xs hover:bg-[#FF826C]/90 transition-all flex items-center gap-2 self-start sm:self-auto shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Add Revision Card</span>
        </button>
      </div>

      {isAddOpen && (
        <form onSubmit={handleAdd} className="p-6 rounded-2xl bg-[#1D1F26] border border-[#FF826C]/40 space-y-4 shadow-xl">
          <h2 className="text-sm font-bold text-[#F1F2F4]">Add High-Yield Revision Card</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">Card Title</label>
              <input
                type="text"
                placeholder="e.g. 5 Non-Negotiable Ledger Rules"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">Item Type</label>
              <select
                value={itemType}
                onChange={(e) => setItemType(e.target.value)}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none capitalize"
              >
                <option value="summary">Summary</option>
                <option value="definition">Definition</option>
                <option value="concept">Concept Trap</option>
                <option value="formula">Formula</option>
                <option value="checklist">Checklist</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">Content</label>
            <textarea
              rows={3}
              placeholder="Enter bullet points or clear summary text..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
              className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl p-3 text-xs text-[#F1F2F4] font-mono focus:outline-none"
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
              className="px-4 py-2 rounded-xl bg-[#FF826C] text-black font-bold text-xs"
            >
              Save Card
            </button>
          </div>
        </form>
      )}

      {/* Cards list */}
      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-3 shadow-xl">
        {items.map((item) => (
          <div
            key={item.id}
            className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-start justify-between gap-4 text-xs"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#F1F2F4]">{item.title}</span>
                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-[#FF826C]/20 text-[#FF826C] uppercase">
                  {item.item_type}
                </span>
              </div>
              <p className="text-[11px] text-[#9B9CAA] font-mono whitespace-pre-line line-clamp-2">
                {item.content}
              </p>
            </div>
            <button
              onClick={() => handleDelete(item.id)}
              className="p-1.5 rounded-lg text-[#F87171] hover:bg-[#F87171]/10 transition-colors shrink-0"
              title="Delete item"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

