'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Sparkles,
  BookOpen,
  FileText,
  Search,
  CheckSquare,
  Square,
  Eye,
  Send,
  Plus,
  Layers,
  Zap,
  HelpCircle,
  Smile,
  Calculator,
  ArrowRight,
  ArrowLeft,
  X,
  RotateCw,
  History,
} from 'lucide-react';
import { DocumentViewer } from '@/components/learning/LazyDocumentViewer';
import { PersonalNotePreview } from '@/components/learning/PersonalNotePreview';
import { learningRequest, useLearningCatalog } from '@/components/learning/use-learning';
import { usePrivateDocuments } from '@/components/study/use-private-documents';
import { StudyWorkspace } from '@/components/study/StudyWorkspace';
import { studyPrompts } from '@/lib/learning/search-content';
import { requestStudy, type StudyReply } from '@/lib/learning/study-client';
import { StudyMarkdown } from '@/components/study/StudyMarkdown';
import { StudyPackPanel, useStudyPack } from '@/components/study/StudyPackPanel';
import { StudyExamPractice, StudyQuiz } from '@/components/study/StudyActivities';
import { wantsStudyPack } from '@/lib/learning/study-intent.mjs';
import { studyActivity } from '@/lib/learning/study-activities';
import { ArtifactView } from '@/components/study/ArtifactView';
import styles from '@/components/study/StudyWorkspace.module.css';
import { ReportIssue } from '@/components/experience/ReportIssue';
import { PageShell } from '@/components/layout/PageShell';
import { useAIAvailability } from '@/components/ai/use-ai-availability';
import { STUDIO_TOOLS } from '@/lib/constants';
import { StudyCitation, FlashcardItem, PracticeQuestionItem, ProblemSolverItem, StudioToolType, StudioArtifact } from '@/types';

interface SourceDocument {
  id: string;
  title: string;
  subject: string;
  subjectCode: string;
  unit: string;
  type: string;
  fileSize: string;
  pageCount: number;
  author: string;
  description: string;
  selected: boolean;
  chapterId?: string;
  personal?: boolean;
  documentStatus?: 'queued' | 'processing' | 'ready' | 'failed';
}


interface ChatMessage {
  id: string;
  requestId?: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: StudyCitation[];
  timestamp: string;
  sourceGaps?: string[];
  suggestedQuestions?: string[];
  quiz?: StudyReply['quiz'];
  practice?: StudyReply['practice'];
  generalAnswer?: string;
}

type ChatTurn = {
  requestId: string;
  question: string;
  conversationId: string | null;
  mode: string;
  selectedResourceIds: string[];
  chapterId?: string;
  rescueAttempt?: string;
};
type StudioResult = Pick<StudioArtifact, 'id' | 'tool_type' | 'title' | 'content'> & { citations: StudyCitation[] };

function SourceGaps({ names }: { names?: string[] }) {
  return names?.length ? <p className="mt-3 text-xs text-[var(--text-2)]">No readable index for {names.join(', ')}. These sources were skipped.</p> : null;
}

