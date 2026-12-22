'use client';

import React, { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  type Edge,
  type Node,
  MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Download,
  ListTree,
  Network,
  Pin,
  BookOpen,
  PlayCircle,
  X,
  AlertTriangle,
} from 'lucide-react';

export interface MindmapTopicNode {
  id: string;
  title: string;
  description: string;
  level: string;
  tierDepth?: number;
  parentTopicId: string | null;
  unitId: string | null;
  importance: number;
  examWeightage: number;
  adminPin: boolean;
  pinNote: string;
  sortOrder: number;
  masteryScore: number;
  visualState: 'untouched' | 'shaky' | 'strong' | 'focus_now';
  isLiveMaterial?: boolean;
  keyPoints?: Array<{ kind: string; label: string; detail: string }>;
  resources: Array<{
    resourceId: string;
    title: string;
    fileKind: string;
    pageStart: number | null;
    pageEnd: number | null;
    relationshipType: string;
  }>;
  questionCount: number;
}

export interface MindmapEdgeData {
  id: string;
  source: string;
  target: string;
  kind: 'prerequisite' | 'hierarchy';
}

interface MindmapViewProps {
  subjectName: string;
  subjectSlug?: string;
  nodes: MindmapTopicNode[];
  edges: MindmapEdgeData[];
  exportAllowed: boolean;
  studentWatermark?: string;
  isLiveFallback?: boolean;
  chapters?: Array<{ id: string; unit_number: number; name: string }>;
  onStartMissionTopic?: (topic: MindmapTopicNode) => void;
}

const STATE_META: Record<
  MindmapTopicNode['visualState'],
  { label: string; bg: string; border: string; text: string }
> = {
  untouched: {
    label: 'Untouched',
    bg: 'var(--surface-2)',
    border: 'var(--border)',
    text: 'var(--text-2)',
  },
  shaky: {
    label: 'Shaky',
    bg: 'var(--blue-soft)',
    border: 'var(--blue)',
    text: 'var(--blue)',
  },
  strong: {
    label: 'Strong',
    bg: 'var(--blue-strong)',
    border: 'var(--blue-strong)',
    text: '#FFFFFF',
  },
  focus_now: {
    label: 'Focus now',
    bg: 'var(--accent)',
    border: 'var(--accent-hover)',
    text: '#202B36',
  },
};

function computeLayoutPositions(nodes: MindmapTopicNode[], edges: MindmapEdgeData[]) {
  const depthMap = new Map<string, number>();
  const prereqParents = new Map<string, string[]>();
  for (const e of edges) {
    const list = prereqParents.get(e.target) ?? [];
    list.push(e.source);
    prereqParents.set(e.target, list);
  }

  const getDepth = (id: string, stack = new Set<string>()): number => {
    if (depthMap.has(id)) return depthMap.get(id)!;
    if (stack.has(id)) return 0;
    stack.add(id);
    const parents = prereqParents.get(id) ?? [];
    const node = nodes.find((n) => n.id === id);
    if (node?.parentTopicId && !parents.includes(node.parentTopicId)) {
      parents.push(node.parentTopicId);
    }
    const depth = parents.length
      ? 1 + Math.max(...parents.map((p) => getDepth(p, stack)))
      : 0;
    depthMap.set(id, depth);
    return depth;
  };

  for (const n of nodes) getDepth(n.id);

  const byCol = new Map<number, MindmapTopicNode[]>();
  for (const n of nodes) {
    const col = depthMap.get(n.id) ?? 0;
    const list = byCol.get(col) ?? [];
    list.push(n);
    byCol.set(col, list);
  }

  const pos = new Map<string, { x: number; y: number }>();
  for (const [col, list] of byCol.entries()) {
    list.forEach((n, rowIdx) => {
      pos.set(n.id, { x: 40 + col * 270, y: 40 + rowIdx * 125 });
    });
  }
  return pos;
}

