// ============================================
// LOCKD.IN — Design Tokens & Constants
// ============================================

export const APP_NAME = 'LOCKD.IN';
export const APP_TAGLINE = 'Your semester. Your study zone. Lock in.';
export const APP_DESCRIPTION =
  'A focused academic workspace for BBA students at TAPMI Bengaluru, with organized course materials, a student Notes Vault, and exam planning tools.';

// --- Design Tokens ---
export const colors = {
  background: '#111218',
  surface: '#1D1F26',
  surfaceHover: '#252730',
  border: '#2A2C35',
  borderHover: '#3A3C45',
  accent: '#B6F36A',
  accentMuted: '#8BC34A',
  secondary: '#A78BFA',
  secondaryMuted: '#7C5FD1',
  coral: '#FF826C',
  text: '#F1F2F4',
  textMuted: '#9B9CAA',
  textDim: '#6B6C7A',
  success: '#4ADE80',
  warning: '#FBBF24',
  error: '#F87171',
  info: '#60A5FA',
} as const;

// --- Navigation ---
export const STUDENT_NAV = [
  { title: 'Dashboard', href: '/dashboard', icon: 'LayoutDashboard' },
  { title: 'Subjects', href: '/subjects', icon: 'BookOpen' },
  { title: 'The Vault', href: '/vault', icon: 'Archive' },
  { title: 'AI Study Companion', href: '/study-companion', icon: 'Sparkles' },
  { title: 'Rescue Kit', href: '/rescue-kit', icon: 'LifeBuoy' },
  { title: "Topper's Corner", href: '/toppers', icon: 'Trophy' },
  { title: 'Doubt Drop', href: '/doubts', icon: 'MessageCircleQuestion' },
  { title: 'Quiz Arena', href: '/quiz', icon: 'Brain' },
  { title: 'Battle Arena', href: '/arena', icon: 'Swords' },
  { title: 'Leaderboard', href: '/leaderboard', icon: 'Medal' },
] as const;

export const STUDENT_BOTTOM_NAV = [
  { title: 'Home', href: '/dashboard', icon: 'LayoutDashboard' },
  { title: 'Subjects', href: '/subjects', icon: 'BookOpen' },
  { title: 'AI Companion', href: '/study-companion', icon: 'Sparkles' },
  { title: 'Battle', href: '/arena', icon: 'Swords' },
  { title: 'More', href: '#', icon: 'Menu' },
] as const;

export const ADMIN_NAV = [
  { title: 'Overview', href: '/admin', icon: 'LayoutDashboard' },
  { title: 'Subjects', href: '/admin/subjects', icon: 'BookOpen' },
  { title: 'Resources', href: '/admin/resources', icon: 'Archive' },
  { title: 'AI Study Companion', href: '/admin/study-companion', icon: 'Sparkles' },
  { title: 'Rescue Kit', href: '/admin/rescue-kit', icon: 'LifeBuoy' },
  { title: "Topper's Corner", href: '/admin/toppers', icon: 'Trophy' },
  { title: 'Doubts', href: '/admin/doubts', icon: 'MessageCircleQuestion' },
  { title: 'Questions', href: '/admin/questions', icon: 'Brain' },
  { title: 'Battles', href: '/admin/battles', icon: 'Swords' },
  { title: 'Users', href: '/admin/users', icon: 'Users' },
  { title: 'Content', href: '/admin/content', icon: 'FileText' },
  { title: 'Settings', href: '/admin/settings', icon: 'Settings' },
  { title: 'Audit Logs', href: '/admin/audit-logs', icon: 'ScrollText' },
] as const;

// --- AI Study Studio Tools ---
export const STUDIO_TOOLS = [
  {
    id: 'flashcards',
    title: 'Flashcards',
    description: 'Active-recall interactive cards with citations',
    icon: 'Layers',
    badge: 'Interactive',
  },
  {
    id: 'notes',
    title: 'Study Notes',
    description: 'Structured chapter notes with markdown formatting',
    icon: 'FileText',
    badge: 'Comprehensive',
  },
  {
    id: 'revision',
    title: 'Quick Revision',
    description: 'High-yield definitions, traps, and formulas',
    icon: 'Zap',
    badge: 'High Yield',
  },
  {
    id: 'questions',
    title: 'Practice Questions',
    description: 'Exam-style questions with marking schemes',
    icon: 'HelpCircle',
    badge: 'Exam Prep',
  },
  {
    id: 'explain_simply',
    title: 'Explain Simply',
    description: 'Plain-English analogies for complex topics',
    icon: 'Smile',
    badge: 'Conceptual',
  },
  {
    id: 'problem_solver',
    title: 'Problem Solver',
    description: 'Step-by-step accounting & math solutions',
    icon: 'Calculator',
    badge: 'Quantitative',
  },
] as const;

// --- Quiz / Battle ---
export const DIFFICULTY_OPTIONS = [
  { value: 'easy', label: 'Easy', color: '#4ADE80' },
  { value: 'medium', label: 'Medium', color: '#FBBF24' },
  { value: 'hard', label: 'Hard', color: '#F87171' },
] as const;

export const QUESTION_COUNT_OPTIONS = [5, 10, 15] as const;
export const DEFAULT_TIME_PER_QUESTION = 30; // seconds
export const MAX_BATTLE_SCORE = 1000;
export const POINTS_PER_CORRECT = 100;

// --- XP Caps ---
export const XP_PER_QUIZ_CORRECT = 10;
export const XP_PER_BATTLE_WIN = 50;
export const XP_PER_BATTLE_DRAW = 25;
export const XP_PER_BATTLE_LOSS = 10;
export const XP_PER_CONTRIBUTION = 20;
export const MAX_DAILY_BATTLE_XP = 200;

// --- File Upload ---
export const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
export const ALLOWED_FILE_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/markdown',
] as const;

// --- Prompt Categories ---
export const PROMPT_CATEGORIES = [
  { value: 'explanation', label: 'Beginner Explanations', icon: 'Lightbulb' },
  { value: 'notes', label: 'Complete Unit Notes', icon: 'FileText' },
  { value: 'revision', label: 'Exam-Focused Revision', icon: 'Target' },
  { value: 'five_mark', label: '5-Mark Answers', icon: 'PenLine' },
  { value: 'ten_mark', label: '10-Mark Answers', icon: 'BookOpen' },
  { value: 'flashcards', label: 'Flashcards', icon: 'Layers' },
  { value: 'practice', label: 'Practice Questions', icon: 'HelpCircle' },
  { value: 'formula', label: 'Formula Explanations', icon: 'Calculator' },
  { value: 'case_study', label: 'Case Study Analysis', icon: 'BarChart3' },
  { value: 'doubt', label: 'Doubt Clarification', icon: 'MessageCircleQuestion' },
  { value: 'last_minute', label: 'Last-Minute Revision', icon: 'Clock' },
] as const;

// --- Resource Types ---
export const RESOURCE_TYPES = [
  { value: 'notes', label: 'Professor Notes', icon: 'BookOpen' },
  { value: 'presentation', label: 'Lecture Presentations', icon: 'Presentation' },
  { value: 'pdf', label: 'PDF Readings', icon: 'FileText' },
  { value: 'study_guide', label: 'Study Guides', icon: 'Bookmark' },
  { value: 'formula_sheet', label: 'Formula Sheets', icon: 'Calculator' },
  { value: 'past_paper', label: 'Previous Year Papers', icon: 'ClipboardList' },
  { value: 'reference_link', label: 'Reference Links', icon: 'Link2' },
  { value: 'supplementary', label: 'Supplementary Notes', icon: 'Paperclip' },
] as const;

