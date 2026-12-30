'use client';

import { useImperativeHandle, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { useLayoutPreference } from '../layout/use-layout-preference';
import { BookOpen, MessageSquare, Sparkles, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Maximize2, Minimize2 } from 'lucide-react';
import styles from './StudyWorkspace.module.css';

type Panel = 'sources' | 'chat' | 'studio';
type Preferences = { sources: boolean; chat: boolean; studio: boolean; sourceWidth: number; studioWidth: number };
const defaults: Preferences = { sources: false, chat: false, studio: false, sourceWidth: 22, studioWidth: 22 };
const storageKey = 'lockdin.study-layout.v1';

function validPreferences(value: unknown): value is Preferences {
  if (!value || typeof value !== 'object') return false;
  const saved = value as Preferences;
  return [saved.sources, saved.chat, saved.studio].every(value => typeof value === 'boolean') &&
    [saved.sourceWidth, saved.studioWidth].every(value => Number.isFinite(value) && value >= 18 && value <= 36) &&
    saved.sourceWidth + saved.studioWidth <= 64;
}

export function StudyWorkspace({ sources, chat, studio, selectedCount, sourceActions, studioActions, navigationRef }: {
  sources: ReactNode; chat: ReactNode; studio: ReactNode; selectedCount: number;
  sourceActions?: ReactNode; studioActions?: ReactNode;
  navigationRef?: Ref<{ openChat: () => void }>;
}) {
  const [preferences, setPreferences] = useLayoutPreference(storageKey, defaults, validPreferences);
  const [focus, setFocus] = useState(false);
  const [tab, setTab] = useState<Panel>('chat');
  const [resizing, setResizing] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<{ panel: 'sources' | 'studio'; x: number; width: number; initial: number } | null>(null);
  useImperativeHandle(navigationRef, () => ({
    openChat() {
      setTab('chat');
      if (preferences.chat) setFocus(true);
    },
  }), [preferences.chat]);

  // Focus is temporary: the saved panel arrangement and widths remain untouched.
  const collapsed = { sources: focus || preferences.sources, chat: !focus && preferences.chat, studio: focus || preferences.studio };
  const toggle = (panel: Panel) => {
    const next = !collapsed[panel];
    setFocus(false);
    setPreferences(previous => ({ ...previous, [panel]: next }));
  };
  const resize = (panel: 'sources' | 'studio', value: number) => {
    setPreferences(previous => {
      const other = panel === 'sources' ? previous.studioWidth : previous.sourceWidth;
      return { ...previous, [panel === 'sources' ? 'sourceWidth' : 'studioWidth']: Math.max(18, Math.min(36, 64 - other, value)) };
    });
  };
  const icons = { sources: BookOpen, chat: MessageSquare, studio: Sparkles };
  const titles = { sources: 'Course Sources', chat: 'RAG Study Chat', studio: 'AI Study Studio' };
  const variables = {
    '--sources-track': collapsed.sources ? '52px' : collapsed.chat ? 'minmax(210px, 1fr)' : `minmax(210px, ${preferences.sourceWidth}%)`,
    '--chat-track': collapsed.chat ? '52px' : 'minmax(0, 1fr)',
    '--studio-track': collapsed.studio ? '52px' : collapsed.chat ? 'minmax(210px, 1fr)' : `minmax(210px, ${preferences.studioWidth}%)`,
  } as CSSProperties;

  const separator = (panel: 'sources' | 'studio') => {
    const disabled = collapsed[panel] || collapsed.chat;
    const value = panel === 'sources' ? preferences.sourceWidth : preferences.studioWidth;
    return <div role="separator" aria-label={`Resize ${panel === 'sources' ? 'Sources' : 'Studio'} panel`} aria-orientation="vertical"
      aria-valuenow={Math.round(value)} aria-valuemin={18} aria-valuemax={36} aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0} className={styles.divider} data-disabled={disabled}
      title="Drag to resize. Arrow keys adjust width; double-click or Home resets it."
      onDoubleClick={() => resize(panel, 22)}
      onKeyDown={event => {
        if (disabled) return;
        if (event.key === 'Home') { event.preventDefault(); resize(panel, 22); }
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          resize(panel, value + (event.key === 'ArrowRight' ? 2 : -2) * (panel === 'studio' ? -1 : 1));
        }
      }}
      onPointerDown={event => {
        if (disabled || !grid.current) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { panel, x: event.clientX, width: grid.current.clientWidth, initial: value };
        setResizing(true);
      }}
      onPointerMove={event => {
        if (!drag.current) return;
        const { x, width, initial } = drag.current;
        resize(panel, initial + (event.clientX - x) / width * 100 * (panel === 'studio' ? -1 : 1));
      }}
      onPointerUp={event => { drag.current = null; setResizing(false); event.currentTarget.releasePointerCapture(event.pointerId); }}
      onLostPointerCapture={() => { drag.current = null; setResizing(false); }}
    ><span /></div>;
  };

  const panel = (name: Panel, content: ReactNode, actions?: ReactNode) => {
    const Icon = icons[name];
    const closed = collapsed[name];
    const CollapseIcon = name === 'studio' ? PanelRightClose : PanelLeftClose;
    const ExpandIcon = name === 'studio' ? PanelRightOpen : PanelLeftOpen;
    return <section id={`study-${name}`} aria-label={titles[name]} data-panel={name} data-collapsed={closed}
      className={styles.panel} data-mobile-active={tab === name}>
      <div className={styles.rail}>
        <button onClick={() => toggle(name)} aria-label={`Expand ${titles[name]}`} aria-expanded={false} aria-controls={`study-${name}-content`} title={`Expand ${titles[name]}`}>
          <Icon size={19} />{name === 'sources' && <span className={styles.count}>{selectedCount}</span>}
          <ExpandIcon size={15} />
        </button>
      </div>
      <header className={styles.panelHeader}>
        <div className={styles.panelTitle}><Icon size={16} /><h2>{name === 'sources' ? 'Sources' : titles[name]}</h2></div>
        <div className={styles.headerActions}>
          {actions}
          {name === 'chat' && <button aria-label={focus ? 'Exit focus mode' : 'Enter focus mode'} aria-pressed={focus}
            title={focus ? 'Restore previous layout' : 'Focus on chat'} onClick={() => { setFocus(!focus); setTab('chat'); }} className={styles.focusButton}>
            {focus ? <Minimize2 size={15} /> : <Maximize2 size={15} />}<span>{focus ? 'Restore' : 'Focus'}</span>
          </button>}
          <button className={styles.collapseButton} onClick={() => toggle(name)} aria-label={`Collapse ${titles[name]}`} aria-expanded={!closed} aria-controls={`study-${name}-content`} title={`Collapse ${titles[name]}`}><CollapseIcon size={16} /></button>
        </div>
      </header>
      <div id={`study-${name}-content`} className={styles.panelContent}>{content}</div>
    </section>;
  };

  return <div className={styles.workspace}>
    <div className={styles.tabs} role="tablist" aria-label="Study workspace panels">
      {(['sources', 'chat', 'studio'] as Panel[]).map(name => {
        const Icon = icons[name];
        return <button key={name} role="tab" aria-selected={tab === name} aria-controls={`study-${name}`} tabIndex={tab === name ? 0 : -1}
          onClick={() => setTab(name)} onKeyDown={event => {
            const names: Panel[] = ['sources', 'chat', 'studio'];
            const index = names.indexOf(name);
            const next = event.key === 'ArrowRight' ? names[(index + 1) % 3] : event.key === 'ArrowLeft' ? names[(index + 2) % 3] : event.key === 'Home' ? 'sources' : event.key === 'End' ? 'studio' : null;
            if (next) { event.preventDefault(); setTab(next); (event.currentTarget.parentElement?.children[names.indexOf(next)] as HTMLButtonElement)?.focus(); }
          }}><Icon size={16} />{name === 'sources' ? `Sources · ${selectedCount}` : name === 'chat' ? 'Chat' : 'Studio'}</button>;
      })}
    </div>
    <div ref={grid} className={styles.grid} style={variables} data-resizing={resizing}>
      {panel('sources', sources, sourceActions)}{separator('sources')}
      {panel('chat', chat)}{separator('studio')}{panel('studio', studio, studioActions)}
    </div>
  </div>;
}