export function MindmapView({
  subjectName,
  subjectSlug,
  nodes,
  edges,
  exportAllowed,
  isLiveFallback = false,
  chapters = [],
  onStartMissionTopic,
}: MindmapViewProps) {
  const [viewMode, setViewMode] = useState<'canvas' | 'list'>('canvas');
  const [expandLevel, setExpandLevel] = useState<1 | 2 | 3>(3);
  const [chapterFilter, setChapterFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const filteredNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return nodes.filter((n) => {
      const depth = n.tierDepth ?? (n.level === 'subject' ? 0 : n.level === 'chapter' ? 1 : 2);
      if (expandLevel === 1 && depth > 1) return false;
      if (chapterFilter !== 'all' && depth >= 1 && n.unitId && n.unitId !== chapterFilter) return false;
      if (q) {
        const kpText = (n.keyPoints ?? []).map((kp) => `${kp.label} ${kp.detail}`).join(' ').toLowerCase();
        return (
          n.title.toLowerCase().includes(q) ||
          n.description.toLowerCase().includes(q) ||
          kpText.includes(q)
        );
      }
      return true;
    });
  }, [nodes, expandLevel, chapterFilter, searchQuery]);

  const filteredEdges = useMemo(() => {
    const ids = new Set(filteredNodes.map((n) => n.id));
    return edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  }, [filteredNodes, edges]);

  const effectiveSelectedId =
    selectedId === null
      ? null
      : selectedId && filteredNodes.some((n) => n.id === selectedId)
        ? selectedId
        : (filteredNodes.find((n) => n.visualState === 'focus_now')?.id ?? filteredNodes[0]?.id ?? null);

  const positions = useMemo(() => computeLayoutPositions(filteredNodes, filteredEdges), [filteredNodes, filteredEdges]);
  const selectedNode = useMemo(
    () => (effectiveSelectedId ? filteredNodes.find((n) => n.id === effectiveSelectedId) ?? null : null),
    [filteredNodes, effectiveSelectedId],
  );

  const rfNodes: Node[] = useMemo(
    () =>
      filteredNodes.map((n) => {
        const meta = STATE_META[n.visualState];
        const coord = positions.get(n.id) ?? { x: 40, y: 40 };
        const isSelected = n.id === effectiveSelectedId;
        const kpCount = Array.isArray(n.keyPoints) ? n.keyPoints.length : 0;
        return {
          id: n.id,
          position: coord,
          data: {
            label: (
              <div className="text-left space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
                    {n.level === 'subject' ? 'Subject' : n.level === 'chapter' ? 'Chapter' : meta.label}
                  </span>
                  {n.adminPin && <Pin className="h-3 w-3 shrink-0" aria-hidden="true" />}
                </div>
                <div className="text-xs font-semibold leading-snug line-clamp-2">{n.title}</div>
                <div className="text-[11px] font-mono tabular-nums opacity-85">
                  {n.examWeightage > 0 ? `Wt ${n.examWeightage}% · ` : ''}{n.masteryScore}%
                  {expandLevel === 3 && kpCount > 0 ? ` · ${kpCount} pts` : ''}
                </div>
              </div>
            ),
          },
          style: {
            width: 220,
            borderRadius: 12,
            padding: 10,
            background: meta.bg,
            color: meta.text,
            border: isSelected ? '2.5px solid var(--text)' : `1.5px solid ${meta.border}`,
            boxShadow: n.visualState === 'focus_now' ? '0 8px 24px rgba(255, 159, 28, 0.25)' : '0 4px 12px rgba(15,23,32,0.08)',
            cursor: 'pointer',
          },
        };
      }),
    [filteredNodes, positions, effectiveSelectedId, expandLevel],
  );

  const rfEdges: Edge[] = useMemo(
    () =>
      filteredEdges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: 'smoothstep',
        animated: e.kind === 'prerequisite',
        style: {
          stroke: e.kind === 'prerequisite' ? 'var(--blue)' : 'var(--border)',
          strokeWidth: e.kind === 'prerequisite' ? 2 : 1.5,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: e.kind === 'prerequisite' ? '#4F7391' : '#8A9CA8',
        },
      })),
    [filteredEdges],
  );

  const handleExportPng = useCallback(async () => {
    if (!exportAllowed) {
      setExportError('PNG export requires LOCKD+ or an active Launch Pass.');
      return;
    }
    setExporting(true);
    setExportError('');
    try {
      const padding = 64;
      const boxW = 220;
      const boxH = 88;
      const coords = [...positions.values()];
      const maxX = Math.max(800, ...coords.map((c) => c.x + boxW + padding));
      const maxY = Math.max(520, ...coords.map((c) => c.y + boxH + padding + 40));

      const canvas = document.createElement('canvas');
      canvas.width = Math.min(2400, maxX);
      canvas.height = Math.min(1800, maxY);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is unavailable in this browser.');

      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      ctx.fillStyle = isDark ? '#151D25' : '#F4F6F8';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Draw edges
      ctx.lineWidth = 2;
      for (const edge of edges) {
        const s = positions.get(edge.source);
        const t = positions.get(edge.target);
        if (!s || !t) continue;
        ctx.strokeStyle = edge.kind === 'prerequisite' ? '#4F7391' : '#9FB1C0';
        ctx.beginPath();
        ctx.moveTo(s.x + boxW, s.y + boxH / 2);
        ctx.lineTo(t.x, t.y + boxH / 2);
        ctx.stroke();
      }

      // Draw nodes
      for (const n of nodes) {
        const c = positions.get(n.id);
        if (!c) continue;
        const fill =
          n.visualState === 'focus_now'
            ? '#FF9F1C'
            : n.visualState === 'strong'
              ? '#4F7391'
              : n.visualState === 'shaky'
                ? (isDark ? '#2A3846' : '#E7EEF4')
                : (isDark ? '#202B36' : '#FFFFFF');
        const fg =
          n.visualState === 'focus_now'
            ? '#202B36'
            : n.visualState === 'strong'
              ? '#FFFFFF'
              : (isDark ? '#F4F6F8' : '#202B36');

        ctx.fillStyle = fill;
        ctx.strokeStyle = isDark ? '#3A4A5A' : '#B7C8D3';
        ctx.beginPath();
        ctx.roundRect(c.x, c.y, boxW, boxH, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = fg;
        ctx.font = '600 13px sans-serif';
        ctx.fillText(n.title.slice(0, 26), c.x + 12, c.y + 34);
        ctx.font = '500 11px monospace';
        ctx.fillText(`Mastery ${n.masteryScore}% · ${STATE_META[n.visualState].label}`, c.x + 12, c.y + 60);
      }

      // Repeating subtle LOCKD.IN diagonal watermark
      ctx.save();
      ctx.fillStyle = isDark ? 'rgba(244, 246, 248, 0.08)' : 'rgba(32, 43, 54, 0.08)';
      ctx.font = '700 26px sans-serif';
      for (let gx = 40; gx < canvas.width; gx += 320) {
        for (let gy = 80; gy < canvas.height; gy += 220) {
          ctx.save();
          ctx.translate(gx, gy);
          ctx.rotate(-0.42);
          ctx.fillText('LOCKD.IN', 0, 0);
          ctx.restore();
        }
      }
      ctx.restore();

      // Brand-only attribution footer (zero personal PII)
      ctx.fillStyle = isDark ? 'rgba(244, 246, 248, 0.55)' : 'rgba(32, 43, 54, 0.55)';
      ctx.font = '500 12px sans-serif';
      ctx.fillText(`${subjectName} · LOCKD.IN · tapmi-lockd.in`, 20, canvas.height - 16);

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(subjectSlug || 'subject').replace(/[^a-z0-9-]/gi, '-')}-mindmap-lockdin.png`;
      a.click();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Mindmap export failed.');
    } finally {
      setExporting(false);
    }
  }, [exportAllowed, positions, edges, nodes, subjectName, subjectSlug]);

  if (nodes.length === 0) {
    return (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center space-y-2">
        <p className="text-sm font-semibold text-[var(--text)]">Materials indexing in progress</p>
        <p className="text-sm text-[var(--text-2)]">
          Upload or publish course chapters in {subjectName} to populate the live concept map automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {isLiveFallback && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3.5 py-2 text-xs">
          <span className="font-bold uppercase tracking-wide text-[var(--accent-text)]">
            LIVE FROM MATERIALS
          </span>
          <span className="text-[var(--text-2)]">
            Auto-mapped from your published chapters & uploaded course notes while official curation finishes.
          </span>
        </div>
      )}

      {/* Search, Hierarchy Levels & Chapter Scope */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Search mindmap topics and formulas"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search chapter, topic, formula..."
          className="min-w-[180px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />

        {chapters.length > 0 && (
          <select
            aria-label="Filter by chapter"
            value={chapterFilter}
            onChange={(e) => setChapterFilter(e.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text)]"
          >
            <option value="all">Whole Subject</option>
            {chapters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                Ch {ch.unit_number}: {ch.name}
              </option>
            ))}
          </select>
        )}

        <div role="group" aria-label="Expand hierarchy depth" className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-0.5 text-xs">
          {([
            { lvl: 1 as const, label: 'Chapters' },
            { lvl: 2 as const, label: 'Topics' },
            { lvl: 3 as const, label: 'All + Key Points' },
          ]).map((opt) => (
            <button
              key={opt.lvl}
              type="button"
              onClick={() => setExpandLevel(opt.lvl)}
              className={`rounded-lg px-2.5 py-1 font-semibold ${
                expandLevel === opt.lvl ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'text-[var(--text-2)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(['untouched', 'shaky', 'strong', 'focus_now'] as const).map((key) => {
            const m = STATE_META[key];
            return (
              <span
                key={key}
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium"
                style={{ background: m.bg, borderColor: m.border, color: m.text }}
              >
                {m.label}
              </span>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Mindmap display mode" className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('canvas')}
              aria-pressed={viewMode === 'canvas'}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                viewMode === 'canvas' ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]' : 'text-[var(--text-2)]'
              }`}
            >
              <Network className="h-4 w-4" aria-hidden="true" />
              <span>Map</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                viewMode === 'list' ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]' : 'text-[var(--text-2)]'
              }`}
            >
              <ListTree className="h-4 w-4" aria-hidden="true" />
              <span>Accessible list</span>
            </button>
          </div>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportPng()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{exporting ? 'Exporting PNG…' : 'Export watermarked PNG'}</span>
          </button>
        </div>
      </div>

      {exportError && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger-text)]">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{exportError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        {viewMode === 'canvas' ? (
          <div
            className="h-[440px] sm:h-[520px] w-full overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
            aria-label={`${subjectName} interactive topic mindmap`}
          >
            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              fitView
              onNodeClick={(_, node) => setSelectedId(node.id)}
              nodesDraggable={false}
              proOptions={{ hideAttribution: true }}
            >
              <Background gap={20} size={1} />
              <Controls showInteractive={false} />
              <MiniMap pannable zoomable />
            </ReactFlow>
          </div>
        ) : (
          <div
            role="list"
            aria-label={`${subjectName} accessible topic hierarchy list`}
            className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
          >
            {nodes.map((n) => {
              const m = STATE_META[n.visualState];
              const isSelected = n.id === effectiveSelectedId;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedId(n.id)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`w-full min-h-11 rounded-xl border p-3 text-left flex items-center justify-between gap-3 transition-colors ${
                    isSelected ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--line-strong)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-[var(--text)] truncate">{n.title}</span>
                      {n.adminPin && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--amber-soft-text)]">
                          <Pin className="h-3 w-3" aria-hidden="true" />
                          Pinned
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-2)]">
                      Importance {n.importance}/5 · {n.resources.length} source{n.resources.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold font-mono tabular-nums"
                    style={{ background: m.bg, color: m.text, border: `1px solid ${m.border}` }}
                  >
                    {n.masteryScore}% · {m.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Selected Node Detail Panel */}
        <aside
          aria-label="Selected topic details"
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4 h-fit"
        >
          {selectedNode ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span
                    className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold mb-1.5"
                    style={{
                      background: STATE_META[selectedNode.visualState].bg,
                      color: STATE_META[selectedNode.visualState].text,
                      border: `1px solid ${STATE_META[selectedNode.visualState].border}`,
                    }}
                  >
                    {STATE_META[selectedNode.visualState].label}
                  </span>
                  <h3 className="text-base font-bold text-[var(--text)] leading-snug">
                    {selectedNode.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selected topic"
                  className="grid min-h-10 min-w-10 place-items-center rounded-lg text-[var(--text-2)] hover:bg-[var(--surface-2)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {selectedNode.description && (
                <p className="text-sm text-[var(--text-2)]">{selectedNode.description}</p>
              )}

              {selectedNode.adminPin && (
                <div className="rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] p-2.5 text-xs text-[var(--amber-soft-text)]">
                  <strong>Exam Focus Pin:</strong> {selectedNode.pinNote || 'High-priority topic marked by instructors.'}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="text-[var(--text-2)]">Importance</div>
                  <div className="font-mono font-semibold text-sm text-[var(--text)]">
                    {selectedNode.importance}/5
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="text-[var(--text-2)]">Mastery</div>
                  <div className="font-mono font-semibold text-sm text-[var(--text)] tabular-nums">
                    {selectedNode.masteryScore}%
                  </div>
                </div>
              </div>

              {selectedNode.keyPoints && selectedNode.keyPoints.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[var(--text)]">Key points & formulas</div>
                  <div className="space-y-1.5">
                    {selectedNode.keyPoints.map((kp, kIdx) => (
                      <div
                        key={kIdx}
                        className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                      >
                        <span className="font-bold text-[var(--accent-text)]">{kp.label}: </span>
                        <span className="text-[var(--text-2)]">{kp.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[var(--text)] flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Linked course materials</span>
                </div>
                {selectedNode.resources.length === 0 ? (
                  <p className="text-xs text-[var(--text-2)]">No resources tagged to this topic yet.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {selectedNode.resources.map((r) => (
                      <li key={r.resourceId}>
                        <Link
                          href={subjectSlug && selectedNode.unitId ? `/subjects/${subjectSlug}/chapters/${selectedNode.unitId}` : '/vault'}
                          className="flex min-h-10 items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                        >
                          <span className="truncate">{r.title}</span>
                          {r.pageStart && (
                            <span className="shrink-0 font-mono text-[var(--accent-text)]">
                              p. {r.pageStart}{r.pageEnd && r.pageEnd !== r.pageStart ? `–${r.pageEnd}` : ''}
                            </span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <button
                type="button"
                onClick={() => onStartMissionTopic?.(selectedNode)}
                className="w-full inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[#202B36] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
                <span>Study this with Lockie</span>
              </button>
            </>
          ) : (
            <p className="text-sm text-[var(--text-2)]">Select any topic node on the map or list to inspect linked notes and start your mission.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