function StudyCompanionContent() {
  const searchParams = useSearchParams();
  const subjectParam = searchParams.get('subject');
  const chapterParam = searchParams.get('chapter');
  const rescueAttempt = searchParams.get('rescueAttempt') ?? undefined;
  const { data: learning, error: sourceError } = useLearningCatalog();
  const [chapterFilter, setChapterFilter] = useState(chapterParam || 'all');
  const [actionError, setActionError] = useState('');
  const [excerptQuery, setExcerptQuery] = useState('');
  const [excerptBusy, setExcerptBusy] = useState(false);
  const [excerptError, setExcerptError] = useState('');
  const [excerptResults, setExcerptResults] = useState<{ citation: StudyCitation; excerpt: string }[]>([]);
  const [excerptSources, setExcerptSources] = useState<{ id: string; title: string; status: string; searchable?: boolean }[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyRows, setHistoryRows] = useState<{ id: string; title: string; last_activity: string }[]>([]);


  // Sources State
  const [personalSources, setPersonalSources] = useState<SourceDocument[]>([]);
  const [sourceSelection, setSourceSelection] = useState<Record<string, boolean>>({});
  const [sourceSearch, setSourceSearch] = useState('');
  const [sourceView,setSourceView]=useState<'shared'|'personal'>('shared');
  const [rename,setRename]=useState<{id:string;title:string}|null>(null);
  const [subjectFilterChoice, setSourceSubjectFilter] = useState<string | null>(null);
  const sourceSubjectFilter = subjectFilterChoice ?? learning?.subjects.find(item=>item.slug===subjectParam)?.code ?? 'all';
  const [previewDoc, setPreviewDoc] = useState<{ source: SourceDocument; citation?: StudyCitation } | null>(null);
  const [guide, setGuide] = useState<{ source: SourceDocument; reply?: StudyReply; status?: string; failed?: boolean } | null>(null);
  const guideDialog = useRef<HTMLDialogElement>(null);
  const guideRequest = useRef<AbortController | null>(null);
  const deleting = useRef(new Set<string>());
  const [customNoteModalOpen, setCustomNoteModalOpen] = useState(false);
  const [customNoteTitle, setCustomNoteTitle] = useState('');
  const [addMode, setAddMode] = useState<'note' | 'document'>('note');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const privateDocuments = usePrivateDocuments();
  const [customNoteContent, setCustomNoteContent] = useState('');
  const aiAvailability = useAIAvailability();
  const aiBlocked = aiAvailability.loaded && !aiAvailability.enabled;

  let matchingCourseCount = 0;
  const sources: SourceDocument[] = [
    ...privateDocuments.documents.map(doc => {
      const id = `document-${doc.id}`;
      const description = doc.status === 'queued' ? 'Queued for processing'
        : doc.status === 'processing' ? 'Processing'
        : doc.status === 'failed' ? (doc.error === 'invalid_file' ? 'Failed · invalid file contents' : 'Failed · document could not be processed')
        : doc.indexed ? 'Ready · private document' : 'Ready to preview · no readable text';
      return {
        id, title: doc.title, subject: 'Your sources', subjectCode: 'MY-NOTES', unit: 'Personal',
        type: 'document', fileSize: 'Private', pageCount: doc.page_count, author: 'You', description,
        documentStatus: doc.status, personal: true, selected: doc.status === 'ready' && Boolean(sourceSelection[id]),
      };
    }),
    ...personalSources.map(source=>({...source, selected:sourceSelection[source.id] ?? source.selected})),
    ...(learning?.resources || []).filter(resource=>resource.accessible && resource.is_ai_enabled && resource.active_version_id).map((resource,index)=>{
      const subject=learning!.subjects.find(item=>item.id===resource.subject_id)!;
      const matches = !subjectParam || (subject.slug === subjectParam && (!chapterParam || resource.unit_id === chapterParam));
      const defaultSelected = subjectParam ? matches && matchingCourseCount++ < 12 : index < 2;
      return {id:resource.id,title:resource.title,subject:subject.name,subjectCode:subject.code,unit:learning!.chapters.find(item=>item.id===resource.unit_id)?.name||'',type:resource.file_kind,fileSize:resource.download_enabled === false ? 'Preview' : 'Download available',pageCount:0,author:resource.source_attribution,description:resource.description,chapterId:resource.unit_id||undefined,selected:sourceSelection[resource.id] ?? defaultSelected};
    }),
  ];
  useEffect(() => {
    const controller = new AbortController();
    learningRequest('/api/student/study-notes', { signal:controller.signal }).then(data => setPersonalSources(previous => [...previous.filter(s=>!data.notes.some((note:{id:string})=>note.id===s.id)),...data.notes.map((note:{id:string;title:string})=>({id:note.id,title:note.title,subject:'Your notes',subjectCode:'MY-NOTES',unit:'Personal',type:'notes',fileSize:'Private',pageCount:1,author:'You',description:'Private personal study note',personal:true,selected:false}))])).catch(()=>{if(!controller.signal.aborted)setActionError('Personal sources could not be loaded.');});
    return ()=>controller.abort();
  }, []);

  // Chat State
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const promptId = searchParams.get('prompt');
  const [activePromptId, setActivePromptId] = useState(promptId);
  const [inputQuestion, setInputQuestion] = useState(() => studyPrompts.find(item => item.id === promptId)?.prompt ?? '');
  if (activePromptId !== promptId) {
    setActivePromptId(promptId);
    const prompt = studyPrompts.find(item => item.id === promptId);
    if (prompt) setInputQuestion(prompt.prompt);
  }
  const [isLoading, setIsLoading] = useState(false);
  const [mode, setMode] = useState('learning');
  const [lastTurn, setLastTurn] = useState<ChatTurn | null>(null);
  const [chatStatus, setChatStatus] = useState('');
  const chatRequest = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const workspaceNavigation = useRef<{ openChat: () => void }>(null);
  const studyPack = useStudyPack();
  const subjectId = learning?.subjects.find(subject => subject.code === sourceSubjectFilter)?.id;

  async function openHistory() {
    if (historyOpen) {
      setHistoryOpen(false);
      return;
    }
    setHistoryOpen(true);
    setHistoryBusy(true);
    setActionError('');
    try {
      const result = await learningRequest('/api/study-companion/history');
      setHistoryRows(result.conversations);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Chat history could not be loaded.');
    } finally {
      setHistoryBusy(false);
    }
  }

  async function reopenConversation(id: string) {
    setHistoryBusy(true);
    setActionError('');
    try {
      const result = await learningRequest(`/api/study-companion/history?id=${encodeURIComponent(id)}`);
      const selection = new Set<string>(result.selectedResourceIds);
      setSourceSelection(Object.fromEntries([...sources.map(source => [source.id, false] as const), ...Array.from(selection, id => [id, true] as const)]));
      setMessages(result.messages);
      setConversationId(id);
      setLastTurn(null);
      setChatStatus('');
      setHistoryOpen(false);
      workspaceNavigation.current?.openChat();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'This conversation could not be opened.');
    } finally {
      setHistoryBusy(false);
    }
  }

  // Studio State
  const [activeStudioTool, setActiveStudioTool] = useState<StudioToolType | null>(null);
  const [studioLoading, setStudioLoading] = useState(false);
  const [activeArtifact, setActiveArtifact] = useState<StudioResult | null>(null);
  const [studioStatus, setStudioStatus] = useState('');
  const [studioGaps, setStudioGaps] = useState<string[]>([]);
  const [studioSelection, setStudioSelection] = useState<string[]>([]);
  const studioRequest = useRef<AbortController | null>(null);
  useEffect(() => () => {
    chatRequest.current?.abort();
    studioRequest.current?.abort();
    guideRequest.current?.abort();
  }, []);
  const guideOpen = Boolean(guide);
  useEffect(() => { if (guideOpen) guideDialog.current?.showModal(); }, [guideOpen]);
  const [flashcardIndex, setFlashcardIndex] = useState(0);
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);

  // Auto-scroll chat
  useEffect(() => {
    const viewport = messagesEndRef.current?.closest('[data-chat-scroll]');
    if (!viewport) return;
    // A finished answer is read from its first line, so the question goes to the top, not the end of the answer.
    const asked = [...viewport.querySelectorAll('[data-role="user"]')].pop();
    viewport.scrollTop = asked ? viewport.scrollTop + asked.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 12 : viewport.scrollHeight;
  }, [messages, isLoading, chatStatus]);

  // Source selections
  const toggleSource = (id: string) => {
    if (!sources.find(source => source.id === id)?.selected && selectedCount >= 12) {
      setActionError('Select up to 12 sources at a time.');
      return;
    }
    setActionError('');
    setExcerptResults([]);
    setExcerptSources([]);
    setExcerptError('');
    setSourceSelection(previous=>({...previous,[id]:!sources.find(source=>source.id===id)?.selected}));
  };
  const selectAllSources = (select: boolean) => {
    setExcerptResults([]);
    setExcerptSources([]);
    setExcerptError('');
    const ready=filteredSources.filter(source=>!source.documentStatus||source.documentStatus==='ready');
    const visible=new Set(ready.map(source=>source.id));
    const room=12-sources.filter(source=>source.selected&&!visible.has(source.id)).length;
    setSourceSelection(previous=>({...previous,...Object.fromEntries(ready.map((source,index)=>[source.id,select&&index<room]))}));
  };

  const selectedCount = sources.filter((s) => s.selected).length;
  const selectedResourceIds = sources.filter((s) => s.selected).map((s) => s.id);

  async function searchSelectedSources(event: React.FormEvent) {
    event.preventDefault();
    if (excerptBusy) return;
    if (!selectedResourceIds.length) {
      setExcerptError('Select at least one available source to search.');
      setExcerptResults([]);
      return;
    }
    const query = excerptQuery.trim();
    if (!query) {
      setExcerptError('Enter a topic or phrase to search in the selected sources.');
      return;
    }
    setExcerptBusy(true);
    setExcerptError('');
    setExcerptResults([]);
    try {
      const result = await learningRequest('/api/study-companion/search', {
        method: 'POST',
        body: JSON.stringify({ query, selectedResourceIds }),
      });
      setExcerptResults(result.results);
      setExcerptSources(result.sources);
    } catch (error) {
      setExcerptError(error instanceof Error ? error.message : 'Selected source search is unavailable.');
    } finally {
      setExcerptBusy(false);
    }
  }

  // Add custom student note as source
  const handleAddCustomNote = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!customNoteTitle.trim() || !customNoteContent.trim()) return;
    setActionError('');
    try {
      const data = await learningRequest('/api/student/study-notes', {method:'POST',body:JSON.stringify({title:customNoteTitle,content:customNoteContent})});
      setPersonalSources(previous => [{id:data.note.id,title:data.note.title,subject:'Your notes',subjectCode:'MY-NOTES',unit:'Personal',type:'notes',fileSize:'Private',pageCount:1,author:'You',description:'Private personal study note',personal:true,selected:selectedCount < 12},...previous]);
      setCustomNoteTitle('');setCustomNoteContent('');setCustomNoteModalOpen(false);setSourceView('personal');
    } catch(error) {setActionError(error instanceof Error ? error.message : 'Your note was not saved.');}
  };

  const closeGuide = () => {
    guideRequest.current?.abort();
    setGuide(null);
  };

  const deleteSource = async (source: SourceDocument) => {
    if (!source.personal || deleting.current.has(source.id) || !window.confirm(`Delete “${source.title}” from your personal sources?`)) return;
    deleting.current.add(source.id);
    setActionError('');
    try {
      if (source.documentStatus) await privateDocuments.remove(source.id);
      else await learningRequest(`/api/student/study-notes?id=${encodeURIComponent(source.id)}`, { method: 'DELETE' });
      setPersonalSources(previous => previous.filter(note => note.id !== source.id));
      setSourceSelection(previous => Object.fromEntries(Object.entries(previous).filter(([id]) => id !== source.id)));
      setPreviewDoc(previous => previous?.source.id === source.id ? null : previous);
      if (guide?.source.id === source.id) closeGuide();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'The source could not be deleted.');
    } finally {
      deleting.current.delete(source.id);
    }
  };

  const renameSource=async(source:SourceDocument,title:string)=>{
    setActionError('');
    try{
      if(source.documentStatus)await privateDocuments.rename(source.id,title);
      else{
        const data=await learningRequest('/api/student/study-notes?id='+encodeURIComponent(source.id),
          {method:'PATCH',body:JSON.stringify({title})});
        setPersonalSources(previous=>previous.map(item=>item.id===source.id?{...item,title:data.note.title}:item));
      }
      setRename(null);
    }catch(problem){setActionError(problem instanceof Error?problem.message:'This source could not be renamed.');}
  };

  const openGuide = async (source: SourceDocument) => {
    guideRequest.current?.abort();
    const controller = new AbortController();
    guideRequest.current = controller;
    setGuide({ source, status: 'Reading indexed passages…' });
    try {
      const reply = await requestStudy('guide', { selectedResourceIds: [source.id] }, controller.signal,
        status => setGuide({ source, status }));
      if (!controller.signal.aborted) setGuide({ source, reply });
    } catch (error) {
      if (!controller.signal.aborted) setGuide({ source, failed: true, status: error instanceof Error ? error.message : 'The guide could not be generated.' });
    }
  };

  const openCitation = (citation: StudyCitation) => {
    const source = sources.find(doc => doc.id === citation.resourceId);
    if (source) setPreviewDoc({ source, citation });
  };

  const answerMarkdown = (content: string, citations: StudyCitation[] = []) => {
    const available = new Map(citations.filter(citation => sources.some(doc => doc.id === citation.resourceId))
      .map(citation => [citation.id, citation]));
    return <StudyMarkdown citations={new Set(available.keys())}
      openCitation={id => { const citation = available.get(id); if (citation) openCitation(citation); }}>
      {content}
    </StudyMarkdown>;
  };

  const citationChips = (citations?: StudyCitation[]) => citations?.length ? (
    <div className={styles.citations}>
      {citations.map(citation => {
        const available = sources.some(doc => doc.id === citation.resourceId);
        const location = citation.paragraph ? `paragraph ${citation.paragraph}` : `page ${citation.pageNumber}`;
        return <button key={citation.id} type="button" disabled={!available} onClick={() => openCitation(citation)}
          title={`${citation.documentTitle} · ${available ? location : 'Source unavailable'}`}>
          <span>[{citation.id}]</span><span>{citation.documentTitle}</span>
          <span>{available ? location : 'Unavailable'}</span>
        </button>;
      })}
    </div>
  ) : null;

  const availableSelection = (ids: string[]) => ids.every(id => sources.some(source => source.id === id && (!source.documentStatus || source.documentStatus === 'ready')));

  const runChat = async (turn: ChatTurn) => {
    if (historyBusy || chatRequest.current || !availableSelection(turn.selectedResourceIds)) return;
    const makePack = !turn.rescueAttempt && studyActivity(turn.question) === 'answer' && wantsStudyPack(turn.question);
    if (makePack || studyPack.revise(turn.question, turn.requestId)) {
      setMessages(previous => previous.some(message => message.id === turn.requestId) ? previous
        : [...previous, { id: turn.requestId, role: 'user', content: turn.question, timestamp: 'Just now' }]);
      setChatStatus('');
      if (makePack) void studyPack.prepare({ question: turn.question, selectedResourceIds: turn.selectedResourceIds, subjectId });
      return;
    }
    const controller = new AbortController();
    chatRequest.current = controller;
    setLastTurn(turn);
    setChatStatus('Reading indexed passages…');
    setIsLoading(true);
    setMessages(previous => previous.some(message => message.id === turn.requestId) ? previous
      : [...previous, { id: turn.requestId, role: 'user', content: turn.question, timestamp: 'Just now' }]);
    try {
      const data = await requestStudy('chat', { ...turn, packAware: true }, controller.signal, setChatStatus);
      if (controller.signal.aborted) return;
      if (data.packIntent) {
        void studyPack.prepare({ question: turn.question, selectedResourceIds: turn.selectedResourceIds, subjectId, intent: data.packIntent });
        setChatStatus('');
        return;
      }
      if (data.clarification) {
        setMessages(previous => [...previous, { id: `${turn.requestId}-answer`, role: 'assistant', content: data.clarification!, timestamp: 'Just now' }]);
        setChatStatus('');
        return;
      }
      setConversationId(data.conversationId ?? null);
      setMessages(previous => {
        const id = `${turn.requestId}-answer`;
        return previous.some(message => message.id === id) ? previous : [...previous, {
          id, requestId: turn.requestId, role: 'assistant', content: data.answer, citations: data.citations,
          suggestedQuestions: data.suggestedQuestions, sourceGaps: data.sourceGaps, timestamp: 'Just now',
          quiz: data.quiz, practice: data.practice, generalAnswer: data.generalAnswer,
        }];
      });
      setChatStatus('');
    } catch (error) {
      setChatStatus(controller.signal.aborted ? 'Generation stopped.' : error instanceof Error ? error.message : 'The request failed. Retry this question.');
    } finally {
      chatRequest.current = null;
      setIsLoading(false);
    }
  };

  const handleSendMessage = (queryText?: string) => {
    const question = (queryText ?? inputQuestion).trim();
    if (!question || historyBusy || chatRequest.current || studyPack.busy) return;
    setInputQuestion('');
    void runChat({ question, mode, conversationId, selectedResourceIds, rescueAttempt,
      chapterId: chapterFilter === 'all' ? undefined : chapterFilter, requestId: crypto.randomUUID() });
  };

  const artifactMarkdown = (artifact: StudioResult) => {
    if (artifact.tool_type === 'notes') return artifact.content.notes_markdown || '';
    if (artifact.tool_type === 'revision' && artifact.content.revision_summary) {
      const r = artifact.content.revision_summary;
      return [
        `## Core Focus\n${r.core_concept}`,
        r.definitions?.length ? `## Essential Definitions\n${r.definitions.map(d => `- **${d.term}**: ${d.definition}`).join('\n')}` : '',
        r.top_traps?.length ? `## Top Exam Pitfalls\n${r.top_traps.map(t => `- ${t}`).join('\n')}` : '',
      ].filter(Boolean).join('\n\n');
    }
    if (artifact.tool_type === 'explain_simply' && artifact.content.plain_explanation) {
      const p = artifact.content.plain_explanation;
      return [
        `## ${p.headline}`,
        p.simple_analogy,
        p.key_takeaways?.length ? `### Key Takeaways\n${p.key_takeaways.map(k => `- ${k}`).join('\n')}` : '',
        p.common_misconception ? `### Common Misconception\n${p.common_misconception}` : '',
      ].filter(Boolean).join('\n\n');
    }
    return '';
  };

  const handleSaveArtifactAsNote = async (artifact: StudioResult) => {
    const content = artifactMarkdown(artifact).trim().slice(0, 20000);
    if (!content || savingNote || savedNoteId) return;
    setSavingNote(true);
    setActionError('');
    try {
      const title = (artifact.title || 'Saved Study Note').trim().slice(0, 200);
      const data = await learningRequest('/api/student/study-notes', {
        method: 'POST',
        body: JSON.stringify({ title, content }),
      });
      setPersonalSources(previous => [{
        id: data.note.id,
        title: data.note.title,
        subject: 'Your notes',
        subjectCode: 'MY-NOTES',
        unit: 'Personal',
        type: 'notes',
        fileSize: 'Private',
        pageCount: 1,
        author: 'You',
        description: 'Saved from AI Study Studio',
        personal: true,
        selected: selectedCount < 12,
      }, ...previous]);
      setSavedNoteId(data.note.id);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'The note could not be saved.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleLaunchStudioTool = async (toolType: StudioToolType, ids = selectedResourceIds) => {
    if (studioRequest.current || studyPack.busy || !ids.length || !availableSelection(ids)) return;
    const controller = new AbortController();
    studioRequest.current = controller;
    setActiveStudioTool(toolType);
    setStudioSelection(ids);
    setStudioLoading(true);
    setStudioStatus('Reading indexed passages…');
    setActiveArtifact(null);
    setSavedNoteId(null);
    setFlashcardIndex(0);
    setIsCardFlipped(false);
    try {
      const data = await requestStudy<{ artifact: StudioResult; sourceGaps: string[] }>('studio',
        { toolType, selectedResourceIds: ids, topic: 'Explain the selected course materials in their own subject context' },
        controller.signal, setStudioStatus);
      if (controller.signal.aborted) return;
      setActiveArtifact(data.artifact);
      setStudioGaps(data.sourceGaps);
      setStudioStatus('');
    } catch (error) {
      setStudioStatus(controller.signal.aborted ? 'Generation stopped.' : error instanceof Error ? error.message : 'The study artifact could not be generated.');
    } finally {
      studioRequest.current = null;
      setStudioLoading(false);
    }
  };

  const filteredSources = sources.filter((s) => {
    if(Boolean(s.personal)!==(sourceView==='personal'))return false;
    const matchesSearch =
      s.title.toLowerCase().includes(sourceSearch.toLowerCase()) ||
      s.subject.toLowerCase().includes(sourceSearch.toLowerCase()) ||
      s.unit.toLowerCase().includes(sourceSearch.toLowerCase());
    const matchesSubject =
      sourceSubjectFilter === 'all' || s.subjectCode === sourceSubjectFilter;
    return matchesSearch && (sourceView==='personal'||(matchesSubject&&(chapterFilter==='all'||s.chapterId===chapterFilter)));
  });

  return (
    <PageShell workspace>
      <div className={styles.page}>
        <div className={styles.pageHeader}>
          <div className={styles.pageHeading}>
            <Sparkles size={21} />
            <div><h1>AI Study Companion</h1><p>Your sources. A little more clarity.</p></div>
          </div>
          <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { workspaceNavigation.current?.openChat(); void studyPack.open(); }} disabled={studyPack.busy} className={styles.newSession}>Saved study pack</button>
          <button onClick={() => { setMessages([]); setConversationId(null); setLastTurn(null); setChatStatus(''); setActionError(''); }} disabled={isLoading || historyBusy} className={styles.newSession} title="Start a new conversation">
            <RotateCw size={14} /><span>New session</span>
          </button>
          </div>
        </div>
        {(sourceError || actionError || (!customNoteModalOpen && privateDocuments.error)) && <p role="alert" className="text-xs text-[var(--danger)]">{actionError || sourceError || privateDocuments.error}</p>}
        <StudyWorkspace selectedCount={selectedCount} navigationRef={workspaceNavigation}
          sourceActions={<><button type="button" aria-label="Chat history" title="Chat history" aria-expanded={historyOpen} disabled={historyBusy} onClick={() => void openHistory()}><History size={16} /></button><button onClick={() => setCustomNoteModalOpen(true)} aria-label="Add source" title="Add source"><Plus size={16} /></button></>}
          studioActions={activeArtifact ? <button onClick={() => setActiveArtifact(null)} className="text-xs" aria-label="Show all study tools" title="All tools"><ArrowLeft size={15} /></button> : undefined}
          sources={<>
            {historyOpen && <section className="space-y-2 border-b border-[var(--line)] p-3" aria-label="Chat history">
              <h2 className="text-xs font-semibold">Chat history</h2>
              {historyBusy && <Shimmer label="Loading conversations…" kind="text" />}
              {!historyBusy && !historyRows.length && <p className="text-xs text-[var(--text-2)]">No saved conversations yet.</p>}
              <ul className="max-h-52 space-y-1 overflow-y-auto">
                {historyRows.map(row => <li key={row.id}>
                  <button type="button" disabled={historyBusy || isLoading || studyPack.busy} onClick={() => void reopenConversation(row.id)}
                    className="block w-full rounded-lg p-2 text-left hover:bg-[var(--surface-3)] disabled:opacity-50" aria-current={row.id === conversationId ? 'true' : undefined}>
                    <span className="block truncate text-xs">{row.title}</span>
                    <time dateTime={row.last_activity} className="text-xs text-[var(--text-2)]">{new Date(row.last_activity).toLocaleString()}</time>
                  </button>
                </li>)}
              </ul>
            </section>}
            {/* Source Controls */}
            <div className={styles.sourceControls}>
              <div className="flex flex-wrap gap-1" aria-label="Source library">
                <button type="button" className={styles.newSession} aria-pressed={sourceView==='shared'} onClick={()=>setSourceView('shared')}>Shared Library</button>
                <button type="button" className={styles.newSession} aria-pressed={sourceView==='personal'} onClick={()=>setSourceView('personal')}>My Sources</button>
              </div>
              {sourceView==='personal'&&<p className="text-xs text-[var(--text-2)]">Only you can see these sources. Selected excerpts are sent to the configured AI service when you use AI.</p>}
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-2)]" />
                <input
                  type="text"
                  aria-label="Search course sources" placeholder="Search sources..."
                  value={sourceSearch}
                  onChange={(e) => setSourceSearch(e.target.value)}
                  className="w-full bg-[var(--bg)] border border-[var(--line)] focus:border-[var(--accent)] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[var(--text)] focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => selectAllSources(true)}
                    className="text-[var(--accent-text)] hover:underline font-semibold"
                  >
                    Select All
                  </button>
                  <span className="text-[var(--line)]">•</span>
                  <button
                    onClick={() => selectAllSources(false)}
                    className="text-[var(--text-2)] hover:text-[var(--text)] font-semibold"
                  >
                    Clear
                  </button>
                </div>
                {sourceView==='shared'&&<><select aria-label="Filter by subject"
                  value={sourceSubjectFilter}
                  onChange={(e) => { setSourceSubjectFilter(e.target.value); setChapterFilter('all'); }}
                  className="bg-[var(--bg)] border border-[var(--line)] text-xs text-[var(--text-2)] rounded px-1.5 py-0.5 focus:outline-none"
                >
                  <option value="all">All Subjects</option>
                  {learning?.subjects.map(subject => <option key={subject.id} value={subject.code}>{subject.name}</option>)}
                </select>
                <select aria-label="Filter by chapter" value={chapterFilter} onChange={e=>setChapterFilter(e.target.value)} className="w-full rounded border border-[var(--line)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--text-2)]"><option value="all">All chapters</option>{learning?.chapters.filter(c=>sourceSubjectFilter==='all'||learning.subjects.some(s=>s.id===c.subject_id&&s.code===sourceSubjectFilter)).map(c=><option key={c.id} value={c.id}>Chapter {c.display_label?.trim() || c.unit_number} · {c.name}</option>)}</select></>}
              </div>
            </div>

            {/* Sources List */}
            <div className={styles.sourceList}>
              {filteredSources.length === 0 && <p className={styles.sourceEmpty}>No sources match your search.</p>}
              {filteredSources.map((doc) => (
                <div
                  key={doc.id}
                  data-selected={doc.selected} className={styles.sourceRow}
                >
                  {rename?.id===doc.id&&<form className="mb-2 grid gap-1" onSubmit={event=>{event.preventDefault();void renameSource(doc,rename.title);}}>
                    <input aria-label="New source name" required maxLength={200} value={rename.title} className="min-w-0 rounded border border-[var(--line-strong)] bg-[var(--bg)] p-1 text-xs" onChange={event=>setRename({id:doc.id,title:event.target.value})}/>
                    <div className="flex gap-2 text-xs"><button className="text-[var(--accent-text)]">Save name</button><button type="button" onClick={()=>setRename(null)}>Cancel</button></div>
                  </form>}
                  <div className="flex items-start gap-2.5">
                    <button
                      onClick={() => toggleSource(doc.id)} disabled={Boolean(doc.documentStatus && doc.documentStatus !== 'ready')} role="checkbox" aria-checked={doc.selected} aria-label={`Select ${doc.title}`}
                      className={`${styles.sourceCheck} mt-0.5 shrink-0 text-[var(--accent)]`}
                    >
                      {doc.selected ? (
                        <CheckSquare className="w-4 h-4 fill-[var(--accent)]" />
                      ) : (
                        <Square className="w-4 h-4 text-[var(--text-2)]" />
                      )}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="text-xs font-mono font-bold px-1.5 py-0.2 rounded bg-[var(--surface-3)] text-[var(--accent-text)]">
                          {doc.subjectCode}
                        </span>
                        <span className="text-xs text-[var(--text-2)] truncate">{doc.unit}</span>
                      </div>
                      <h4 className={styles.sourceFilename}>
                        {doc.title}
                      </h4>
                      <div className={styles.sourceMeta}>
                        <span>{excerptSources.find(source => source.id === doc.id)?.status ?? (doc.documentStatus ? doc.description : doc.personal ? 'Private note · searchable text' : 'Published source · index status checked during search')}</span>
                        <div className="flex flex-wrap gap-x-2 gap-y-1">
                          {(!doc.documentStatus || doc.documentStatus === 'ready') && <><button onClick={() => setPreviewDoc({ source: doc })} className="hover:text-[var(--accent-text)] flex items-center gap-1 font-semibold">
                            <Eye size={12} /> Preview
                          </button>
                          <button onClick={() => void openGuide(doc)} className="hover:text-[var(--accent-text)] font-semibold">Source Guide</button></>}
                          {doc.personal && <><button type="button" onClick={()=>setRename({id:doc.id,title:doc.title})} className="font-semibold hover:text-[var(--accent-text)]">Rename</button><button onClick={() => void deleteSource(doc)} className="hover:text-[var(--danger)] font-semibold">Delete source</button></>}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>


          </>}
          chat={<>
            <div className={styles.chatScroll} data-chat-scroll role="log" aria-label="Study conversation" aria-live="polite" aria-busy={isLoading}>
              <div className={styles.readingWidth}>
                <section className="mb-4 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3" aria-label="Search selected source excerpts">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div><h2 className="text-sm font-semibold">Search source excerpts</h2><p className="text-xs text-[var(--text-2)]">Deterministic search of selected, accessible indexed materials and personal notes. No AI call is made.</p></div>
                    <span className="text-xs text-[var(--text-2)]">{selectedCount} selected</span>
                  </div>
                  <form onSubmit={searchSelectedSources} className="flex gap-2">
                    <input aria-label="Search selected source excerpts" maxLength={300} value={excerptQuery} onChange={event => setExcerptQuery(event.target.value)} placeholder="Search a topic or phrase…" className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]" />
                    <button type="submit" disabled={excerptBusy} className="rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--on-accent)] disabled:opacity-50">{excerptBusy ? 'Searching…' : 'Search'}</button>
                  </form>
                  {excerptError && <p role="alert" className="mt-2 text-xs text-[var(--danger)]">{excerptError}</p>}
                  {!!excerptSources.length && <ul className="mt-2 space-y-1" aria-label="Selected source processing status">
                    {excerptSources.map(source => <li key={source.id} className="flex flex-wrap justify-between gap-2 text-xs text-[var(--text-2)]"><span className="truncate">{source.title}</span><span>{source.status}</span></li>)}
                  </ul>}
                  {!!excerptQuery.trim() && !excerptBusy && !excerptError && excerptSources.length > 0 && excerptResults.length === 0 && <p role="status" className="mt-2 text-xs text-[var(--text-2)]">No matching indexed excerpts were found. Check the source processing status or try different words.</p>}
                  {!!excerptResults.length && <ol className="mt-3 space-y-2" aria-label="Source search results">
                    {excerptResults.map(({ citation, excerpt }) => {
                      const source = sources.find(item => item.id === citation.resourceId);
                      const chapter = learning?.chapters.find(item => item.id === source?.chapterId);
                      const subject = chapter && learning?.subjects.find(item => item.id === chapter.subject_id);
                      const topics = learning?.topics.filter(item => item.unit_id === chapter?.id) ?? [];
                      return <li key={`${citation.resourceId}-${citation.pageNumber}-${citation.paragraph}-${citation.id}`} className="rounded-lg border border-[var(--line)] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--accent-text)]">{citation.documentTitle} · {citation.paragraph ? `paragraph ${citation.paragraph}` : `page ${citation.pageNumber}`}</span>
                          {citation.resourceId && <button type="button" onClick={() => source && setPreviewDoc({ source, citation })} className="font-semibold text-[var(--accent-text)] hover:underline">Open source</button>}
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-[var(--text)]">{excerpt}</p>
                        {chapter && subject && <p className="mt-2 text-xs text-[var(--text-2)]">Related: <Link className="text-[var(--accent-text)] hover:underline" href={`/subjects/${subject.slug}/chapters/${chapter.id}`}>Chapter {chapter.display_label?.trim() || chapter.unit_number} · {chapter.name}</Link>{topics.length > 0 && <> · Topics: {topics.slice(0, 4).map(topic => topic.name).join(', ')}</>}</p>}
                      </li>;
                    })}
                  </ol>}
                </section>
                {messages.length === 0 && <div className={styles.welcome}>
                  <div className={styles.welcomeIcon}><Sparkles size={23} /></div>
                  <h3>What are we learning today?</h3>
                  <p>Ask a question. Connect the dots. Make it click.</p>
                  <div className={styles.suggestions}>
                    {studyPrompts.map(({ id, title, prompt }) => <button key={id} disabled={selectedCount === 0 || isLoading || aiBlocked} onClick={() => handleSendMessage(prompt)}>{title}<ArrowRight size={14} /></button>)}
                  </div>
                </div>}
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div className={styles.message} data-role={msg.role}>
                    {msg.role === 'assistant' && <div className={styles.messageLabel}><Sparkles size={14} />Companion <span>· {msg.timestamp}</span></div>}
                    {msg.role === 'assistant' ? msg.content && answerMarkdown(msg.content, msg.citations) : <div className={styles.messageText}>{msg.content}</div>}
                    {msg.quiz && <StudyQuiz questions={msg.quiz} citations={msg.citations ?? []} render={answerMarkdown} />}
                    {msg.practice && <StudyExamPractice items={msg.practice} citations={msg.citations ?? []} render={answerMarkdown} />}
                    {msg.generalAnswer && <section className="my-3 min-w-0 rounded-lg border border-[var(--line-strong)] p-3" aria-label="General explanation">
                      <h3 className="mb-1 text-sm font-semibold">General explanation</h3>
                      {answerMarkdown(msg.generalAnswer)}
                    </section>}

                    <SourceGaps names={msg.sourceGaps} />
                    {!msg.quiz && !msg.practice && citationChips(msg.citations)}
                    {msg.requestId && <ReportIssue context={{ page: '/study-companion', category: 'ai', reference: msg.requestId }} />}
                    {msg === messages.at(-1) && !!msg.suggestedQuestions?.length && (
                      <div className={`${styles.suggestions} mt-3`}>
                        {msg.suggestedQuestions.map(question => <button key={question} disabled={isLoading || studyPack.busy} onClick={() => handleSendMessage(question)}>{question}<ArrowRight size={14} /></button>)}
                      </div>
                    )}
                  </div>
                </div>
              ))}


                {chatStatus && <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4" role={isLoading ? 'status' : 'alert'}>
                  {isLoading ? (
                    <div className="space-y-2.5">
                      <p className="text-sm font-medium text-[var(--text)]">Reading your notes... {chatStatus !== 'Reading your notes...' ? `(${chatStatus})` : ''}</p>
                      <div className="h-3 w-3/4 rounded bg-[var(--surface-3)]" />
                      <div className="h-3 w-full rounded bg-[var(--surface-3)]" />
                      <div className="h-3 w-2/3 rounded bg-[var(--surface-3)]" />
                    </div>
                  ) : (
                    <p className="text-sm text-[var(--danger)]">{chatStatus}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-2)]">
                    {isLoading ? <button type="button" className="min-h-9 rounded-lg border border-[var(--line)] px-3 py-1 font-medium text-[var(--text)] hover:border-[var(--accent)]" onClick={() => chatRequest.current?.abort()}>Stop</button>
                      : lastTurn && (availableSelection(lastTurn.selectedResourceIds)
                        ? <button type="button" className="min-h-9 rounded-lg border border-[var(--line)] px-3 py-1 font-medium text-[var(--text)] hover:border-[var(--accent)]" onClick={() => void runChat(lastTurn)}>Retry</button>
                        : <span>Choose another source and send a new question.</span>)}
                  </div>
                </div>}
                <StudyPackPanel state={studyPack} renderNotes={(notes, citations) => <>{answerMarkdown(notes, citations)}{citationChips(citations)}</>} />
                <div ref={messagesEndRef} />
              </div>
            </div>
            <div className={styles.composer}>
              {aiBlocked && <p role="status" className="mb-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--warning)]">
                AI chat and Studio generation are temporarily unavailable ({aiAvailability.message ?? 'pending administrator approval'}). Source search, course materials, personal notes, and chat history remain available.
              </p>}
              <form onSubmit={(event) => { event.preventDefault(); handleSendMessage(); }}>
                <textarea rows={1} aria-label="Ask about your sources" placeholder={aiBlocked ? 'AI chat is temporarily unavailable — use Source Search above.' : selectedCount === 0 ? 'Ask a question or choose course sources…' : 'Ask about your sources…'}
                  value={inputQuestion} disabled={historyBusy || isLoading || studyPack.busy || aiBlocked} onChange={(event) => setInputQuestion(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); handleSendMessage(); } }} />
                <button type="submit" aria-label="Send message" disabled={!inputQuestion.trim() || historyBusy || isLoading || studyPack.busy || aiBlocked}><Send size={17} /></button>
              </form>
              <div className={styles.composerMeta}>
                <span><BookOpen size={11} />{selectedCount} {selectedCount === 1 ? 'source' : 'sources'} selected</span>
                <label>Answer style <select value={mode} onChange={event => setMode(event.target.value)}>
                  <option value="learning">Learning Guide</option>
                  <option value="quick">Quick Answer</option>
                  <option value="exam">Exam Revision</option>
                </select></label>
              </div>
            </div>
          </>}
          studio={<div className={styles.studioBody}><ArtifactView key={activeArtifact?.tool_type || 'tools'} active={Boolean(activeArtifact)}>
              {studioLoading ? (
                <div className="h-full flex flex-col justify-center p-6 space-y-3">
                  <p className="text-sm font-medium text-[var(--text)]">Reading your notes...</p>
                  <div className="h-3 w-4/5 rounded bg-[var(--surface-3)]" />
                  <div className="h-3 w-full rounded bg-[var(--surface-3)]" />
                  <div className="h-3 w-2/3 rounded bg-[var(--surface-3)]" />
                  <div className={styles.requestStatus} role="status">
                    <span>{studioStatus}</span>
                    <button onClick={() => studioRequest.current?.abort()}>Stop</button>
                  </div>
                </div>
              ) : activeArtifact ? (
                <div className="space-y-4 animate-in fade-in duration-300">
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-[var(--line)]">
                    <div>
                      <span className="text-xs font-bold text-[var(--accent-text)] uppercase tracking-wider">
                        {activeArtifact.tool_type.replace('_', ' ')}
                      </span>
                      <h3 className="font-extrabold text-sm text-[var(--text)]">
                        {activeArtifact.title}
                      </h3>
                    </div>
                    {['notes', 'revision', 'explain_simply'].includes(activeArtifact.tool_type) && (
                      <button
                        type="button"
                        onClick={() => void handleSaveArtifactAsNote(activeArtifact)}
                        disabled={savingNote || Boolean(savedNoteId)}
                        className="shrink-0 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] hover:border-[var(--accent)] disabled:opacity-60 transition-colors"
                      >
                        {savedNoteId ? 'Saved to My Notes' : savingNote ? 'Saving…' : 'Save to My Notes'}
                      </button>
                    )}
                  </div>

                  <SourceGaps names={studioGaps} />
                  {citationChips(activeArtifact.citations)}
                  {/* Render based on tool type */}
                  {activeArtifact.tool_type === 'flashcards' && activeArtifact.content.flashcards && (
                    <div className="space-y-4">
                      {/* Interactive Flip Card */}
                      {(() => {
                        const cards: FlashcardItem[] = activeArtifact.content.flashcards;
                        const currentCard = cards[flashcardIndex];
                        return (
                          <div className="space-y-3">
                            <div
                              role="button" tabIndex={0} aria-label={isCardFlipped ? 'Show flashcard question' : 'Reveal flashcard answer'}
                              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setIsCardFlipped(!isCardFlipped); } }}
                              onClick={() => setIsCardFlipped(!isCardFlipped)}
                              className="cursor-pointer min-h-[220px] rounded-2xl p-6 bg-[var(--bg)] border border-[var(--line)] hover:border-[var(--accent)] transition-all flex flex-col justify-between shadow-lg relative group"
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-[var(--accent-text)] uppercase">
                                  {isCardFlipped ? 'Answer & Core Principle' : 'Question Prompt'}
                                </span>
                                <span className="text-[var(--text-2)]">Click card to flip</span>
                              </div>

                              <div className="text-center my-auto py-4">
                                {isCardFlipped ? (
                                  <div className="space-y-2">
                                    <div className="text-xs font-semibold text-[var(--text)] leading-relaxed">
                                      {currentCard.answer}
                                    </div>
                                    <div className="inline-block px-2.5 py-1 rounded bg-[var(--accent-soft)] border border-[var(--accent)] text-xs font-bold text-[var(--accent-text)]">
                                      Principle: {currentCard.key_principle}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="text-sm font-bold text-[var(--text)] leading-relaxed">
                                    {currentCard.question}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center justify-between text-xs text-[var(--text-2)] pt-2 border-t border-[var(--line)]">
                                <span>Card {flashcardIndex + 1} of {cards.length}</span>
                                <span>{currentCard.citation}</span>
                              </div>
                            </div>

                            {/* Card Navigation */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <button
                                disabled={flashcardIndex === 0}
                                onClick={() => {
                                  setFlashcardIndex(flashcardIndex - 1);
                                  setIsCardFlipped(false);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] disabled:opacity-40"
                              >
                                Previous
                              </button>
                              <button
                                onClick={() => setIsCardFlipped(!isCardFlipped)}
                                className="px-4 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent)]/90 text-[var(--on-accent)] text-xs font-bold shadow-md"
                              >
                                {isCardFlipped ? 'Show Question' : 'Reveal Answer'}
                              </button>
                              <button
                                disabled={flashcardIndex === cards.length - 1}
                                onClick={() => {
                                  setFlashcardIndex(flashcardIndex + 1);
                                  setIsCardFlipped(false);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] disabled:opacity-40"
                              >
                                Next
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {activeArtifact.tool_type === 'notes' && (
                    <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs text-[var(--text)] whitespace-pre-line leading-relaxed font-sans prose prose-invert prose-xs max-w-none">
                      {answerMarkdown(activeArtifact.content.notes_markdown || '', activeArtifact.citations)}
                    </div>
                  )}

                  {activeArtifact.tool_type === 'revision' && activeArtifact.content.revision_summary && (
                    <div className="space-y-3 text-xs">
                      <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
                        <div className="text-xs font-bold text-[var(--danger)] uppercase mb-1">Core Focus</div>
                        <p className="text-[var(--text)]">{activeArtifact.content.revision_summary.core_concept}</p>
                      </div>

                      <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-2">
                        <div className="text-xs font-bold text-[var(--accent-text)] uppercase">Essential Definitions</div>
                        {activeArtifact.content.revision_summary.definitions.map((d: {term: string; definition: string}, i: number) => (
                          <div key={i} className="text-xs">
                            <span className="font-bold text-[var(--text)]">{d.term}:</span>{' '}
                            <span className="text-[var(--text-2)]">{d.definition}</span>
                          </div>
                        ))}
                      </div>

                      <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-1.5">
                        <div className="text-xs font-bold text-[var(--warning-text)] uppercase">Top Exam Pitfalls</div>
                        {activeArtifact.content.revision_summary.top_traps.map((t: string, i: number) => (
                          <div key={i} className="text-xs text-[var(--text)] flex items-start gap-1.5">
                            <span className="text-[var(--warning-text)]">•</span>
                            <span>{t}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeArtifact.tool_type === 'questions' && activeArtifact.content.practice_questions && (
                    <div className="space-y-3 text-xs">
                      {activeArtifact.content.practice_questions.map((q: PracticeQuestionItem, idx: number) => (
                        <div key={idx} className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-2">
                          <div className="font-bold text-[var(--text)]">Q{idx + 1}: {q.question}</div>
                          {q.scenario && <div className="text-xs text-[var(--text-2)] italic">{q.scenario}</div>}
                          <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-xs space-y-1">
                            <div className="text-xs font-bold text-[var(--accent-text)] uppercase">Marking Scheme:</div>
                            {q.marking_scheme.map((m, mIdx) => (
                              <div key={mIdx} className="text-[var(--text-2)]">• {m}</div>
                            ))}
                          </div>
                          <div className="p-2.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)] text-xs text-[var(--text)]">
                            <div className="text-xs font-bold text-[var(--accent-text)] uppercase mb-1">Worked Solution:</div>
                            <div className="whitespace-pre-line font-mono text-xs">{q.solution}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeArtifact.tool_type === 'explain_simply' && activeArtifact.content.plain_explanation && (
                    <div className="space-y-3 text-xs">
                      <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-2">
                        <h4 className="font-bold text-[var(--accent-text)] text-sm">
                          {activeArtifact.content.plain_explanation.headline}
                        </h4>
                        <div className="p-3 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-xs text-[var(--text)] leading-relaxed">
                          {activeArtifact.content.plain_explanation.simple_analogy}
                        </div>
                        <div className="space-y-1 pt-2">
                          <div className="text-xs font-bold text-[var(--accent-text)] uppercase">Key Takeaways:</div>
                          {activeArtifact.content.plain_explanation.key_takeaways.map((k: string, i: number) => (
                            <div key={i} className="text-xs text-[var(--text-2)] flex items-start gap-1.5">
                              <span className="text-[var(--accent)]">✓</span>
                              <span>{k}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeArtifact.tool_type === 'problem_solver' && activeArtifact.content.problem_solution && (
                    <div className="space-y-3 text-xs">
                      {(() => {
                        const prob: ProblemSolverItem = activeArtifact.content.problem_solution;
                        return (
                          <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-3">
                            <div className="font-bold text-[var(--text)] text-sm">{prob.title}</div>
                            <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-xs text-[var(--text-2)]">
                              {prob.problem_statement}
                            </div>
                            <div className="space-y-2 pt-1">
                              {prob.steps.map((st) => (
                                <div key={st.step_number} className="p-2.5 rounded-lg bg-[var(--bg)] border border-[var(--line)] space-y-1">
                                  <div className="font-bold text-[var(--accent-text)] text-xs">
                                    Step {st.step_number}: {st.instruction}
                                  </div>
                                  <div className="text-xs text-[var(--text-2)]">{st.rationale}</div>
                                  <div className="p-2 rounded bg-[var(--surface)] text-xs font-mono text-[var(--text)] whitespace-pre-line">
                                    {st.output}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  {studioStatus && <div className={styles.requestStatus} role="alert">
                    <span>{studioStatus}</span>
                    {activeStudioTool && availableSelection(studioSelection) && <button onClick={() => void handleLaunchStudioTool(activeStudioTool, studioSelection)}>Retry</button>}
                  </div>}
                  <p className={styles.studioIntro}>Turn your selected sources into something you can study.</p>
                  <div className={styles.toolGrid}>
                    <button type="button" disabled={isLoading || studyPack.busy || aiBlocked} className={styles.tool} onClick={() => {
                      workspaceNavigation.current?.openChat();
                      handleSendMessage('Quiz me on the selected material.');
                    }}>
                      <HelpCircle size={18} /><span>Interactive Quiz</span>
                    </button>
                    {STUDIO_TOOLS.map((tool) => {
                      const Icon = tool.id === 'flashcards' ? Layers : tool.id === 'notes' ? FileText : tool.id === 'revision' ? Zap : tool.id === 'questions' ? HelpCircle : tool.id === 'explain_simply' ? Smile : Calculator;
                      return <button key={tool.id} title={tool.description} aria-label={tool.title} aria-pressed={activeStudioTool === tool.id}
                        disabled={selectedCount === 0 || aiBlocked} onClick={() => handleLaunchStudioTool(tool.id as StudioToolType)} className={styles.tool}>
                        <Icon size={18} /><span>{tool.title}</span>
                      </button>;
                    })}
                  </div>
                  <p className={styles.studioTip}>Made from your sources.<br />Choose a tool to get started. Hover over a tool to learn more.</p>
                </div>
              )}

          </ArtifactView></div>}
        />

        {guide && <dialog ref={guideDialog} aria-label="Source Guide" onCancel={closeGuide}
          className="m-auto w-[calc(100%-24px)] max-w-2xl max-h-[85dvh] rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 text-[var(--text)] backdrop:bg-black/80">
          <header className="mb-4 flex items-start justify-between gap-3">
            <div><h2 className="font-semibold">Source Guide</h2><p className="text-sm text-[var(--text-2)]">{guide.source.title}</p></div>
            <button onClick={closeGuide} aria-label="Close Source Guide"><X size={18} /></button>
          </header>
          {guide.reply ? <>
            {answerMarkdown(guide.reply.answer, guide.reply.citations)}
            {citationChips(guide.reply.citations)}
            <SourceGaps names={guide.reply.sourceGaps} />
            {!!guide.reply.suggestedQuestions?.length && <div className="mt-4 text-sm">
              <h3 className="font-medium">Questions to explore</h3>
              <ul className="list-disc pl-5">{guide.reply.suggestedQuestions.map(question => <li key={question}>{question}</li>)}</ul>
            </div>}
          </> : <div className={styles.requestStatus} role={guide.failed ? 'alert' : 'status'}>
            <span>{guide.status}</span>
            {guide.failed ? <button onClick={() => void openGuide(guide.source)}>Retry</button>
              : <button onClick={() => {
                guideRequest.current?.abort();
                setGuide({ source: guide.source, status: 'Generation stopped.', failed: true });
              }}>Stop</button>}
          </div>}
        </dialog>}
        {previewDoc && (previewDoc.source.personal && !previewDoc.source.documentStatus
          ? <PersonalNotePreview id={previewDoc.source.id} paragraph={previewDoc.citation?.paragraph} onClose={() => setPreviewDoc(null)} />
          : <DocumentViewer key={previewDoc.source.id} resourceId={previewDoc.source.id} privateDocument={Boolean(previewDoc.source.documentStatus)}
              activeVersion={learning?.resources.find(resource => resource.id === previewDoc.source.id && resource.file_kind !== 'link')?.active_version_id ?? (previewDoc.source.documentStatus ? previewDoc.source.id : undefined)} initialPage={previewDoc.citation?.pageNumber ?? undefined}
              expectedVersion={previewDoc.citation?.versionId ?? undefined} onClose={() => setPreviewDoc(null)} />)}
        {/* Modal: Custom Note Source */}
        {customNoteModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="w-full max-w-md bg-[var(--surface)] border border-[var(--line)] rounded-2xl overflow-hidden shadow-2xl p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
                <div className="flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[var(--accent)]" />
                  <h3 className="font-extrabold text-sm text-[var(--text)]">Add a personal source</h3>
                </div>
                <button
                  onClick={() => setCustomNoteModalOpen(false)}
                  disabled={privateDocuments.uploading}
                  className="p-1 text-[var(--text-2)] hover:text-[var(--text)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex gap-2 text-xs">
                <button type="button" aria-pressed={addMode === 'note'} disabled={privateDocuments.uploading} onClick={() => setAddMode('note')} className={styles.newSession}>Type or paste notes</button>
                <button type="button" aria-pressed={addMode === 'document'} disabled={privateDocuments.uploading} onClick={() => setAddMode('document')} className={styles.newSession}>Upload document</button>
              </div>
              {addMode === 'document' ? <form className="space-y-3 text-xs" onSubmit={async event => {
                event.preventDefault();
                if (uploadFile && await privateDocuments.upload(uploadFile)) {
                  setSourceView('personal');
                  setUploadFile(null);
                  setCustomNoteModalOpen(false);
                  setSourceSubjectFilter('MY-NOTES');
                  setChapterFilter('all');
                  setSourceSearch('');
                }
              }}>
                <label className="block space-y-2">
                  <span className="block font-semibold">Choose a file</span>
                  <input type="file" accept=".pdf,.ppt,.pptx,.docx,.txt,.jpg,.jpeg,.png" required disabled={privateDocuments.uploading}
                    onChange={event => setUploadFile(event.target.files?.[0] || null)} />
                </label>
                <p className="text-[var(--text-2)]">PDF, PPT, PPTX, DOCX, TXT, JPG or PNG. Up to 20 MB per file and 100 MB per account.</p>
                {privateDocuments.error && <p role="alert" className="text-[var(--danger)]">{privateDocuments.error}</p>}
                <button type="submit" disabled={!uploadFile || privateDocuments.uploading} className="rounded-lg bg-[var(--accent)] px-4 py-2 font-bold text-[var(--on-accent)] disabled:opacity-50">
                  {privateDocuments.uploading ? 'Uploading…' : 'Upload and process'}
                </button>
              </form> : <form onSubmit={handleAddCustomNote} className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold text-[var(--text-2)] block mb-1">Note Title</label>
                  <input
                    type="text"
                    required
                    maxLength={200} placeholder="e.g. Class 4 Lecture Notes on Goodwill"
                    value={customNoteTitle}
                    onChange={(e) => setCustomNoteTitle(e.target.value)}
                    className="w-full bg-[var(--bg)] border border-[var(--line)] focus:border-[var(--accent)] rounded-xl px-3 py-2 text-[var(--text)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[var(--text-2)] block mb-1">Lecture Text / Transcription</label>
                  <textarea
                    maxLength={20000} rows={5}
                    required
                    placeholder="Paste textbook excerpt or class discussion notes here..."
                    value={customNoteContent}
                    onChange={(e) => setCustomNoteContent(e.target.value)}
                    className="w-full bg-[var(--bg)] border border-[var(--line)] focus:border-[var(--accent)] rounded-xl p-3 text-[var(--text)] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCustomNoteModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)] font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] font-bold hover:bg-[var(--accent)]/90 transition-all"
                  >
                    Add as AI Source
                  </button>
                </div>
              </form>}
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

export default function StudyCompanionPage() {
  return (
    <Suspense fallback={<Shimmer label="Opening the study companion…" kind="chat" className="p-6" />}>
      <StudyCompanionContent />
    </Suspense>
  );
}

